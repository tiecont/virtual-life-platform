using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Aetheria.Native.Public.V1;

namespace Aetheria.Networking
{
    public sealed class PlayState
    {
        internal long ObservedAtTicks { get; } = Stopwatch.GetTimestamp();
        public ulong Version { get; }
        public long Epoch { get; }
        public int Turns { get; }
        public int OwnRoll { get; }
        public string Reward { get; }
        public PetArenaView Arena { get; }
        public Arena8NativeView Arena8 { get; }
        public CoopNativeView Coop { get; }
        public string ReceiptId { get; internal set; }
        public bool HasCommittedUltimate { get; internal set; }
        public bool HasCommittedFireZone { get; internal set; }
        public string CommittedCoopAction { get; internal set; }
        internal PlayState(ulong version, long epoch, int turns, int roll, string reward,
            PetArenaView arena = null, Arena8NativeView arena8 = null, CoopNativeView coop = null)
        { Version = version; Epoch = epoch; Turns = turns; OwnRoll = roll; Reward = reward; Arena = arena; Arena8 = arena8; Coop = coop; }
    }

    /// <summary>Scene use cases over the existing adapter. Only server receipts update state.</summary>
    public abstract class NativePlaySession : IDisposable
    {
        private readonly PlatformSession platform;
        private readonly NativeConnection connection;
        private readonly Guid match;
        private readonly SemaphoreSlim operation = new SemaphoreSlim(1, 1);
        private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
        private GameCommand pending;
        private volatile PlayState state;
        private volatile bool disposed;
        public PlayState State => state;
        public bool HasPendingCommand => pending != null;
        public Aetheria.Native.Public.V1.WorldSnapshot MovementState => connection.Snapshot?.Clone();
        public bool NeedsRefresh => connection.NeedsRefresh;
        public bool HasTransportFault => connection.State == ConnectionState.Faulted;
        public bool RequiresReconnect => connection.NeedsRefresh || HasTransportFault;
        public async Task<Aetheria.Native.Public.V1.WorldSnapshot> MoveAsync(int x, int z, CancellationToken cancellation = default)
        {
            if (disposed) throw new ObjectDisposedException(nameof(NativePlaySession));
            if (!await operation.WaitAsync(0, cancellation).ConfigureAwait(false)) throw new NativeFailure(Failure.Busy);
            try { return await connection.MoveAsync(x, z, cancellation).ConfigureAwait(false); }
            finally { operation.Release(); }
        }

        // The caller owns no credentials; both adapters are disposed with this use case.
        protected NativePlaySession(PlatformSession platform, NativeConnection connection, Guid match)
        {
            if (platform == null || connection == null || match == Guid.Empty) throw new ArgumentException("Native play scope required");
            this.platform = platform; this.connection = connection; this.match = match;
        }
        public Task<PlayState> LoginAsync(string name, string password, CancellationToken cancellation = default) =>
            Exclusive(async token => {
                if (pending != null) throw new NativeFailure(Failure.Busy);
                await platform.LoginAsync(name, password, Guid.NewGuid(), token).ConfigureAwait(false);
                await connection.ConnectAsync(token).ConfigureAwait(false);
                await connection.ResyncAsync(token).ConfigureAwait(false);
                return await Read(token).ConfigureAwait(false);
            }, cancellation);

        public Task<PlayState> ReconnectAsync(CancellationToken cancellation = default) =>
            Exclusive(ReconnectAndRead, cancellation);

        private async Task<PlayState> ReconnectAndRead(CancellationToken token)
        {
            await connection.ReconnectAsync(token).ConfigureAwait(false);
            try {
                return await Read(token).ConfigureAwait(false);
            } catch (NativeFailure failure) when (IsTransientRejection(failure)) {
                // The projected view is read-only. A transient rejection
                // faults its socket, so retry once with fresh admission.
                await Task.Delay(100, token).ConfigureAwait(false);
                await connection.ReconnectAsync(token).ConfigureAwait(false);
                return await Read(token).ConfigureAwait(false);
            }
        }

        // A native match allocation can already scope the admission ticket to one
        // match, so the transport must connect without a fresh platform login.
        // The ticket provider still owns re-admission on reconnect.
        protected Task<PlayState> ConnectTransportAsync(CancellationToken cancellation = default) =>
            Exclusive(async token => {
                await connection.ConnectAsync(token).ConfigureAwait(false);
                await connection.ResyncAsync(token).ConfigureAwait(false);
                return await Read(token).ConfigureAwait(false);
            }, cancellation);

        public async Task LogoutAsync(Guid requestId, CancellationToken cancellation = default)
        {
            if (requestId == Guid.Empty) throw new ArgumentException("Logout request ID required");
            if (disposed) throw new ObjectDisposedException(nameof(NativePlaySession));
            disposed = true;
            lifetime.Cancel(); connection.Dispose();
            var entered = false;
            try {
                // Abort any ambiguous game exchange before revoking this identity
                // session. Durable server effects remain available at next login.
                await operation.WaitAsync(cancellation).ConfigureAwait(false); entered = true;
                await platform.LogoutAsync(requestId, cancellation).ConfigureAwait(false);
            } finally {
                platform.Dispose(); state = null; pending = null;
                if (entered) operation.Release();
            }
        }

