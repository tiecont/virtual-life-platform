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
        // The source Attack action winds up at frame 6 and peaks at frame 12.
        private const float WardenWindup = 5f / 21f;
        private const float WardenContact = 11f / 21f;
        private const float RetaliationPause = .14f;
        private const float RetaliationFallback = 1.9f;
        [SerializeField] private GameObject privateWardenPrefab;
        [SerializeField] private AudioClip privateCinderScore;
        [SerializeField] private AnimationClip[] privateWardenClips;
        private GameObject warden;
        private GameObject[] fallbackOpponent;
        private Transform wardenMount, wardenHead, wardenSpine, wardenCrest;
        private CinderBattleAura cinderAura;
        private Vector3 wardenRestPosition;
        private SkinnedMeshRenderer[] wardenSkins;
        private Material[] wardenMaterials;
        private MaterialPropertyBlock wardenSurface;
        private uint wardenBurnDamage;
        private int wardenBurnTurns, wardenPhase;
        private float wardenDefeatAt;
        private static readonly int BaseColor = Shader.PropertyToID("_BaseColor");
        private static readonly int EmissionColor = Shader.PropertyToID("_EmissionColor");
        private AnimationClip wardenIdle, wardenAttack, wardenHit, wardenSkill, currentWardenClip;
        private float wardenClipStarted, retaliateAt, wardenStrikeAt;
        private Action pendingWardenReaction, activeWardenReaction;
        private bool awaitingPlayerContact, pendingWardenDefeat;
        private bool wardenDown, telegraph, zoneVisible;
        private ArenaPresentationBridge privateEffects;
        private bool ShowingWarden => warden != null && warden.activeSelf;
        internal bool IsPresentingPrivateAttack => ShowingWarden &&
            (retaliateAt > 0 || currentWardenClip == wardenAttack);

        public void InstallPrivateCinderWarden(GameObject prefab, AnimationClip[] clips)
        {
            if (prefab == null || clips == null)
                throw new ArgumentException("The private Cinder Warden requires its qualified model and clips.");
            Clip(clips, "Idle");
            Clip(clips, "Attack");
            Clip(clips, "Hit");
            Clip(clips, "Skill");
            var skins = GetWardenLods(prefab);
            int[] triangleLimits = { 28000, 15000, 5000 };
            var material = skins[0].sharedMaterial;
            if (material == null || material.mainTexture == null || material.mainTexture.width > 2048 ||
                material.mainTexture.height > 2048)
                throw new ArgumentException("Pyrecrown requires its shared runtime color atlas.");
            for (var level = 0; level < skins.Length; level++)
            {
                var skin = skins[level];
                if (skin.sharedMesh == null || skin.sharedMesh.subMeshCount != 1 ||
                    skin.sharedMesh.GetIndexCount(0) == 0 || skin.sharedMesh.GetIndexCount(0) / 3 > triangleLimits[level] ||
                    skin.sharedMaterial != material || skin.rootBone != skins[0].rootBone || skin.bones.Length != 4)
                    throw new ArgumentException($"Invalid Pyrecrown mesh, material or rig at LOD {level}.");
            }
            privateWardenPrefab = prefab;
            privateWardenClips = clips;
        }

        public void InstallPrivateCinderScore(AudioClip clip) => privateCinderScore = clip;

        internal void ConfigurePrivateBossScore(ArenaAudioDirector audio, string encounter) =>
            audio.SetPrivateBossScore(firstPlayableIcarus != null && encounter == WardenId ? privateCinderScore : null);

        private static AnimationClip Clip(AnimationClip[] clips, string role) =>
            clips.Single(clip => clip.name == WardenId + "_" + role && clip.length > 0);

        private static SkinnedMeshRenderer[] GetWardenLods(GameObject model)
        {
            var skins = model.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            if (skins.Length != 3) throw new ArgumentException("Pyrecrown requires three skinned LODs.");
            return Enumerable.Range(0, skins.Length)
                .Select(level => skins.Single(skin => skin.name == $"Pyrecrown_LOD{level}"))
                .ToArray();
        }

        private void BuildPrivateWarden()
        {
            if (privateWardenPrefab == null) return;
            fallbackOpponent = Enumerable.Range(0, enemyRoot.childCount)
                .Select(index => enemyRoot.GetChild(index).gameObject).ToArray();
            var mount = wardenMount = new GameObject("Cinder Warden mount").transform;
            mount.SetParent(enemyRoot, false);
            warden = Instantiate(privateWardenPrefab, mount);
            warden.name = "Cinder Warden";
            // The source quarter view looks along local +X. Face the bowl and muzzle
            // toward the fixed battle camera with the head turned toward Icarus.
            warden.transform.localRotation = Quaternion.Euler(0f, 90f, 0f) * warden.transform.localRotation;
            foreach (var animator in warden.GetComponentsInChildren<Animator>(true)) animator.enabled = false;
            foreach (var animation in warden.GetComponentsInChildren<Animation>(true)) animation.enabled = false;
            wardenSkins = GetWardenLods(warden);
            var skin = wardenSkins[0];
            wardenSpine = skin.bones.Single(bone => bone.name == "Spine");
            wardenHead = skin.bones.Single(bone => bone.name == "Head");
            wardenCrest = skin.bones.Single(bone => bone.name == "CrestOrTail");
            var group = warden.AddComponent<LODGroup>();
            group.SetLODs(new[] {
                new LOD(.13f, new Renderer[] { skin }),
                new LOD(.055f, new Renderer[] { wardenSkins[1] }),
                new LOD(0f, new Renderer[] { wardenSkins[2] })
            });
            group.RecalculateBounds();
            var rest = skin.bounds;
            mount.localScale = Vector3.one * (2.2f / rest.size.y);
            var grounded = skin.bounds;
            var center = new Vector3(grounded.center.x, grounded.min.y, grounded.center.z);
            mount.position += enemyRoot.position + Vector3.down * enemyRoot.localPosition.y - center;
            wardenRestPosition = mount.localPosition;
            wardenMaterials = skin.sharedMaterials;
            wardenSurface = new MaterialPropertyBlock();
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
            else CancelPrivateAttack();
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
            if (currentWardenClip == wardenAttack) wardenMount.localPosition = wardenRestPosition;
            currentWardenClip = clip;
            wardenClipStarted = Time.unscaledTime;
            clip.SampleAnimation(warden, 0);
        }

        private void UpdateWardenMotion()
        {
            if (!ShowingWarden || currentWardenClip == null) return;
            var time = Time.unscaledTime;
            if (pendingWardenDefeat && time >= wardenDefeatAt) CompletePlayerContact();
            if (!pendingWardenDefeat && wardenDefeatAt > 0)
            {
                var ease = Mathf.SmoothStep(0, 1, (time - wardenDefeatAt) / .38f);
                wardenMount.localRotation = Quaternion.Euler(0, 0, -34f * ease);
                wardenMount.localPosition = wardenRestPosition;
                var ground = enemyRoot.position.y - enemyRoot.localPosition.y;
                wardenMount.position += Vector3.up * (ground - wardenSkins[0].bounds.min.y);
                wardenHit.SampleAnimation(warden, wardenHit.length * .45f);
                if (ease >= 1f) wardenDefeatAt = 0;
                return;
            }
            if (wardenDown) return;
            if (retaliateAt > 0 && time >= retaliateAt && currentWardenClip != wardenAttack)
            {
                retaliateAt = 0;
                awaitingPlayerContact = false;
                PlayWarden(wardenAttack);
                wardenStrikeAt = time + wardenAttack.length * WardenContact;
                activeWardenReaction = pendingWardenReaction;
                pendingWardenReaction = null;
            }
            var age = time - wardenClipStarted;
            if (currentWardenClip == wardenAttack)
            {
                var motionReduced = campaignMode ? WorldPresentationSettings.ReducedMotion : reducedMotion;
                wardenAttack.SampleAnimation(warden, Mathf.Min(age, wardenAttack.length));
                if (!motionReduced)
                {
                    var attackProgress = age / wardenAttack.length;
                    var arc = attackProgress < WardenContact
                        ? Mathf.InverseLerp(WardenWindup, WardenContact, attackProgress)
                        : Mathf.InverseLerp(1f, WardenContact, attackProgress);
                    var direction = Vector3.ProjectOnPlane(playerRoot.position - wardenMount.parent.position, Vector3.up).normalized;
                    wardenMount.localPosition = wardenRestPosition + wardenMount.parent.InverseTransformVector(direction)
                        * (.42f * Mathf.SmoothStep(0f, 1f, arc));
                }
                if (wardenStrikeAt > 0 && time >= wardenStrikeAt)
                {
                    wardenStrikeAt = 0;
                    var react = activeWardenReaction;
                    activeWardenReaction = null;
                    var contact = playerRoot.position + Vector3.up * .8f;
                    var effects = PrivateEffects();
                    effects.Audio.Play(ArenaAudioCue.Impact);
                    effects.Vfx.AttackImpact(ArenaElement.Fire, contact);
                    react?.Invoke();
                }
                if (age >= wardenAttack.length) PlayWarden(telegraph ? wardenSkill : wardenIdle);
                return;
            }
            if (currentWardenClip == wardenIdle)
            {
                var rest = campaignMode ? WorldPresentationSettings.ReducedMotion : reducedMotion;
                wardenIdle.SampleAnimation(warden, rest ? 0 : age % wardenIdle.length);
                if (!rest)
                {
                    // The source clips key each joint. Layer the breath and delayed
                    // crest follow-through on the freshly sampled pose, with feet planted.
                    var breath = Mathf.Sin(age * 2.15f);
                    var look = Mathf.Sin(age * .91f);
                    wardenSpine.localRotation *= Quaternion.Euler(2.4f * breath, 1.7f * look, 0f);
                    wardenHead.localRotation *= Quaternion.Euler(-3.2f * breath, 6f * look - 3f, 1.3f * look);
                    wardenCrest.localRotation *= Quaternion.Euler(4.1f * Mathf.Sin(age * 2.15f - .55f), 0f, 1.6f * look);
                }
            }
            else if (age < currentWardenClip.length)
                currentWardenClip.SampleAnimation(warden, age);
            else
                PlayWarden(telegraph ? wardenSkill : wardenIdle);
        }

        internal void CancelPrivateAttack()
        {
            retaliateAt = wardenStrikeAt = 0;
            awaitingPlayerContact = false;
            pendingWardenReaction = activeWardenReaction = null;
            if (ShowingWarden && currentWardenClip == wardenAttack) PlayWarden(wardenIdle);
        }

        internal void ResetPrivateEncounter()
        {
            CancelPrivateAttack();
            wardenDefeatAt = 0;
            pendingWardenDefeat = false;
            telegraph = zoneVisible = false;
            cinderAura?.Stop();
            if (wardenMount != null)
            {
                wardenMount.localPosition = wardenRestPosition;
                wardenMount.localRotation = Quaternion.identity;
                ProjectWardenSurface(0, 0, 1, false);
            }
            wardenDown = false;
            if (privateEffects != null)
            {
                privateEffects.HideFireZone();
                privateEffects.BeginCombat(ArenaCombatScore.None);
            }
            PlayWarden(wardenIdle);
        }

        private void PresentPrivatePracticeCombat(ArenaAction action, ArenaActionResult result, bool stagedShot)
        {
            if (firstPlayableIcarus == null) return;
            var effects = PrivateEffects();
            if (action == ArenaAction.Intro)
            {
                effects.SetArenaAmbience(ArenaAmbience.Fire);
                ConfigurePrivateBossScore(effects.Audio, ShowingWarden ? WardenId : null);
                if (ShowingWarden) effects.BeginBossEncounter(ArenaCombatScore.Boss);
                else effects.BeginCombat(ArenaCombatScore.Regular);
                return;
            }

            if (!stagedShot) PresentPrivatePracticeImpact(result);
            var victory = battle.Phase == ArenaPhase.Victory;
            if (victory && ShowingWarden)
            {
                ProjectWardenSurface(0, 0, 1, true);
                wardenDefeatAt = Time.unscaledTime;
            }
            wardenDown = victory;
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

        private void PresentPrivatePracticeImpact(ArenaActionResult result)
        {
            if (result.Damage > 0)
            {
                PrivateEffects().NotifyAttack(ArenaElement.Fire, CampaignEffectPosition);
                PlayWarden(wardenHit);
            }
            if (result.Retaliation <= 0) return;
            if (ShowingWarden) retaliateAt = Time.unscaledTime + wardenHit.length * .6f;
            else PrivateEffects().NotifyImpact(playerRoot.position + Vector3.up * .8f);
        }

        private void ProjectWardenSurface(int burnTurns, uint burnDamage, int phase, bool defeated)
        {
            if (wardenSkins == null || (wardenBurnTurns == burnTurns && wardenBurnDamage == burnDamage &&
                wardenPhase == phase && wardenDown == defeated)) return;
            wardenBurnTurns = burnTurns;
            wardenBurnDamage = burnDamage;
            wardenPhase = phase;
            // Derive only presentation brightness from the projected Burn payload. Gameplay
            // stacks, tick duration and expiry remain in the authoritative Boss state.
            var heat = burnTurns > 0 && burnDamage > 0 ? .25f + .12f * Mathf.Clamp01(burnDamage / 160f) : 0;
            for (var index = 0; index < wardenMaterials.Length; index++)
            {
                var material = wardenMaterials[index];
                wardenSkins[0].GetPropertyBlock(wardenSurface, index);
                if (material.HasProperty(BaseColor))
                {
                    var color = material.GetColor(BaseColor);
                    if (phase >= 2) color = Color.Lerp(color, new Color(.85f, .24f, .12f, color.a), .18f);
                    color = Color.Lerp(color, new Color(1f, .31f, .075f, color.a), heat);
                    if (defeated)
                    {
                        var shade = color.grayscale * .32f;
                        color = new Color(shade, shade * .88f, shade * .83f, color.a);
                    }
                    wardenSurface.SetColor(BaseColor, color);
                }
                if (material.HasProperty(EmissionColor) && material.IsKeywordEnabled("_EMISSION"))
                {
                    var emission = material.GetColor(EmissionColor);
                    if (phase >= 2) emission *= 1.4f;
                    emission += new Color(1f, .16f, .025f, 0) * heat;
                    wardenSurface.SetColor(EmissionColor, defeated ? emission * .04f : emission);
                }
                foreach (var skin in wardenSkins) skin.SetPropertyBlock(wardenSurface, index);
            }
        }

        internal bool PresentPrivateNativeCombat(CoopNativeView before, CoopNativeView view,
            bool delayedPlayerContact, Action onWardenHit = null)
        {
            if (firstPlayableIcarus == null || view.RulesetId != CoopNativeView.FunctionalSoloRuleset) return false;
            ShowCinderWarden(view.BossId == WardenId);
            if (!ShowingWarden || view.Terminal || view.Phase == "ready") cinderAura?.Stop();
            else
            {
                cinderAura ??= new CinderBattleAura(playerRoot, enemyRoot, wardenCrest);
                cinderAura.Present(view.PendingAttack != null, view.BossState.DotTurns > 0,
                    campaignMode ? WorldPresentationSettings.ReducedMotion : reducedMotion);
            }

            var adjacent = before != null && view.Version > before.Version && view.Version - before.Version == 1;
            if (before == null || view.Version > before.Version && !adjacent) CancelPrivateAttack();
            if (ShowingWarden)
            {
                var defeated = view.Phase == "won";
                if (defeated && adjacent && delayedPlayerContact && !wardenDown)
                {
                    pendingWardenDefeat = true;
                    // The projected result is already final. Hold the visual fall until contact.
                    wardenDefeatAt = Time.unscaledTime + RetaliationFallback;
                }
                else if (!pendingWardenDefeat || before == null || view.Version > before.Version)
                {
                    pendingWardenDefeat = false;
                    ProjectWardenSurface(view.BossState.DotTurns, view.BossState.DotDamage,
                        view.BossState.Phase, defeated);
                    if (defeated && !wardenDown) wardenDefeatAt = before == null ? Time.unscaledTime - .38f : Time.unscaledTime;
                    wardenDown = defeated;
                }
            }
            if (!adjacent) return false;

            var warning = view.PendingAttack != null &&
                (before.PendingAttack == null || (before.PendingAttack.Remaining == 1 && view.Round > before.Round));
            telegraph = !view.Terminal && view.PendingAttack != null;
            var effects = PrivateEffects();
            var healthLost = view.Own.Health < before.Own.Health;
            var shieldImpact = view.Own.ShieldTurns > 0 && view.Own.Shield < before.Own.Shield;
            var wardenAttackCommitted = ShowingWarden && (healthLost || shieldImpact);
            if (wardenAttackCommitted)
            {
                awaitingPlayerContact = delayedPlayerContact;
                retaliateAt = Time.unscaledTime + (delayedPlayerContact ? RetaliationFallback : 0f);
                pendingWardenReaction = healthLost ? onWardenHit : null;
            }
            else if (healthLost)
                effects.Vfx.Impact(playerRoot.position + Vector3.up * .8f);
            else if (!IsPresentingPrivateAttack && !view.Terminal &&
                (warning || !delayedPlayerContact && view.BossState.Phase > before.BossState.Phase))
                PlayWarden(wardenSkill);
            else if (!IsPresentingPrivateAttack && !delayedPlayerContact && view.BossState.Health < before.BossState.Health)
                PlayWarden(wardenHit);

            if (!delayedPlayerContact && view.BossState.DotTurns > 0 && view.BossState.Health < before.BossState.Health)
                effects.Vfx.AttackImpact(ArenaElement.Fire, CampaignEffectPosition, ArenaImpactStrength.Weak);
            if (warning && !view.Terminal) effects.Vfx.BossWarning(playerRoot.position);
            return wardenAttackCommitted;
        }

        private void CompletePlayerContact()
        {
            if (pendingWardenDefeat)
            {
                pendingWardenDefeat = false;
                ProjectWardenSurface(0, 0, wardenPhase, true);
                wardenDown = true;
                wardenDefeatAt = Time.unscaledTime;
                CancelPrivateAttack();
            }
            else if (awaitingPlayerContact)
            {
                awaitingPlayerContact = false;
                retaliateAt = Time.unscaledTime + RetaliationPause;
            }
        }

        internal void PresentPrivateBowImpact(bool phaseChanged)
        {
            if (this == null || !isActiveAndEnabled) return;
            if (currentWardenClip != wardenAttack) PlayWarden(phaseChanged ? wardenSkill : wardenHit);
            var effects = PrivateEffects();
            effects.Audio.Play(ArenaAudioCue.Impact);
            effects.Vfx.AttackImpact(ArenaElement.Fire, CampaignEffectPosition);
            CompletePlayerContact();
        }

        internal void PresentPrivateUltimateImpact(bool phaseChanged)
        {
            if (this == null || !isActiveAndEnabled) return;
            if (currentWardenClip != wardenAttack) PlayWarden(phaseChanged ? wardenSkill : wardenHit);
            var effects = PrivateEffects();
            effects.Audio.Play(ArenaAudioCue.Impact);
            effects.Audio.PlayElement(ArenaElement.Fire);
            effects.Vfx.AttackImpact(ArenaElement.Fire, CampaignEffectPosition, ArenaImpactStrength.Strong);
            CompletePlayerContact();
        }

        internal void PresentPrivateFireZoneCast()
        {
            if (this == null || !isActiveAndEnabled) return;
            var effects = PrivateEffects();
            effects.Audio.Play(ArenaAudioCue.FireZone);
            effects.Vfx.PlayElement(ArenaElement.Fire, CampaignEffectPosition);
            CompletePlayerContact();
        }
    }
}
