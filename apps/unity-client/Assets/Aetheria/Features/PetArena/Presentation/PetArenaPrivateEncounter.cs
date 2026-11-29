using System;
using System.Linq;
using Aetheria.Networking;
using Aetheria.PetArena.Domain;
using Aetheria.PetArena.Vfx;
using Aetheria.World.Presentation;
using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class PetArenaMvpController
    {
        private const string WardenId = "cinder-terraces-warden";
        [SerializeField] private GameObject privateWardenPrefab;
        [SerializeField] private AnimationClip[] privateWardenClips;
        private GameObject warden;
        private GameObject[] fallbackOpponent;
        private AnimationClip wardenIdle, wardenAttack, wardenHit, wardenSkill, currentWardenClip;
        private float wardenClipStarted, retaliateAt;
        private bool wardenDown, telegraph, zoneVisible;
        private ArenaPresentationBridge privateEffects;
        private bool ShowingWarden => warden != null && warden.activeSelf;

        public void InstallPrivateCinderWarden(GameObject prefab, AnimationClip[] clips)
        {
            if (prefab == null || clips == null)
                throw new ArgumentException("The private Cinder Warden requires its qualified model and clips.");
            Clip(clips, "Idle");
            Clip(clips, "Attack");
            Clip(clips, "Hit");
            Clip(clips, "Skill");
            privateWardenPrefab = prefab;
            privateWardenClips = clips;
        }

        private static AnimationClip Clip(AnimationClip[] clips, string role) =>
            clips.Single(clip => clip.name == WardenId + "_" + role && clip.length > 0);

        private void BuildPrivateWarden()
        {
            if (privateWardenPrefab == null) return;
            fallbackOpponent = Enumerable.Range(0, enemyRoot.childCount)
                .Select(index => enemyRoot.GetChild(index).gameObject).ToArray();
            var mount = new GameObject("Cinder Warden mount").transform;
            mount.SetParent(enemyRoot, false);
            warden = Instantiate(privateWardenPrefab, mount);
            warden.name = "Cinder Warden";
            foreach (var animator in warden.GetComponentsInChildren<Animator>(true)) animator.enabled = false;
            foreach (var animation in warden.GetComponentsInChildren<Animation>(true)) animation.enabled = false;
            var skin = warden.GetComponentInChildren<SkinnedMeshRenderer>(true);
            if (skin == null) throw new InvalidOperationException("Cinder Warden skin was not imported.");
            var rest = skin.bounds;
            mount.localScale = Vector3.one * (2.2f / rest.size.y);
            var grounded = skin.bounds;
            var center = new Vector3(grounded.center.x, grounded.min.y, grounded.center.z);
            mount.position += enemyRoot.position + Vector3.down * enemyRoot.localPosition.y - center;
            wardenIdle = Clip(privateWardenClips, "Idle");
            wardenAttack = Clip(privateWardenClips, "Attack");
            wardenHit = Clip(privateWardenClips, "Hit");
            wardenSkill = Clip(privateWardenClips, "Skill");
            warden.SetActive(false);
        }

        private void ShowCinderWarden(bool visible)
        {
            if (warden == null || visible == ShowingWarden) return;
            foreach (var fallback in fallbackOpponent) fallback.SetActive(!visible);
            warden.SetActive(visible);
            if (visible)
            {
                enemyRoot.localScale = Vector3.one;
                PlayWarden(wardenIdle);
            }
        }

        private ArenaPresentationBridge PrivateEffects()
        {
            if (privateEffects == null)
            {
                var prefab = Resources.Load<GameObject>("ArenaPresentation");
                var host = prefab == null ? new GameObject("Private arena presentation") : Instantiate(prefab);
                host.transform.SetParent(transform, false);
                privateEffects = ArenaPresentationBridge.Ensure(host);
            }
            privateEffects.SetReducedMotion(campaignMode ? WorldPresentationSettings.ReducedMotion : reducedMotion);
            return privateEffects;
        }

        private void PlayWarden(AnimationClip clip)
        {
            if (!ShowingWarden) return;
            currentWardenClip = clip;
            wardenClipStarted = Time.unscaledTime;
            clip.SampleAnimation(warden, 0);
        }

        private void UpdateWardenMotion()
        {
            if (!ShowingWarden || currentWardenClip == null) return;
            var time = Time.unscaledTime;
            if (retaliateAt > 0 && time >= retaliateAt)
            {
                retaliateAt = 0;
                PlayWarden(wardenAttack);
                PrivateEffects().NotifyImpact(playerRoot.position + Vector3.up * .8f);
            }
            var age = time - wardenClipStarted;
            if (currentWardenClip == wardenIdle)
            {
                var rest = campaignMode ? WorldPresentationSettings.ReducedMotion : reducedMotion;
                wardenIdle.SampleAnimation(warden, rest ? 0 : age % wardenIdle.length);
            }
            else if (age < currentWardenClip.length)
                currentWardenClip.SampleAnimation(warden, age);
            else if (wardenDown)
                currentWardenClip.SampleAnimation(warden, currentWardenClip.length);
            else
                PlayWarden(telegraph ? wardenSkill : wardenIdle);
        }

        internal void ResetPrivateEncounter()
        {
            retaliateAt = 0;
            wardenDown = telegraph = zoneVisible = false;
            if (privateEffects != null)
            {
                privateEffects.HideFireZone();
                privateEffects.BeginCombat(ArenaCombatScore.None);
            }
            PlayWarden(wardenIdle);
        }

        private void PresentPrivatePracticeCombat(ArenaAction action, ArenaActionResult result)
        {
            if (firstPlayableIcarus == null) return;
            var effects = PrivateEffects();
            if (action == ArenaAction.Intro)
            {
                effects.SetArenaAmbience(ArenaAmbience.Fire);
                if (ShowingWarden) effects.BeginBossEncounter(ArenaCombatScore.Boss);
                else effects.BeginCombat(ArenaCombatScore.Regular);
                return;
            }

            if (result.Damage > 0)
            {
                effects.NotifyAttack(ArenaElement.Fire, CampaignEffectPosition);
                PlayWarden(wardenHit);
            }
            if (result.Retaliation > 0)
            {
                if (ShowingWarden) retaliateAt = Time.unscaledTime + wardenHit.length * .6f;
                else effects.NotifyImpact(playerRoot.position + Vector3.up * .8f);
            }
            wardenDown = battle.Phase == ArenaPhase.Victory;
            if (battle.HasFireZone && !battle.Terminal)
            {
                if (!zoneVisible)
                {
                    var center = (ArenaBattle.FireZoneSide - 1) * .5f;
                    effects.NotifyFireZone(transform.TransformPoint(battle.FireZoneColumn + center, 0,
                        battle.FireZoneRow + center), 1f, ArenaBattle.FireZoneSide);
                    zoneVisible = true;
                }
            }
            else if (zoneVisible)
            {
                effects.HideFireZone();
                zoneVisible = false;
            }
            if (!battle.Terminal) return;
            retaliateAt = 0;
            effects.BeginCombat(ArenaCombatScore.None);
            effects.Audio.Play(wardenDown ? ArenaAudioCue.Victory : ArenaAudioCue.Defeat);
        }

        internal void PresentPrivateNativeCombat(CoopNativeView before, CoopNativeView view,
            bool committedFireZone, bool committedUltimate)
        {
            if (firstPlayableIcarus == null || view.RulesetId != CoopNativeView.FunctionalSoloRuleset) return;
            ShowCinderWarden(view.BossId == WardenId);
            if (before == null || view.Version <= before.Version || view.Version - before.Version != 1) return;
            var warning = view.PendingAttack != null &&
                (before.PendingAttack == null || (before.PendingAttack.Remaining == 1 && view.Round > before.Round));
            telegraph = view.PendingAttack != null;
            wardenDown = view.Phase == "won";
            var effects = PrivateEffects();
            if (view.Own.Health < before.Own.Health)
            {
                PlayWarden(wardenAttack);
                effects.Vfx.Impact(playerRoot.position + Vector3.up * .8f);
            }
            else if (warning || !committedUltimate && view.BossState.Phase > before.BossState.Phase)
                PlayWarden(wardenSkill);
            else if (!committedUltimate && view.BossState.Health < before.BossState.Health)
                PlayWarden(wardenHit);

            if (!committedUltimate && view.BossState.DotTurns > 0 && view.BossState.Health < before.BossState.Health)
                effects.Vfx.AttackImpact(ArenaElement.Fire, CampaignEffectPosition, ArenaImpactStrength.Weak);
            if (warning) effects.Vfx.BossWarning(playerRoot.position);
            if (committedFireZone && view.FireZoneActiveTurns > 0)
            {
                effects.Audio.Play(ArenaAudioCue.FireZone);
                effects.Vfx.PlayElement(ArenaElement.Fire, CampaignEffectPosition);
            }
        }

        internal void PresentPrivateUltimateImpact(bool phaseChanged)
        {
            if (this == null || !isActiveAndEnabled) return;
            PlayWarden(phaseChanged ? wardenSkill : wardenHit);
            PrivateEffects().Vfx.AttackImpact(ArenaElement.Fire, CampaignEffectPosition, ArenaImpactStrength.Strong);
        }
    }
}
