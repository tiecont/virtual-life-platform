using System.Linq;
using System;
using System.Collections.Generic;
using Aetheria.Networking;
using Aetheria.PetArena.Vfx;
using Aetheria.PetArena.Infrastructure;
using Aetheria.World.Presentation;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // Scene adapter for the cooperative HUD. A lobby supplies the admitted
    // CoopNativePlaySession; this component renders only committed projections
    // and forwards intents. It never computes damage, rewards or turn order.
    [RequireComponent(typeof(UIDocument))]
    public sealed partial class CoopNativeHud : MonoBehaviour
    {
        [SerializeField] private UIDocument document;
        private CoopNativePlaySession session;
        // The capture driver delivers receipts explicitly. The visual clock still advances every frame.
        internal bool ExternallyDriven { get; set; }
        private int selected = -1;
        private Action returnToHub;
        private float nextRefresh;
        private Label turnHeader;
        private double? renderedSeconds;
        private bool renderedExpired, renderedSubmitting;
        private Task sharedBoardRead;
        private bool renderedReconnect, renderedRecovery, loadingReward;
        private bool recovering, leaving, submitting;
        private Func<Task<string>> loadReward;
        private string reward, rewardNotice, feedback;
        private bool terminalExitOnly;
        private string exitLabel;
        private CoopNativeView previous;
        private uint presentationAdmission;
        private readonly Queue<CombatCutInModel> cutInQueue = new();
        private CombatCutIn combatCutIn;
        private ArenaAudioDirector battleAudio;
        private CoopJewelHudEffects jewelEffects;
        private CoopFireZoneHudEffects fireZoneEffects;
        private CoopBoardMotion boardMotion;
        private int jewelFeedbackSpeed = 1;
        public void SetRewardLoader(Func<Task<CoopLobbyClient.Reward>> loader) =>
            SetSettlementLoader(loader == null ? null : async () => (await loader()).Summary);

        public void SetSettlementLoader(Func<Task<string>> loader)
        {
            loadReward = loader;
            Refresh();
        }

        private ulong renderedVersion = ulong.MaxValue;

        // Scene bootstrap may create the component before assigning the document.
        public void Attach(UIDocument target) { document = target; }

        public void Bind(CoopNativePlaySession admitted, Action returnAction = null,
            string returnLabel = "Return to Central Plaza", bool requireSettlement = false)
        {
            CancelCombatBeat();
            reward = null; rewardNotice = null; loadReward = null;
            loadingReward = false;
            submitting = false;
            sharedBoardRead = null;
            nextRefresh = 0;
            previous = null;
            ClearUltimateCue();
            jewelEffects?.Clear();
            fireZoneEffects?.Clear();
            boardMotion?.Clear();
            jewelFeedbackSpeed = (CoopWorldEntry.IsAlphaCampaign ? AlphaPlayerPresentation.Current.speed : PlayerPrefs.GetInt(AlphaPlayerPresentation.SpeedPreference, 1)) == 2 ? 2 : 1;
            feedback = null;
            recovering = false;
            leaving = false;
            if (admitted != null && Application.isPlaying)
            {
                if (battleAudio == null)
                {
                    var prefab = Resources.Load<GameObject>("ArenaPresentation");
                    if (prefab != null)
                        battleAudio = Instantiate(prefab, transform).GetComponent<ArenaAudioDirector>();
                }
                battleAudio?.StopAll();
            }
            else if (battleAudio != null) battleAudio.StopAll();
            var stage = GetComponent<PetArenaMvpController>();
            stage?.ResetPrivateEncounter();
            stage?.FirstPlayableIcarus?.ReturnToIdle(false);
            presentationAdmission++;
            session = admitted;
            returnToHub = returnAction;
            exitLabel = returnLabel;
            terminalExitOnly = requireSettlement;
            selected = -1;
            renderedVersion = ulong.MaxValue;
            Refresh();
        }

        private void OnDisable()
        {
            CancelCombatBeat();
            ClearUltimateCue();
        }

        private void OnDestroy()
        {
            jewelEffects?.Clear();
            fireZoneEffects?.Clear();
            boardMotion?.Clear();
            ClearUltimateCue();
            if (battleAudio != null) Destroy(battleAudio.gameObject);
        }

        private void Update()
        {
            var reducedMotion = WorldPresentationSettings.ReducedMotion;
            if (activeCut != null && (!CanShowCombatBeat || session.State.Version != cutVersion))
                FinishCameraCut();
            jewelEffects?.Update(Time.unscaledDeltaTime, jewelFeedbackSpeed, reducedMotion);
            if (reducedMotion || session?.RemainingTurnMilliseconds <= CombatInputReserveMs) boardMotion?.Clear();
            else boardMotion?.Update(Time.unscaledDeltaTime, jewelFeedbackSpeed);
            var view = session?.State?.Coop;
            if (view == null) return;
            var remaining = session.RemainingTurnMilliseconds;
            var seconds = remaining.HasValue ? Math.Ceiling(remaining.Value / 1000) : (double?)null;
            if (turnHeader != null && view.Version == renderedVersion && seconds != renderedSeconds)
            {
                renderedSeconds = seconds;
                turnHeader.text = BattleTurnLabel(view, remaining);
            }
            if (ExternallyDriven || recovering || leaving || submitting) return;
            var expired = remaining == 0;
            var canActNow = view.ActiveSeat == view.You && !expired;
            var reading = sharedBoardRead is { IsCompleted: false };
            if (!view.Terminal && !canActNow && session.NeedsRefresh && !session.HasPendingCommand && !reading)
            {
                _ = RecoverAsync(renewal: true);
                return;
            }
            if (view.Version != renderedVersion || session.HasTransportFault != renderedReconnect ||
                expired != renderedExpired) Refresh();
            if (view.Terminal || reading || !CanSubmit || Time.unscaledTime < nextRefresh ||
                (canActNow && view.Phase != "playing")) return;
            nextRefresh = Time.unscaledTime + 1f;
            // Idle players can discover a closed transport through the projection read,
            // including the active seat while it waits for the player's choice.
            sharedBoardRead = ReadSharedBoardAsync(renewAdmission: canActNow && session.NeedsRefresh);
        }

        private async Task ReadSharedBoardAsync(bool renewAdmission)
        {
            var current = session;
            try
            {
                if (renewAdmission) await current.ReconnectAsync();
                else await current.RefreshAsync();
            }
            catch (NativeFailure failure) when (failure.Reason == Failure.Busy) { }
            catch (NativeFailure)
            {
                if (this != null && session == current) Refresh();
            }
            catch (OperationCanceledException) { }
        }

        internal void Refresh()
        {
            var state = session?.State;
            var view = state?.Coop;
            if (view == null) return;
            var stage = GetComponent<PetArenaMvpController>();
            var actor = stage?.FirstPlayableIcarus;
            if (IsPresentingCombatBeat && view.Version == renderedVersion && !view.Terminal &&
                CanShowCombatBeat && !submitting && !renderedSubmitting && renderedExpired == (session.RemainingTurnMilliseconds == 0))
                return;
            bool privateSolo = actor != null && view.RulesetId == CoopNativeView.FunctionalSoloRuleset;
            bool isIcarus = privateSolo && view.Own.PetId == Aetheria.Icarus.IcarusSignaturePresentation.PetId;
            bool freshReceipt = previous != null && view.Version == previous.Version + 1 && state.ReceiptId != null;
            bool committedUltimate = isIcarus && freshReceipt && state.HasCommittedUltimate;
            var priorBoard = previous;
            bool normal = freshReceipt && view.JewelFeedback.Any(effect =>
                effect.Kind == "sword-damage" && effect.Seat == view.You);
            bool keyedArrow = isIcarus && actor.HasPrivateArrow && (normal ||
                state.CommittedCoopAction == CoopNativeIntent.Skill) && TargetAffected(priorBoard, view);
            if (view.Version != renderedVersion || session.HasTransportFault || recovering || leaving)
            {
                CancelCombatBeat();
                stage?.CancelPrivateAttack();
                if (!freshReceipt && isIcarus && priorBoard != null)
                    actor.ReturnToIdle(false);
            }
            if (privateSolo) actor.gameObject.SetActive(isIcarus);
            var playBoardMotion = priorBoard != null && view.Version > priorBoard.Version &&
                view.Version - priorBoard.Version == 1 && state.ReceiptId != null && view.BoardMotion != null &&
                !WorldPresentationSettings.ReducedMotion;
            var playJewelFeedback = previous != null && view.Version > previous.Version &&
                view.Version - previous.Version == 1 && state.ReceiptId != null && view.JewelFeedback.Count > 0;
            var showUltimate = false;
            var showTransformation = false;
            if (previous != null && view.Version > previous.Version)
            {
                selected = -1;
                feedback = null;
                if (view.Version - previous.Version == 1 && state.ReceiptId != null && state.HasCommittedUltimate)
                    showUltimate = true;
                showTransformation = view.BossState.Phase > previous.BossState.Phase;
                if (view.Terminal)
                {
                    battleAudio?.SetCombatScore(ArenaCombatScore.None);
                    if (!previous.Terminal)
                        battleAudio?.Play(view.Phase == "won" ? ArenaAudioCue.Victory : ArenaAudioCue.Defeat);
                }
                else if (showTransformation)
                {
                    feedback = "The Boss transformed";
                    battleAudio?.SetCombatScore(ArenaCombatScore.BossPhaseTwo);
                }
                else
                {
                    for (var seat = 0; seat < view.Participants.Count; seat++)
                    {
                        var now = view.Participants[seat];
                        var prior = previous.Participants[seat];
                        var healed = now.Contribution.Healing - Math.Min(now.Contribution.Healing, prior.Contribution.Healing);
                        var shielded = now.Contribution.Shielding - Math.Min(now.Contribution.Shielding, prior.Contribution.Shielding);
                        if (healed > 0) feedback = now.PetId + " restored " + healed + " HP";
                        else if (shielded > 0) feedback = now.PetId + " granted " + shielded + " shield";
                    }
                    if (!PlayBossAudio(previous, view, isIcarus && freshReceipt && view.BossId == "cinder-terraces-warden"))
                    {
                        if (feedback != null) battleAudio?.Play(ArenaAudioCue.UiConfirm);
                        else if (!committedUltimate && !keyedArrow && view.BossState.Health < previous.BossState.Health)
                            battleAudio?.Play(ArenaAudioCue.Attack);
                    }
                }
            }
            if (previous == null && !view.Terminal && battleAudio != null)
            {
                stage?.ConfigurePrivateBossScore(battleAudio, view.BossId);
                var regular = view.BossId?.EndsWith("-regular", StringComparison.Ordinal) == true;
                battleAudio.SetCombatScore(regular ? ArenaCombatScore.Regular :
                    view.BossState.Phase >= 2 ? ArenaCombatScore.BossPhaseTwo : ArenaCombatScore.Boss);
                if (view.BossId?.StartsWith("cinder-terraces-", StringComparison.Ordinal) == true)
                    battleAudio.SetAmbience(ArenaAmbience.Fire);
                else if (view.BossId?.StartsWith("tideglass-lagoon-", StringComparison.Ordinal) == true)
                    battleAudio.SetAmbience(ArenaAmbience.Water);
            }
            previous = view;
            renderedReconnect = session.HasTransportFault;
            renderedRecovery = recovering;
            renderedVersion = view.Version;
            renderedSubmitting = submitting;
            Render(view);
            if (showUltimate) ShowUltimateCutIn(view);
            if (showTransformation) ShowTransformationCutIn(view);
            var target = document != null ? document.rootVisualElement : null;
            bool animated = false;
            if (playBoardMotion && target != null && !(session.RemainingTurnMilliseconds <= CombatInputReserveMs))
            {
                boardMotion ??= new CoopBoardMotion();
                animated = boardMotion.Play(target, priorBoard, view, () => battleAudio?.Play(ArenaAudioCue.TileMatch));
            }
            if (!animated && priorBoard != null && view.Version > priorBoard.Version &&
                !view.Terminal && BoardChanged(priorBoard, view))
                battleAudio?.Play(ArenaAudioCue.TileMatch);
            if (isIcarus && freshReceipt)
            {
                bool counter = view.Own.Health < priorBoard.Own.Health ||
                    (view.Own.ShieldTurns > 0 && view.Own.Shield < priorBoard.Own.Shield);
                bool stageBeat = view.BossId == "cinder-terraces-warden" && !view.Terminal &&
                    state.CommittedCoopAction != CoopNativeIntent.Start && !committedUltimate &&
                    (normal || counter || state.CommittedCoopAction != null);
                void Present() => PresentIcarusReceipt(stage, actor, priorBoard, state, normal, keyedArrow);
                void PulseZone() => PresentZoneCells(target, priorBoard, state);
                if (stageBeat && target != null && CanShowCombatBeat)
                    combatBeat = StartCoroutine(ShowCombatBeat(target, actor, stage, state, normal, Present, PulseZone));
                else
                {
                    Present();
                    PulseZone();
                }
            }
            else if (combatBeat == null)
            {
                stage?.PresentPrivateNativeCombat(priorBoard, view, false);
                if (freshReceipt) PresentZoneCells(target, priorBoard, state);
                if (isIcarus) actor.PresentVulnerability(HasVulnerability(view), false);
            }
            if (playJewelFeedback && target != null)
            {
                jewelEffects ??= new CoopJewelHudEffects();
                jewelEffects.Attach(target);
                jewelEffects.Play(view, cue =>
                {
                    if (!keyedArrow || cue != ArenaAudioCue.Attack) battleAudio?.Play(cue);
                });
            }
        }

        private void PresentZoneCells(VisualElement root, CoopNativeView before, PlayState state)
        {
            var view = state.Coop;
            if (root == null || before == null || view.Terminal || WorldPresentationSettings.ReducedMotion ||
                (CoopWorldEntry.IsAlphaCampaign && !AlphaPlayerPresentation.Current.effects) ||
                view.Version != session?.State?.Version) return;
            bool activation = state.HasCommittedFireZone && view.FireZoneCells.Count > 0;
            var cells = activation ? view.FireZoneCells.ToArray() : before.FireZoneCells.Except(view.FireZoneCells).ToArray();
            if (cells.Length == 0) return;
            fireZoneEffects ??= new CoopFireZoneHudEffects();
            fireZoneEffects.Play(root, cells, activation, jewelFeedbackSpeed);
        }

        private bool PlayBossAudio(CoopNativeView before, CoopNativeView after, bool keyedWarden)
        {
            // The projection has no event stream. Use observable deltas for
            // a single committed step, including attacks without a telegraph.
            if (battleAudio == null || after.Version != before.Version + 1) return false;
            var impact = false;
            for (var seat = 0; seat < after.Participants.Count; seat++)
            {
                var prior = before.Participants[seat];
                var current = after.Participants[seat];
                // An expired shield alone does not establish an impact.
                if (current.Health < prior.Health || (current.ShieldTurns > 0 && current.Shield < prior.Shield))
                {
                    impact = true;
                    break;
                }
            }
            if (impact && !keyedWarden) battleAudio.Play(ArenaAudioCue.Impact);

            var priorAttack = before.PendingAttack;
            var nextAttack = after.PendingAttack;
            // An attack can resolve and a fresh warning appear in the same step.
            var warning = nextAttack != null &&
                (priorAttack == null || (priorAttack.Remaining == 1 && after.Round > before.Round));
            if (warning) battleAudio.Play(ArenaAudioCue.BossWarning);
            return impact || warning;
        }

        private static bool BoardChanged(CoopNativeView before, CoopNativeView after)
        {
            for (int index = 0; index < after.Board.Count; index++)
            {
                var oldTile = before.Board[index];
                var newTile = after.Board[index];
                if (oldTile?.Identity != newTile?.Identity || oldTile?.Multiplier != newTile?.Multiplier)
                    return true;
            }
            return false;
        }

        public void Render(CoopNativeView view)
        {
            if (view == null) return;
            var target = document != null ? document.rootVisualElement : null;
            if (target == null) return;
            jewelEffects?.Clear();
            fireZoneEffects?.Clear();
            boardMotion?.Clear();
            var body = target.Q<ScrollView>("coop-hud-scroll");
            if (body == null)
            {
                target.Clear();
                body = new ScrollView
                {
                    name = "coop-hud-scroll",
                    horizontalScrollerVisibility = ScrollerVisibility.Hidden
                };
                body.AddToClassList("coop-hud-scroll");
                var scroll = body;
                // Resize after the layout pass. The outer scroll area is set
                // by the HUD and does not vary when scrollbars show or hide.
                var fit = scroll.schedule.Execute(() => SizeBattle(scroll));
                fit.Pause();
                scroll.RegisterCallback<GeometryChangedEvent>(_ => fit.ExecuteLater(0));
                target.Add(body);
            }
            else
            {
                body.Clear();
                for (var index = target.childCount - 1; index >= 0; index--)
                    if (target[index] != body && target[index].name != CombatCutInCatalog.OverlayName) target.RemoveAt(index);
            }

            var remaining = session?.RemainingTurnMilliseconds;
            renderedSeconds = remaining.HasValue ? Math.Ceiling(remaining.Value / 1000) : (double?)null;
            renderedExpired = remaining == 0;
            if (renderedExpired) selected = -1;
            var presentation = CoopNativePresentation.Build(view, Select, Cast, selected,
                inputAvailable: session == null || CanSubmit && !renderedExpired);
            ApplyAlphaCampaignPortraits(presentation, view);
            turnHeader = presentation.Q<Label>(CoopNativePresentation.TurnName);
            turnHeader.text = BattleTurnLabel(view, remaining);
            turnHeader.AddToClassList("battle-turn");
            target.Insert(0, turnHeader);
            body.Add(presentation);
            var status = view.Terminal ? (view.Phase == "won" ? "Victory" : "Defeat") : feedback;
            if (submitting) target.Add(new Label("Sending action…") { name = "coop-network" });
            else if (!string.IsNullOrEmpty(status)) target.Add(new Label(status) { name = "coop-feedback" });

            var requestReward = false;
            if (view.Terminal && loadReward != null)
            {
                if (reward != null)
                    target.Add(new Label("Rewards received · " + reward) { name = "coop-reward" });
                else if (loadingReward || rewardNotice == null)
                {
                    target.Add(new Label("Waiting for settlement…") { name = "coop-reward-pending" });
                    requestReward = !loadingReward;
                }
                else
                {
                    var retryReward = new Button(() =>
                    {
                        rewardNotice = null;
                        Render(view);
                    }) { text = rewardNotice };
                    retryReward.AddToClassList("battle-primary-action");
                    target.Add(retryReward);
                }
            }
            if (session != null && view.Phase == "ready" && view.ActiveSeat == view.You)
            {
                var start = new Button(() => Cast("start")) { name = "coop-battle-start", text = "Start battle" };
                start.SetEnabled(CanSubmit);
                start.AddToClassList("battle-primary-action");
                target.Add(start);
            }
            if (returnToHub != null || session != null) target.Add(BuildFooter(view));
            SizeBattle(body);
            if (requestReward) _ = ReadRewardAsync();
        }

        // The committed Ultimate receipt resolves the card; presentation only.
        private void ShowUltimateCutIn(CoopNativeView view)
        {
            var own = view.Own;
            var ability = view.Abilities?.FirstOrDefault(entry => entry.Kind == "ultimate");
            var title = ability != null ? CoopNativePresentation.AbilityTitle(view, "ultimate", ability) : CoopNativePresentation.ActionName("ultimate");
            var element = CoopNativePresentation.PetElement(own.PetId);
            var name = !string.IsNullOrWhiteSpace(alphaPet?.name) ? alphaPet.name
                : !string.IsNullOrWhiteSpace(own.Name) ? own.Name : Title(own.PetId, "Your Pet");
            var rank = own.Rank ?? alphaPet?.rank;
            var cardArt = CombatCutInCatalog.SignatureArt(own.PetId, ability?.Id, rank);
            var portrait = cardArt ?? AlphaCampaignPortraits.Race(own.PetId, own.Form);
            var detail = element == null ? $"Lv {own.Level}" : $"Lv {own.Level} · {CoopNativePresentation.ElementName(element)}";
            if (CombatCutInCatalog.IsSignature(rank) && cardArt == null) detail += " · Signature artwork pending";
            QueueCutIn(CombatCutInCatalog.Ultimate(name, title, element, detail, portrait, null, rank));
        }

        // The engine durably commits the form change; the card narrates it.
        private void ShowTransformationCutIn(CoopNativeView view)
        {
            var element = OpponentElement(view.BossId);
            var name = Title(ScoutId(view.BossId), "Opponent");
            QueueCutIn(CombatCutInCatalog.Transformation(
                name, CampaignLocale.Text("battle.form_two", "Form II"), element,
                CoopNativePresentation.ElementName(element) + " · " + CampaignLocale.Text("battle.form_change", "Form Change"),
                AlphaCampaignPortraits.Warden(view.BossId, view.BossState.Phase)));
        }

        private void QueueCutIn(CombatCutInModel model)
        {
            cutInQueue.Enqueue(model);
            if (combatCutIn == null) PlayNextCutIn();
        }

        private void PlayNextCutIn()
        {
            combatCutIn = null;
            var target = document != null ? document.rootVisualElement : null;
            if (target == null || !cutInQueue.TryDequeue(out var model)) return;
            if (model.Kind == CombatCutInKind.Transformation && previous?.Terminal == false)
                battleAudio?.Play(ArenaAudioCue.BossWarning);
            combatCutIn = CombatCutIn.Show(target, model, WorldPresentationSettings.ReducedMotion, PlayNextCutIn);
        }

        private static string ScoutId(string bossId) =>
            bossId != null && bossId.EndsWith("-regular", StringComparison.Ordinal)
                ? bossId.Substring(0, bossId.Length - "-regular".Length) + "-scout" : bossId;

        private void ClearUltimateCue()
        {
            cutInQueue.Clear();
            combatCutIn?.Dispose();
            combatCutIn = null;
        }

        private static void SizeBattle(ScrollView scroll) =>
            BattleScreenLayout.Size(scroll, scroll.contentViewport.contentRect.size, fillViewport: false);

        private bool CanSubmit => session != null && !recovering && !leaving && !submitting &&
            !session.HasTransportFault && !session.HasPendingCommand;

        private VisualElement BuildFooter(CoopNativeView view)
        {
            var footer = new VisualElement { name = "coop-footer" };
            footer.AddToClassList("coop-footer");
            var leave = new Button(Leave) { name = "coop-return", text = exitLabel };
            leave.AddToClassList("coop-footer-button");
            leave.SetEnabled(!recovering && !leaving && (!terminalExitOnly || reward != null));
            if (returnToHub == null || terminalExitOnly && !view.Terminal)
                leave.AddToClassList("coop-footer-hidden");
            footer.Add(leave);

            var retry = session?.HasPendingCommand == true;
            var needsRecovery = !submitting && (retry || session?.HasTransportFault == true);
            var recover = new Button(() => _ = RecoverAsync())
            {
                name = retry ? "coop-retry" : "coop-reconnect",
                text = retry ? "Retry pending command" : "Reconnect",
            };
            recover.AddToClassList("coop-footer-button");
            recover.SetEnabled(needsRecovery && !recovering && !leaving);
            if (!needsRecovery && !recovering) recover.AddToClassList("coop-footer-hidden");
            footer.Add(recover);
            return footer;
        }

        private void Leave()
        {
            var exit = returnToHub;
            if (exit == null || recovering || leaving) return;
            leaving = true;
            GetComponent<PetArenaMvpController>()?.FirstPlayableIcarus?.ReturnToIdle(false);
            Refresh();
            exit();
        }

        private async Task ReadRewardAsync()
        {
            if (loadingReward || loadReward == null) return;
            loadingReward = true;
            var loader = loadReward;
            try
            {
                var receipt = await loader();
                if (loadReward == loader) reward = receipt;
            }
            catch (Exception)
            {
                if (loadReward == loader) rewardNotice = "Check settlement receipt";
            }
            finally
            {
                if (this != null && loadReward == loader)
                {
                    loadingReward = false;
                    Refresh();
                }
            }
        }

        private async Task RecoverAsync(bool renewal = false)
        {
            var current = session;
            var retry = current?.HasPendingCommand == true;
            if (current == null || recovering || leaving) return;
            if (!retry && !current.HasTransportFault && !(renewal && current.NeedsRefresh)) return;
            recovering = true;
            if (!renewal)
            {
                presentationAdmission++;
                GetComponent<PetArenaMvpController>()?.FirstPlayableIcarus?.ReturnToIdle(false);
                selected = -1;
                Refresh();
            }

            try
            {
                if (retry) await current.RetryAsync();
                else await current.ReconnectAsync();
            }
            catch (NativeFailure failure)
            {
                var category = failure.Reason == Failure.Rejected ? failure.Reason + "/" + failure.Code : failure.Reason.ToString();
                Debug.LogWarning("Coop recovery failed: " + category);
            }
            catch (OperationCanceledException) { }
            finally
            {
                if (this != null && session == current)
                {
                    recovering = false;
                    // A render during renewal can disable controls even if the
                    // replacement socket resumes the same committed version.
                    if (!renewal || renderedRecovery || current.HasTransportFault || current.State?.Coop?.Version != renderedVersion)
                        Refresh();
                }
            }
        }

        private void Select(int cell)
        {
            if (IsPresentingCombatBeat && CanShowCombatBeat) return;
            if (!CanSubmit || session.RemainingTurnMilliseconds == 0) return;
            var view = session.State?.Coop;
            if (view == null || view.Terminal || !CoopNativePresenter.CanAct(view)) return;
            if (selected < 0)
            {
                selected = cell;
                Render(view);
                return;
            }
            if (selected == cell) { selected = -1; Render(view); return; }
            if (!view.CanSwap(selected, cell))
            {
                selected = cell;
                Render(view);
                return;
            }
            var first = selected;
            selected = -1;
            Submit(current => current.SwapAsync(first, cell));
        }

        private void Cast(string kind)
        {
            switch (kind)
            {
                case "start": Submit(current => current.StartAsync()); break;
                case "guard": Submit(current => current.GuardAsync()); break;
                case "skill": Submit(current => current.SkillAsync()); break;
                case "signature": Submit(current => current.SignatureAsync()); break;
                case "fire-zone": Submit(current => current.FireZoneAsync()); break;
                case "ultimate": Submit(current => current.UltimateAsync()); break;
                case CoopNativeIntent.EndTurn: Submit(current => current.EndTurnAsync()); break;
            }
        }

        private async void Submit(Func<CoopNativePlaySession, Task<PlayState>> send)
        {
            if (!CanSubmit || session.RemainingTurnMilliseconds == 0) return;
            if (IsPresentingCombatBeat && CanShowCombatBeat) return;
            var current = session;
            var requested = current.State;
            submitting = true;
            Refresh();
            try
            {
                // The transport serializes exchanges. Preserve the click while a
                // background read completes, then check the original target version.
                if (sharedBoardRead is { IsCompleted: false }) await sharedBoardRead;
                if (this == null || session != current || leaving || recovering || current.HasTransportFault) return;
                var latest = current.State;
                if (latest == null || latest.Version != requested.Version || latest.Epoch != requested.Epoch ||
                    current.RemainingTurnMilliseconds == 0)
                {
                    feedback = "Action was not committed · The turn moved on";
                    return;
                }
                await send(current);
            }
            catch (NativeFailure failure)
            {
                if (this != null && session == current)
                {
                    feedback = current.HasPendingCommand ? "Confirmation interrupted. Retry the pending command." :
                        "Action was not committed · " + failure.Reason;
                    if (current.State?.Coop?.IsTimed == true &&
                        failure.Code == Aetheria.Native.Public.V1.ErrorCode.StaleVersion)
                        await RecoverAsync(renewal: true);
                }
            }
            catch (OperationCanceledException) { }
            finally
            {
                if (this != null && session == current)
                {
                    submitting = false;
                    Refresh();
                }
            }
        }
    }
}
