using System;
using System.Collections;
using System.Linq;
using Aetheria.Icarus;
using Aetheria.Networking;
using Aetheria.World.Presentation;
using UnityEngine;
using UnityEngine.UIElements;
using Cue = Aetheria.Icarus.IcarusFirstPlayableActor.ActionCue;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class CoopNativeHud
    {
        // Hand control back early enough for the player to choose another move.
        private const int CombatInputReserveMs = 3000;
        private Coroutine combatBeat;
        private VisualElement combatCenter;
        private Button skipBeat;
        private Label attackName;
        private IcarusUltimateCinematic activeCut;
        private ulong cutVersion;
        internal bool IsPresentingCombatBeat => combatBeat != null || boardMotion?.IsPlaying == true;
        private bool CanShowCombatBeat => session != null && !recovering && !leaving &&
            !session.HasTransportFault && !WorldPresentationSettings.ReducedMotion &&
            !(session.RemainingTurnMilliseconds <= CombatInputReserveMs);

        private IEnumerator ShowCombatBeat(VisualElement root, IcarusFirstPlayableActor actor,
            PetArenaMvpController stage, PlayState receipt, bool normal, Action present, Action onReturn)
        {
            // Refresh owns the committed view. Only the audiovisual response waits for gravity/refill.
            yield return null;
            while (boardMotion?.IsPlaying == true && CanShowCombatBeat) yield return null;
            if (session?.State?.Version != receipt.Version || session.HasTransportFault || recovering || leaving)
            {
                combatBeat = null;
                yield break;
            }
            present();
            combatCenter = root.Q("battle-center");
            if (combatCenter != null && CanShowCombatBeat)
            {
                combatCenter.SetEnabled(false);
                var abilityKind = receipt.HasCommittedFireZone ? CoopNativeView.FireZone : receipt.CommittedCoopAction;
                var ability = receipt.Coop.Abilities.FirstOrDefault(entry => entry.Kind == abilityKind);
                var title = ability != null ? CoopNativePresentation.AbilityTitle(receipt.Coop, ability.Kind, ability) :
                    normal ? CampaignLocale.Text("battle.normal_attack", "Normal attack") :
                    CampaignLocale.Text("battle.boss_attack", "Boss attack");
                attackName = new Label(title) { pickingMode = PickingMode.Ignore };
                attackName.AddToClassList("battle-attack-name");
                CampaignLocale.ApplyFont(attackName);
                root.Add(attackName);
                skipBeat = new Button(() =>
                {
                    CancelCombatBeat();
                    onReturn();
                }) { name = "coop-skip-beat",
                    text = CampaignLocale.Text("battle.return_board", "Return to board") };
                skipBeat.AddToClassList("battle-return-board");
                root.Add(skipBeat);
                var started = Time.unscaledTime;
                while (CanShowCombatBeat && combatCenter.panel != null && !Input.GetKeyDown(KeyCode.Escape))
                {
                    var elapsed = Time.unscaledTime - started;
                    SetBoardPresence(1f - Mathf.SmoothStep(0, 1, elapsed / .13f));
                    if (elapsed >= 2.65f || (elapsed >= .55f && !actor.IsPerformingAction && !stage.IsPresentingPrivateAttack))
                        break;
                    yield return null;
                }
                var returning = Time.unscaledTime;
                while (CanShowCombatBeat && combatCenter.panel != null && Time.unscaledTime - returning < .14f)
                {
                    SetBoardPresence(Mathf.SmoothStep(0, 1, (Time.unscaledTime - returning) / .14f));
                    yield return null;
                }
            }
            RestoreCombatBoard();
            combatBeat = null;
            onReturn();
        }

        private void SetBoardPresence(float weight)
        {
            combatCenter.style.opacity = weight;
            var size = Mathf.Lerp(.90f, 1f, weight);
            combatCenter.style.scale = new Scale(new Vector3(size, size, 1));
        }

        private void RestoreCombatBoard()
        {
            if (combatCenter != null)
            {
                combatCenter.style.opacity = StyleKeyword.Null;
                combatCenter.style.scale = StyleKeyword.Null;
                combatCenter.SetEnabled(true);
                combatCenter = null;
            }
            attackName?.RemoveFromHierarchy();
            attackName = null;
            skipBeat?.RemoveFromHierarchy();
            skipBeat = null;
        }

        private void FinishCameraCut()
        {
            activeCut?.Finish();
            activeCut = null;
        }

        private void CancelCombatBeat()
        {
            if (combatBeat != null) StopCoroutine(combatBeat);
            combatBeat = null;
            RestoreCombatBoard();
            FinishCameraCut();
        }

        private static bool TargetAffected(CoopNativeView before, CoopNativeView after) =>
            before != null && (after.BossState.Phase > before.BossState.Phase ||
                after.BossState.Health < before.BossState.Health || after.BossState.Shield < before.BossState.Shield);

        private static bool HasVulnerability(CoopNativeView view) => !view.Terminal &&
            view.Own.Statuses.Any(status => status.Kind == "vulnerability");

        private void PresentIcarusReceipt(PetArenaMvpController stage, IcarusFirstPlayableActor actor,
            CoopNativeView before, PlayState state, bool committedNormal, bool keyedArrow)
        {
            var view = state.Coop;
            var admission = presentationAdmission;
            bool Current() => this != null && session?.State?.Version == view.Version &&
                presentationAdmission == admission && !leaving && !recovering && !session.HasTransportFault;
            var phaseChanged = view.BossState.Phase > before.BossState.Phase;
            Action arrowImpact = keyedArrow ? () => { if (Current()) stage.PresentPrivateBowImpact(phaseChanged); } : null;
            var wardenHit = stage.PresentPrivateNativeCombat(before, view,
                state.HasCommittedFireZone || state.HasCommittedUltimate || keyedArrow, () =>
                {
                    if (Current()) actor.PlayAction(view.Phase == "lost" ? Cue.Defeat : Cue.Damage);
                });
            switch (state.CommittedCoopAction)
            {
                case CoopNativeIntent.Start:
                {
                    if (view.BossId == "cinder-terraces-warden")
                        actor.FaceCinderEntry(stage.CampaignEffectPosition, Camera.main);
                    actor.PlayAction(Cue.Intro);
                    if (!view.Terminal && view.BossId == "cinder-terraces-warden" &&
                        CanShowCombatBeat)
                    {
                        IcarusUltimateCinematic.BeginEncounter(actor,
                            stage.CampaignEffectPosition, document?.rootVisualElement,
                            () => !Current() || !CanShowCombatBeat);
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
                    actor.PlayCommittedUltimate(stage.CampaignEffectPosition, document?.rootVisualElement,
                        !CanShowCombatBeat, TargetAffected(before, view) ? () =>
                        {
                            if (Current())
                                stage.PresentPrivateUltimateImpact(phaseChanged);
                        } : null);
                    break;
                }
                case CoopNativeIntent.FireZone:
                    actor.PlayCommittedFireZone(stage.CampaignEffectPosition, WorldPresentationSettings.ReducedMotion,
                        () => { if (Current()) stage.PresentPrivateFireZoneCast(); });
                    break;
                default:
                    if (committedNormal)
                        actor.PlayAction(Cue.Normal, stage.CampaignEffectPosition, arrowImpact);
                    break;
            }
            if (state.HasCommittedUltimate || state.CommittedCoopAction == CoopNativeIntent.Start)
            {
                activeCut = actor.GetComponent<IcarusUltimateCinematic>();
                cutVersion = view.Version;
            }
            if (view.Terminal && !(wardenHit && view.Phase == "lost"))
                actor.PlayAction(view.Phase == "won" ? Cue.Victory : Cue.Defeat);
            else if (!wardenHit && view.Own.Health < before.Own.Health)
                actor.PlayAction(Cue.Damage);
            actor.PresentVulnerability(HasVulnerability(view), !HasVulnerability(before));
        }
    }
}
