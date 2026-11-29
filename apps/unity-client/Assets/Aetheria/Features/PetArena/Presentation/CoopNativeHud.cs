using System.Linq;
using System;
using Aetheria.Networking;
using Aetheria.PetArena.Vfx;
using Aetheria.PetArena.Infrastructure;
using Aetheria.World.Presentation;
using System.Threading.Tasks;
using UnityEngine;
using Cue = Aetheria.Icarus.IcarusFirstPlayableActor.ActionCue;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // Scene adapter for the cooperative HUD. A lobby supplies the admitted
    // CoopNativePlaySession; this component renders only committed projections
    // and forwards intents. It never computes damage, rewards or turn order.
    [RequireComponent(typeof(UIDocument))]
    public sealed class CoopNativeHud : MonoBehaviour
    {
        [SerializeField] private UIDocument document;
        private CoopNativePlaySession session;
        private int selected = -1;
        private Action returnToHub;
        private float nextRefresh;
        private Label turnHeader;
        private double? renderedSeconds;
        private bool renderedExpired;
        private Task sharedBoardRead;
        private bool renderedReconnect, renderedRecovery, loadingReward;
        private bool recovering, leaving, submitting;
        private Func<Task<string>> loadReward;
        private string reward, rewardNotice, feedback;
        private bool terminalExitOnly;
        private string exitLabel;
        private CoopNativeView previous;
        private uint presentationAdmission;
        private Label ultimateCue;
        private float ultimateCueUntil;
        private ArenaAudioDirector battleAudio;
        private CoopJewelHudEffects jewelEffects;
        private CoopFireZoneHudEffects fireZoneEffects;
        private CoopBoardMotion boardMotion;
        private int jewelFeedbackSpeed = 1;
        private const string JewelSpeedPreference = "aetheria.campaign.jewel_feedback_speed";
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
            jewelFeedbackSpeed = PlayerPrefs.GetInt(JewelSpeedPreference, 1) == 2 ? 2 : 1;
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
            stage?.FirstPlayableIcarus?.CancelPrivateArrow();
            presentationAdmission++;
            session = admitted;
            returnToHub = returnAction;
            exitLabel = returnLabel;
            terminalExitOnly = requireSettlement;
            selected = -1;
            renderedVersion = ulong.MaxValue;
            Refresh();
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
            jewelEffects?.Update(Time.unscaledDeltaTime, jewelFeedbackSpeed, reducedMotion);
            if (reducedMotion) boardMotion?.Clear();
            else boardMotion?.Update(Time.unscaledDeltaTime, jewelFeedbackSpeed);
            if (ultimateCue != null)
            {
                var left = ultimateCueUntil - Time.unscaledTime;
                if (left <= 0) ClearUltimateCue();
                else ultimateCue.style.opacity = WorldPresentationSettings.ReducedMotion ? 1 : Mathf.Min(1, left / .2f);
            }
            var view = session?.State?.Coop;
            if (view == null) return;
            var remaining = session.RemainingTurnMilliseconds;
            var seconds = remaining.HasValue ? Math.Ceiling(remaining.Value / 1000) : (double?)null;
            if (turnHeader != null && view.Version == renderedVersion && seconds != renderedSeconds)
            {
                renderedSeconds = seconds;
                turnHeader.text = CoopNativePresenter.TurnLabel(view, remaining);
            }
            if (recovering || leaving || submitting) return;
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
            bool privateSolo = actor != null && view.RulesetId == CoopNativeView.FunctionalSoloRuleset;
            bool isIcarus = privateSolo && view.Own.PetId == Aetheria.Icarus.IcarusSignaturePresentation.PetId;
            bool freshReceipt = previous != null && view.Version == previous.Version + 1 && state.ReceiptId != null;
            bool committedUltimate = isIcarus && freshReceipt && state.HasCommittedUltimate;
            bool phaseChanged = freshReceipt && view.BossState.Phase > previous.BossState.Phase;
            bool targetAffected = freshReceipt && (phaseChanged ||
                view.BossState.Health < previous.BossState.Health || view.BossState.Shield < previous.BossState.Shield);
            bool committedNormal = freshReceipt && view.JewelFeedback.Any(effect =>
                effect.Kind == "sword-damage" && effect.Seat == view.You);
            bool usesArrow = isIcarus && actor.HasPrivateArrow && (committedNormal ||
                state.CommittedCoopAction == CoopNativeIntent.Skill);
            Action arrowImpact = null;
            if (usesArrow && targetAffected)
            {
                var admission = presentationAdmission;
                arrowImpact = () =>
                {
                    if (this != null && admission == presentationAdmission && !leaving)
                        stage.PresentPrivateBowImpact(phaseChanged);
                };
            }
            stage?.PresentPrivateNativeCombat(previous, view,
                freshReceipt && state.HasCommittedFireZone, committedUltimate || arrowImpact != null);
            if (privateSolo)
            {
                actor.gameObject.SetActive(isIcarus);
                if (isIcarus && previous != null && view.Version > previous.Version &&
                    view.Version - previous.Version == 1 && state.ReceiptId != null)
                {
                    switch (state.CommittedCoopAction)
                    {
                        case CoopNativeIntent.Start:
                        {
                            if (view.BossId == "cinder-terraces-warden")
                                actor.FaceCinderEntry(stage.CampaignEffectPosition, Camera.main);
                            actor.PlayAction(Cue.Intro);
                            if (!view.Terminal && view.BossId == "cinder-terraces-warden" &&
                                !WorldPresentationSettings.ReducedMotion)
                            {
                                var admission = presentationAdmission;
                                Aetheria.Icarus.IcarusUltimateCinematic.BeginEncounter(actor,
                                    stage.CampaignEffectPosition, document?.rootVisualElement,
                                    () => this == null || admission != presentationAdmission || leaving ||
                                        WorldPresentationSettings.ReducedMotion);
                            }
                            break;
                        }
                        case CoopNativeIntent.Guard:
                            actor.PlayAction(Cue.Guard, stage.CampaignEffectPosition);
                            break;
                        case CoopNativeIntent.Skill:
                            actor.PlayAction(Cue.Rage, stage.CampaignEffectPosition, arrowImpact);
                            break;
                        case CoopNativeIntent.Signature:
                            actor.PlayAction(Cue.Signature, stage.CampaignEffectPosition);
                            break;
                        case CoopNativeIntent.Ultimate:
                        {
                            var admission = presentationAdmission;
                            actor.PlayCommittedUltimate(stage.CampaignEffectPosition, document?.rootVisualElement,
                                WorldPresentationSettings.ReducedMotion, targetAffected ? () =>
                                {
                                    if (this != null && admission == presentationAdmission && !leaving)
                                        stage.PresentPrivateUltimateImpact(phaseChanged);
                                } : null);
                            break;
                        }
                        case CoopNativeIntent.FireZone:
                            actor.SetCommittedWingCue(WorldPresentationSettings.ReducedMotion);
                            actor.PlayAction(Cue.Signature, stage.CampaignEffectPosition);
                            break;
                        default:
                            if (committedNormal)
                                actor.PlayAction(Cue.Normal, stage.CampaignEffectPosition, arrowImpact);
                            break;
                    }
                    if (view.Terminal)
                        actor.PlayAction(view.Phase == "won" ? Cue.Victory : Cue.Defeat);
                    else if (view.Own.Health < previous.Own.Health)
                        actor.PlayAction(Cue.Damage);
                }
                if (isIcarus)
                {
                    bool vulnerable = !view.Terminal && view.Own.Statuses.Any(status => status.Kind == "vulnerability");
                    bool arrival = previous != null && view.Version == previous.Version + 1 &&
                        !previous.Own.Statuses.Any(status => status.Kind == "vulnerability");
                    actor.PresentVulnerability(vulnerable, arrival);
                }
            }
            var priorBoard = previous;
            var playBoardMotion = priorBoard != null && view.Version > priorBoard.Version &&
                view.Version - priorBoard.Version == 1 && state.ReceiptId != null && view.BoardMotion != null &&
                !WorldPresentationSettings.ReducedMotion;
            var playJewelFeedback = previous != null && view.Version > previous.Version &&
                view.Version - previous.Version == 1 && state.ReceiptId != null && view.JewelFeedback.Count > 0;
            if (previous != null && view.Version > previous.Version)
            {
                selected = -1;
                feedback = null;
                ClearUltimateCue();
                if (view.Version - previous.Version == 1 && state.ReceiptId != null && state.HasCommittedUltimate)
                    ultimateCueUntil = Time.unscaledTime + 1.5f;
                if (view.Terminal)
                {
                    battleAudio?.SetCombatScore(ArenaCombatScore.None);
                    if (!previous.Terminal)
                        battleAudio?.Play(view.Phase == "won" ? ArenaAudioCue.Victory : ArenaAudioCue.Defeat);
                }
                else if (view.BossState.Phase > previous.BossState.Phase)
                {
                    feedback = "The Boss transformed";
                    battleAudio?.SetCombatScore(ArenaCombatScore.BossPhaseTwo);
                    battleAudio?.Play(ArenaAudioCue.BossWarning);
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
                    if (BoardChanged(previous, view)) battleAudio?.Play(ArenaAudioCue.TileMatch);
                    if (!PlayBossAudio(previous, view))
                    {
                        if (feedback != null) battleAudio?.Play(ArenaAudioCue.UiConfirm);
                        else if (!committedUltimate && arrowImpact == null && view.BossState.Health < previous.BossState.Health)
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
            Render(view);
            var target = document != null ? document.rootVisualElement : null;
            if (target != null && priorBoard != null && !view.Terminal && !WorldPresentationSettings.ReducedMotion &&
                state.ReceiptId != null && view.Version == priorBoard.Version + 1)
            {
                var activation = state.HasCommittedFireZone && view.FireZoneCells.Count > 0;
                var cells = activation ? view.FireZoneCells.ToArray() :
                    priorBoard.FireZoneCells.Except(view.FireZoneCells).ToArray();
                if (cells.Length > 0)
                {
                    fireZoneEffects ??= new CoopFireZoneHudEffects();
                    fireZoneEffects.Play(target, cells, activation, jewelFeedbackSpeed);
                }
            }
            if (playBoardMotion && target != null)
            {
                boardMotion ??= new CoopBoardMotion();
                boardMotion.Play(target, priorBoard, view);
            }
            if (playJewelFeedback && target != null)
            {
                jewelEffects ??= new CoopJewelHudEffects();
                jewelEffects.Attach(target);
                jewelEffects.Play(view, cue => battleAudio?.Play(cue));
            }
        }

        private bool PlayBossAudio(CoopNativeView before, CoopNativeView after)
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
            if (impact) battleAudio.Play(ArenaAudioCue.Impact);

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
                    if (target[index] != body) target.RemoveAt(index);
            }

            var remaining = session?.RemainingTurnMilliseconds;
            renderedSeconds = remaining.HasValue ? Math.Ceiling(remaining.Value / 1000) : (double?)null;
            renderedExpired = remaining == 0;
            if (renderedExpired) selected = -1;
            var presentation = CoopNativePresentation.Build(view, Select, Cast, selected,
                inputAvailable: session == null || CanSubmit && !renderedExpired);
            turnHeader = presentation.Q<Label>(CoopNativePresentation.TurnName);
            turnHeader.text = CoopNativePresenter.TurnLabel(view, remaining);
            turnHeader.AddToClassList("battle-turn");
            if (view.HasAdvancedJewels) AddJewelSpeedControl(turnHeader);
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
            if (ultimateCueUntil > Time.unscaledTime) MountUltimateCue(target);
            if (requestReward) _ = ReadRewardAsync();
        }

        private void MountUltimateCue(VisualElement target)
        {
            if (ultimateCue == null)
            {
                ultimateCue = new Label(CampaignLocale.Text("battle.ultimate_skill", "Ultimate Skill"))
                {
                    name = "coop-ultimate-cue",
                    pickingMode = PickingMode.Ignore
                };
                CampaignLocale.ApplyFont(ultimateCue);
                var style = ultimateCue.style;
                style.position = Position.Absolute;
                style.left = new Length(25, LengthUnit.Percent);
                style.right = new Length(25, LengthUnit.Percent);
                style.bottom = 64;
                style.backgroundColor = new Color(.09f, .07f, .17f, .96f);
                style.color = new Color(1f, .9f, .67f);
                style.paddingTop = 8;
                style.paddingBottom = 8;
                style.unityTextAlign = TextAnchor.MiddleCenter;
                style.unityFontStyleAndWeight = FontStyle.Bold;
            }
            target.Add(ultimateCue);
        }

        private void ClearUltimateCue()
        {
            ultimateCue?.RemoveFromHierarchy();
            ultimateCue = null;
            ultimateCueUntil = 0;
        }

        private static void SizeBattle(ScrollView scroll) =>
            BattleScreenLayout.Size(scroll, scroll.contentViewport.contentRect.size, fillViewport: false);

        private void AddJewelSpeedControl(VisualElement header)
        {
            string SpeedLabel() => jewelFeedbackSpeed == 2
                ? CampaignLocale.Text("battle.speed_2x", "Speed ×2")
                : CampaignLocale.Text("battle.speed_1x", "Speed ×1");
            var control = new Button { name = "coop-jewel-speed", text = SpeedLabel() };
            control.clicked += () =>
            {
                jewelFeedbackSpeed = jewelFeedbackSpeed == 1 ? 2 : 1;
                PlayerPrefs.SetInt(JewelSpeedPreference, jewelFeedbackSpeed);
                PlayerPrefs.Save();
                control.text = SpeedLabel();
            };
            control.style.position = Position.Absolute;
            control.style.right = 6;
            control.style.top = control.style.bottom = 3;
            control.style.marginTop = control.style.marginBottom = 0;
            CampaignLocale.ApplyFont(control);
            header.Add(control);
        }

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
            GetComponent<PetArenaMvpController>()?.FirstPlayableIcarus?.CancelPrivateArrow();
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
                GetComponent<PetArenaMvpController>()?.FirstPlayableIcarus?.CancelPrivateArrow();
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
            if (boardMotion?.IsPlaying == true) return;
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
