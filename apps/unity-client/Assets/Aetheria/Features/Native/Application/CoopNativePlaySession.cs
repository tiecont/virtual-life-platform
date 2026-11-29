using System;
using System.Diagnostics;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;

namespace Aetheria.Networking
{
    // The native `arena8-coop-pve` client. Every board tile, participant, boss
    // value and terminal phase comes from the committed `arena8-coop.view.v1`
    // projection; this session only serializes bounded intents for the seat that
    // the projection marks as active. It never computes damage, rewards or turns.
    public sealed class CoopNativePlaySession : NativePlaySession
    {
        private readonly string expectedRuleset, expectedEncounter;
        private bool requestBoardMotion = true;

        public CoopNativePlaySession(PlatformSession platform, NativeConnection connection, Guid match,
            string expectedRuleset = CoopNativeView.Ruleset, string expectedEncounter = null) : base(platform, connection, match)
        {
            if (expectedRuleset != CoopNativeView.Ruleset && expectedRuleset != CoopNativeView.FunctionalSoloRuleset)
                throw new ArgumentException("Unsupported match ruleset", nameof(expectedRuleset));
            this.expectedRuleset = expectedRuleset;
            this.expectedEncounter = expectedEncounter;
        }

        public const string ViewKindName = "arena8-coop.view.v1";

        protected override string ViewKind => ViewKindName;
        protected override PlayState Decode(ulong version, byte[] bytes)
        {
            try
            {
                var view = CoopNativeView.Decode(version, bytes);
                var prior = State?.Coop;
                if (view.RulesetId != expectedRuleset ||
                    (expectedEncounter != null && view.BossId != expectedEncounter) ||
                    (prior != null && (view.RulesetVersion != prior.RulesetVersion || view.You != prior.You ||
                       view.ContentHash != prior.ContentHash || view.ConfigDigest != prior.ConfigDigest ||
                       view.BossId != prior.BossId)))
                    throw new FormatException("Match projection scope changed");
                return new PlayState(version, view.Epoch, view.Turn, 0, view.Reward, null, null, view);
            }
            catch (FormatException error)
            {
                System.Console.Error.WriteLine("Coop native projection rejected: " + error.Message);
                throw new NativeFailure(Failure.Protocol);
            }
        }

        protected override void AnnotateCommitted(PlayState result, GameCommand command)
        {
            var before = State;
            if (before?.Coop?.IsTimed != true || result.Coop == null ||
                command.Kind != CoopNativeIntent.Kind || before.Version != command.Version ||
                result.Version <= command.Version || result.Version - command.Version != 1 ||
                result.Epoch != before.Epoch || result.Coop.You != before.Coop.ActiveSeat)
                return;
            result.HasCommittedUltimate = command.Action.SequenceEqual(CoopNativeIntent.UltimateAction(before.Epoch));
            result.HasCommittedFireZone = command.Action.SequenceEqual(CoopNativeIntent.FireZoneAction(before.Epoch));
            if (result.HasCommittedUltimate || result.HasCommittedFireZone)
                result.CommittedCoopAction = result.HasCommittedUltimate ? CoopNativeIntent.Ultimate : CoopNativeIntent.FireZone;
            else if (command.Action.SequenceEqual(CoopNativeIntent.SignatureAction(before.Epoch)))
                result.CommittedCoopAction = CoopNativeIntent.Signature;
            else if (command.Action.SequenceEqual(CoopNativeIntent.SkillAction(before.Epoch)))
                result.CommittedCoopAction = CoopNativeIntent.Skill;
            else if (command.Action.SequenceEqual(CoopNativeIntent.StartAction(before.Epoch)))
                result.CommittedCoopAction = CoopNativeIntent.Start;
            else if (command.Action.SequenceEqual(CoopNativeIntent.GuardAction(before.Epoch)))
                result.CommittedCoopAction = CoopNativeIntent.Guard;
        }

        public double? RemainingTurnMilliseconds => RemainingMilliseconds(State);

        private static double? RemainingMilliseconds(PlayState state)
        {
            var remaining = state?.Coop?.TurnRemainingMs;
            if (!remaining.HasValue) return null;
            var elapsed = (Stopwatch.GetTimestamp() - state.ObservedAtTicks) * 1000.0 / Stopwatch.Frequency;
            return Math.Max(0.0, remaining.Value - elapsed);
        }

