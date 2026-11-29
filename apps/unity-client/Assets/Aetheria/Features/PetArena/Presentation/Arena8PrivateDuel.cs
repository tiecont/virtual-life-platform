using System;
using System.Linq;
using System.Threading.Tasks;
using Aetheria.Networking;
using Aetheria.World.Presentation;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class Arena8CampaignScreen
    {
        private readonly bool IsPrivatePetDuel = Array.IndexOf(Environment.GetCommandLineArgs(), "-aetheria-pet-b-duel") >= 0;
        private string[] duelChoices;
        private PrivateDuelStage duelStage;
        private PrivateDuelAudio duelAudio;
        private VisualElement duelControls;
        private Label duelNotice;
        private Button duelRecover;
        private bool duelOperation, duelSettled, duelVfx = true;
        private int duelCell = -1, duelRecoveryFailures;
        private const int MaxDuelAutoRecovery = 3;
        private string duelSettleRequest;
        private float duelNextRead;

        private void StartPrivateDuelLobby()
        {
            duelChoices = (Environment.GetEnvironmentVariable("AETHERIA_DUEL_CHOICES") ?? "").Split(',');
            duelAudio = gameObject.AddComponent<PrivateDuelAudio>();
            if (duelChoices.Length != 2 || duelChoices.Any(string.IsNullOrWhiteSpace) ||
                duelChoices.Distinct().Count() != 2 || api == null || !UsesFunctionalBoard || !duelAudio.IsReady)
            {
                notice = "Duel assets or local service unavailable. Restart from the private launcher.";
                DrawPrivateDuel();
                return;
            }
            Run(async () =>
            {
                if (!loadedSession)
                {
                    await api.CreateGuest(displayName, NewRequestId(), lifetime.Token);
                    loadedSession = true;
                }
                state = await api.GetWave1State(lifetime.Token);
            }, "Opening the private arena…");
        }

        private void DrawPrivateDuel()
        {
            if (duelStage != null) return;
            root.Clear();
            var menu = new VisualElement();
            menu.AddToClassList("duel-selector");
            if (Resources.Load<StyleSheet>("PrivateDuelMenu") is { } sheet && !root.styleSheets.Contains(sheet))
                root.styleSheets.Add(sheet);
            root.Add(menu);
            menu.Add(Label("Pet Duel", "duel-menu-title"));
            if (!string.IsNullOrEmpty(notice)) menu.Add(Label(notice));
            if (!busy && state != null && duelChoices?.Length == 2)
            {
                var choices = new VisualElement();
                choices.AddToClassList("duel-choices");
                menu.Add(choices);
                foreach (var id in duelChoices)
                {
                    var owned = state.FindPet(id);
                    var art = Resources.Load<PrivateDuelActorArt>("PrivateDuelActors/" + id);
                    var button = new Button(() =>
                    {
                        selectedPet = id;
                        Run(() => AllocateFunctional("private-pet-duel", "private-pet-duel"), "Entering the arena…");
                    }) { name = "duel-choose-" + id };
                    button.AddToClassList("duel-choice");
                    if (art != null && art.Find(PrivateDuelPose.Idle) is { } idle)
                        button.Add(new Image { sprite = idle.Sample(0, false), scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore });
                    var title = Label((owned?.name ?? id) + " · B", "duel-choice-name");
                    title.pickingMode = PickingMode.Ignore;
                    button.Add(title);
                    button.tooltip = owned?.name ?? id;
                    button.SetEnabled(owned != null && art != null);
                    choices.Add(button);
                }
            }
            if (Array.IndexOf(Environment.GetCommandLineArgs(), "-aetheria-private-alpha") >= 0)
                menu.Add(new Button(() => CoopWorldEntry.RequestAlphaRoute("campaign")) { text = "Central Plaza" });
            menu.Add(new Button(Application.Quit) { text = "Exit" });
        }

        private void OpenPrivateDuelStage()
        {
            var other = duelChoices.Single(id => id != selectedPet);
            var left = Resources.Load<PrivateDuelActorArt>("PrivateDuelActors/" + selectedPet);
            var right = Resources.Load<PrivateDuelActorArt>("PrivateDuelActors/" + other);
            if (left?.PetId != selectedPet || right?.PetId != other)
                throw new InvalidOperationException("Missing private duel actor binding.");
            root.Clear();
            duelStage = new PrivateDuelStage(root, SelectDuelCell, CastDuel, cue => duelAudio.Play(cue));
            duelStage.BindActors(left, right);
            duelControls = new VisualElement();
            duelControls.AddToClassList("duel-control-strip");
            root.Add(duelControls);
            duelNotice = Label("");
            duelControls.Add(duelNotice);
            var mute = new Toggle("Mute") { value = duelAudio.Muted };
            mute.RegisterValueChangedCallback(change => duelAudio.SetMuted(change.newValue));
            duelControls.Add(mute);
            var volume = new Slider("Volume", 0, 1) { value = duelAudio.Volume };
            volume.style.width = 150;
            volume.RegisterValueChangedCallback(change => duelAudio.SetVolume(change.newValue));
            duelControls.Add(volume);
            var reduced = new Toggle("Reduced motion") { value = WorldPresentationSettings.ReducedMotion };
            reduced.RegisterValueChangedCallback(change => WorldPresentationSettings.ReducedMotion = change.newValue);
            duelControls.Add(reduced);
            var effects = new Toggle("Effects") { value = duelVfx };
            effects.RegisterValueChangedCallback(change => duelVfx = change.newValue);
            duelControls.Add(effects);
            duelRecover = new Button(() => _ = RecoverDuel(manual: true)) { name = "duel-reconnect", text = "Reconnect" };
            duelControls.Add(duelRecover);
            duelControls.Add(new Button(Application.Quit) { text = "Exit" });
            duelCell = -1;
            duelRecoveryFailures = 0;
            duelNextRead = 0;
            duelSettled = false;
            duelSettleRequest = NewRequestId();
            duelStage.Render(functionalSession.State.Coop, false);
#if UNITY_EDITOR || DEVELOPMENT_BUILD
            PrivateDuelProfile.OnMatchOpened();
#endif
            _ = RunDuelIntent(() => functionalSession.StartAsync(lifetime.Token));
        }

        private void SelectDuelCell(int cell)
        {
            if (duelOperation || duelStage.IsPlaying || functionalSession.State.Coop.Terminal || functionalSession.RemainingTurnMilliseconds <= 0) return;
            var view = functionalSession.State.Coop;
            if (duelCell >= 0 && view.CanSwap(duelCell, cell))
            {
                int first = duelCell;
                duelCell = -1;
                _ = RunDuelIntent(() => functionalSession.SwapAsync(first, cell, lifetime.Token));
                return;
            }
            duelCell = duelCell == cell ? -1 : cell;
            duelStage.Render(view, true, duelCell);
        }

        private void CastDuel(string kind)
        {
            if (duelOperation || duelStage.IsPlaying || functionalSession.RemainingTurnMilliseconds <= 0) return;
            var token = lifetime.Token;
            switch (kind)
            {
                case "guard": _ = RunDuelIntent(() => functionalSession.GuardAsync(token)); break;
                case "skill": _ = RunDuelIntent(() => functionalSession.SkillAsync(token)); break;
                case "signature": _ = RunDuelIntent(() => functionalSession.SignatureAsync(token)); break;
                case "ultimate": _ = RunDuelIntent(() => functionalSession.UltimateAsync(token)); break;
                case CoopNativeIntent.EndTurn: _ = RunDuelIntent(() => functionalSession.EndTurnAsync(token)); break;
            }
        }

        private async Task RunDuelIntent(Func<Task<PlayState>> send)
        {
            if (duelOperation) return;
            duelOperation = true;
            var before = functionalSession.State.Coop;
            try
            {
                var result = await send();
                duelCell = -1;
                duelRecoveryFailures = 0;
                duelStage.Render(result.Coop, !result.Coop.Terminal);
                duelStage.PlayDuelReceipt(before, result.Coop);
#if UNITY_EDITOR || DEVELOPMENT_BUILD
                if (duelStage.IsPlaying) PrivateDuelProfile.OnLiveReceipt(duelVfx);
#endif
                duelNotice.text = "";
            }
            catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
            catch (Exception ex) { Debug.LogWarning(ex.GetType().Name); if (duelNotice != null) duelNotice.text = "Connection interrupted. Reconnect to resume."; }
            finally { duelOperation = false; }
        }

        private async Task RecoverDuel(bool manual = false)
        {
            if (duelOperation || functionalSession == null || functionalSession.State.Coop.Terminal) return;
            duelOperation = true;
            duelStage.ResetPresentation();
            try
            {
                var before = functionalSession.State.Coop;
                var retryingIntent = functionalSession.HasPendingCommand;
                PlayState restored;
                if (retryingIntent) restored = await functionalSession.RetryAsync(lifetime.Token);
                else if (manual || functionalSession.RequiresReconnect) restored = await functionalSession.ReconnectAsync(lifetime.Token);
                else restored = await functionalSession.RefreshAsync(lifetime.Token);
                duelCell = -1;
                duelStage.Render(restored.Coop, !restored.Coop.Terminal);
                if (retryingIntent) duelStage.PlayDuelReceipt(before, restored.Coop);
                duelRecoveryFailures = restored.Coop.Version == before.Version && functionalSession.RemainingTurnMilliseconds <= 0
                    ? Mathf.Min(MaxDuelAutoRecovery, duelRecoveryFailures + 1) : 0;
                duelNotice.text = duelRecoveryFailures >= MaxDuelAutoRecovery ? "Waiting for the server. Select Reconnect to retry." : "";
            }
            catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
            catch (Exception ex)
            {
                duelRecoveryFailures = Mathf.Min(MaxDuelAutoRecovery, duelRecoveryFailures + 1);
                Debug.LogWarning("Duel recovery: " + ex.GetType().Name);
                if (duelNotice != null) duelNotice.text = duelRecoveryFailures >= MaxDuelAutoRecovery
                    ? "Connection interrupted. Select Reconnect to retry." : "Restoring connection…";
            }
            finally { duelNextRead = Time.unscaledTime + 2f; duelOperation = false; }
        }

        private void Update()
        {
            if (duelStage == null || functionalSession?.State?.Coop == null) return;
            var remaining = functionalSession.RemainingTurnMilliseconds;
            duelStage.Tick(Time.unscaledDeltaTime, remaining, WorldPresentationSettings.ReducedMotion, duelVfx);
            if (duelOperation || duelSettled) return;
            if (functionalSession.State.Coop.Terminal)
            {
                if (!duelStage.IsPlaying && Time.unscaledTime >= duelNextRead) _ = SettlePrivateDuel();
                return;
            }
            if (duelRecoveryFailures < MaxDuelAutoRecovery && Time.unscaledTime >= duelNextRead && (functionalSession.RequiresReconnect || remaining <= 0))
                _ = RecoverDuel();
        }

        private async Task SettlePrivateDuel()
        {
            duelOperation = true;
            try
            {
                var result = await api.SettleArena8Native(matchId,
                    new Aetheria.PetArena.Infrastructure.Arena8SettleRequest { requestId = duelSettleRequest }, lifetime.Token);
                if (result.matchId != matchId) throw new InvalidOperationException("Settlement scope mismatch.");
#if UNITY_EDITOR || DEVELOPMENT_BUILD
                PrivateDuelProfile.OnMatchSettled();
#endif
                duelNotice.text = result.won ? "Victory" : "Defeat";
                duelSettled = true;
                duelRecover.SetEnabled(false);
                duelControls.Add(new Button(() => { DisposeNative(); DrawPrivateDuel(); })
                    { name = "duel-replay", text = "Play again" });
            }
            catch (Exception ex) { if (duelNotice != null) duelNotice.text = ex.Message; }
            finally { duelNextRead = Time.unscaledTime + 2f; duelOperation = false; }
        }

        private void ClosePrivateDuelStage()
        {
            duelStage?.Dispose();
            duelStage = null;
            duelControls?.RemoveFromHierarchy();
            duelControls = null;
            duelNotice = null;
        }
    }
}