        protected Task<PlayState> RefreshTransportAsync(CancellationToken cancellation = default) =>
            Exclusive(Read, cancellation);

        protected abstract string ViewKind { get; }
        protected abstract PlayState Decode(ulong version, byte[] bytes);
        protected virtual void AnnotateCommitted(PlayState result, GameCommand command) { }
        public abstract Task<PlayState> AdvanceAsync(CancellationToken cancellation = default);
        protected Task<PlayState> SubmitPending(Func<PlayState, Guid, GameCommand> create,
            CancellationToken cancellation, bool renewAdmissionBeforeSubmit = false) =>
            Exclusive(async token => {
                if (pending != null) throw new NativeFailure(Failure.Busy);
                var requested = state;
                if (requested == null) throw new NativeFailure(Failure.Rejected);
                if (renewAdmissionBeforeSubmit && connection.NeedsRefresh)
                {
                    // A short admission can end during a playable turn. Renew
                    // before creating an intent and recheck the board it targeted.
                    var latest = await ReconnectAndRead(token).ConfigureAwait(false);
                    token.ThrowIfCancellationRequested();
                    state = latest;
                    if (latest.Version != requested.Version || latest.Epoch != requested.Epoch)
                        throw new NativeFailure(Failure.Rejected, ErrorCode.StaleVersion);
                }
                pending = create(state, match);
                return await CommitPending(token).ConfigureAwait(false);
            }, cancellation);

        public Task<PlayState> RetryAsync(CancellationToken cancellation = default) =>
            Exclusive(async token => {
                if (pending == null) throw new NativeFailure(Failure.Rejected);
                // Reconnect gets a fresh ticket. Retain the same immutable command,
                // even if a view now shows that its original result was committed.
                await connection.ReconnectAsync(token).ConfigureAwait(false);
                var receipt = await CommitPending(token).ConfigureAwait(false);
                if (receipt.Coop?.IsTimed != true) return receipt;
                // Replayed receipts preserve the original projection, including its clock sample.
                var current = await Read(token).ConfigureAwait(false);
                current.ReceiptId = receipt.ReceiptId;
                return current;
            }, cancellation);

        private async Task<PlayState> CommitPending(CancellationToken token)
        {
            try {
                var receipt = await connection.SubmitAsync(pending, token).ConfigureAwait(false);
                var result = DecodeCommitted(receipt, pending);
                token.ThrowIfCancellationRequested();
                pending = null; return result;
            } catch (NativeFailure e) when (e.Reason == Failure.Rejected && !IsTransientRejection(e)) {
                // A definite server rejection has no ambiguous effect to retry.
                pending = null; throw;
            }
        }
        private PlayState DecodeCommitted(ServerEnvelope receipt, GameCommand command)
        {
            if (receipt.BodyCase != ServerEnvelope.BodyOneofCase.Receipt ||
                !receipt.Receipt.Committed || !receipt.CommandId.Equals(command.Id))
                throw new NativeFailure(Failure.Protocol);
            var result = Decode(receipt.CanonicalVersion, receipt.Receipt.AuthorizedProjection.ToByteArray());
            if (result.Coop?.BoardMotion != null && command.Kind != CoopNativeIntent.MotionKind)
                throw new NativeFailure(Failure.Protocol);
            result.ReceiptId = Convert.ToBase64String(receipt.CommandId.ToByteArray());
            AnnotateCommitted(result, command);
            return result;
        }

        private static bool IsTransientRejection(NativeFailure failure) =>
            failure.Reason == Failure.Rejected &&
            (failure.Code == ErrorCode.TemporarilyUnavailable || failure.Code == ErrorCode.Backpressure);

        private async Task<PlayState> Read(CancellationToken token)
        {
            var receipt = await connection.SubmitAsync(new GameCommand(Guid.NewGuid(), match, 0, ViewKind, Array.Empty<byte>()), token).ConfigureAwait(false);
            if (receipt.Receipt.Committed) throw new NativeFailure(Failure.Protocol);
            var view = Decode(receipt.CanonicalVersion, receipt.Receipt.AuthorizedProjection.ToByteArray());
            if (view.Coop?.JewelFeedback.Count > 0 || view.Coop?.BoardMotion != null || view.Coop?.DuelActions.Count > 0)
                throw new NativeFailure(Failure.Protocol);
            return view;
        }
        private async Task<PlayState> Exclusive(Func<CancellationToken, Task<PlayState>> work, CancellationToken cancellation)
        {
            if (disposed) throw new ObjectDisposedException(nameof(NativePlaySession));
            if (!await operation.WaitAsync(0, cancellation).ConfigureAwait(false)) throw new NativeFailure(Failure.Busy);
            using (var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellation, lifetime.Token)) {
                try {
                    var result = await work(linked.Token).ConfigureAwait(false);
                    linked.Token.ThrowIfCancellationRequested(); state = result; return result;
                } finally { operation.Release(); }
            }
        }
        public void Dispose() { if (disposed) return; disposed = true; lifetime.Cancel(); connection.Dispose(); platform.Dispose(); state = null; pending = null; }
        public override string ToString() => "NativePlaySession[redacted]";
    }
}