        public Task<PlayState> ConnectAsync(CancellationToken cancellation = default) => ConnectTransportAsync(cancellation);

        public Task<PlayState> RefreshAsync(CancellationToken cancellation = default) => RefreshTransportAsync(cancellation);

        public override Task<PlayState> AdvanceAsync(CancellationToken cancellation = default) => StartAsync(cancellation);
        public Task<PlayState> StartAsync(CancellationToken cancellation = default) => Intent(CoopNativeIntent.Start, -1, -1, 0, cancellation);
        public async Task<PlayState> SwapAsync(int first, int second, CancellationToken cancellation = default)
        {
            var before = State;
            var animated = requestBoardMotion && before?.Coop?.HasSharedJewelBoard == true;
            try
            {
                return await Intent(CoopNativeIntent.Swap, first, second, -1, cancellation,
                    animated ? CoopNativeIntent.MotionKind : CoopNativeIntent.Kind).ConfigureAwait(false);
            }
            catch (NativeFailure failure) when (animated && failure.Reason == Failure.Rejected &&
                failure.Code == Aetheria.Native.Public.V1.ErrorCode.UnsupportedClient)
            {
                // The earlier runtime explicitly rejected the optional request type.
                // A lost or ambiguous receipt stays pending under the usual retry path.
                requestBoardMotion = false;
                if (State?.Version != before.Version || State?.Epoch != before.Epoch) throw;
                return await Intent(CoopNativeIntent.Swap, first, second, -1, cancellation).ConfigureAwait(false);
            }
        }
        public Task<PlayState> GuardAsync(CancellationToken cancellation = default) => Intent(CoopNativeIntent.Guard, -1, -1, 0, cancellation);
        public Task<PlayState> SkillAsync(CancellationToken cancellation = default) => Intent(CoopNativeIntent.Skill, -1, -1, 1, cancellation);
        public Task<PlayState> SignatureAsync(CancellationToken cancellation = default) => Intent(CoopNativeIntent.Signature, -1, -1, 2, cancellation);
        public Task<PlayState> UltimateAsync(CancellationToken cancellation = default) => Intent(CoopNativeIntent.Ultimate, -1, -1, 3, cancellation);
        public Task<PlayState> FireZoneAsync(CancellationToken cancellation = default) => Intent(CoopNativeIntent.FireZone, -1, -1, 4, cancellation);

        public Task<PlayState> EndTurnAsync(CancellationToken cancellation = default) =>
            Intent(CoopNativeIntent.EndTurn, -1, -1, -1, cancellation);

        private Task<PlayState> Intent(string kind, int first, int second, int slot, CancellationToken cancellation,
            string intentKind = CoopNativeIntent.Kind) =>
            SubmitPending((current, match) =>
            {
                var view = current.Coop;
                if (view == null || view.Terminal) throw new NativeFailure(Failure.Rejected);
                if (kind == CoopNativeIntent.Start)
                {
                    if (view.Phase != "ready" || view.ActiveSeat != view.You) throw new NativeFailure(Failure.Rejected);
                }
                else
                {
                    if (view.Phase != "playing" || view.ActiveSeat != view.You || !view.Own.Alive ||
                        RemainingMilliseconds(current) == 0)
                        throw new NativeFailure(Failure.Rejected);
                    if (kind == CoopNativeIntent.Swap && !view.CanSwap(first, second)) throw new NativeFailure(Failure.Rejected);
                    if (kind == CoopNativeIntent.EndTurn && !view.CanEndTurn) throw new NativeFailure(Failure.Rejected);
                    if (slot >= 0)
                    {
                        var ready = view.Abilities.Count == 0
                            ? view.Cooldown(slot) == 0
                            : view.Abilities.Any(ability => view.SlotForAbility(ability.Kind) == slot && ability.Ready);
                        if (!ready) throw new NativeFailure(Failure.Rejected);
                    }
                }
                return new GameCommand(Guid.NewGuid(), match, current.Version, intentKind,
                    CoopNativeIntent.Create(view.Epoch, kind, first, second));
            }, cancellation, renewAdmissionBeforeSubmit: true);
    }
}
