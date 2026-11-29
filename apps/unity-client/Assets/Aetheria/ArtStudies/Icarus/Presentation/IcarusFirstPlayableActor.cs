using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using UniVRM10;
using Unity.Profiling;
using UnityEngine;
using UnityEngine.Profiling;
using UnityEngine.Rendering;
using UnityEngine.UIElements;

namespace Aetheria.Icarus
{
    // References to the three imported assets are baked by the private build.
    // Local training controls locomotion and audio. Only a committed match cue reveals wings in combat.
    [DisallowMultipleComponent]
    public sealed class IcarusFirstPlayableActor : MonoBehaviour
    {
        public enum ActionCue { Intro, Normal, Rage, Signature, Ultimate, Damage, Victory, Defeat, Guard, Vulnerability }
        public const string BowEquippedParameter = "BowEquipped";
        public const float SummonSeconds = .24f;
        public const float NormalReleaseSeconds = .57f;
        public const float RageReleaseSeconds = .75f;
        public const float SignatureReleaseSeconds = .91f;
        public const float UltimateReleaseSeconds = 1.06f;
        internal const float UltimateImpactSeconds = UltimateReleaseSeconds + .30f;

        [Serializable]
        public sealed class AssetBinding
        {
            public string id, sha256, nativeSha256;
            public GameObject root;
            public Material nativeMaterial;
        }

        [Serializable]
        sealed class SelectedAsset
        {
            public string id, sha256, nativeSha256;
            public bool initiallyVisible;
            public int renderers, triangles, bones, vertices, submeshes, meshesWithNormals, meshesWithUv, blendShapes;
            public string[] materials, textures;
            public BaseColorMap[] baseColorMaps;
            public long textureMemoryBytes;
        }

        [Serializable]
        sealed class BaseColorMap
        {
            public string name;
            public int width, height;
        }

        [Serializable]
        sealed class Observation
        {
            public int schemaVersion = 1;
            public string revision, mode = "packaged-player", executableSha256, dataPackageSha256, scene, unity, gpu, cpu, os, graphicsApi;
            public int width, height, graphicsMemoryMB, systemMemoryMB, samples, committedWingActivations;
            public long unityAllocatedBytes, processWorkingSetBytes, unityReportedGraphicsBytes;
            public float loadToFirstRenderedSceneFrameSeconds, frameTimeMsP50, frameTimeMsP95, frameTimeMsP99;
            public SelectedAsset[] selectedAssets;
        }

        [SerializeField] private Animator animator;
        [SerializeField] private Vrm10Instance vrm;
        [SerializeField] private AudioSource voice;
        [SerializeField] private AssetBinding[] assets;
        [SerializeField] private string revision;
        [SerializeField] private Transform forwardFrame;
        [SerializeField] private AnimationClip[] actionClips;
        [SerializeField] private AnimationClip relaxedIdle, equippedIdle;
        [SerializeField] private Mesh originalBowMesh;
        [SerializeField] private IcarusPrivateArrow privateArrow;
        [SerializeField] private bool privatePlazaCompanion;
        private readonly Queue<(ActionCue cue, Vector3? target, Action impact, bool? reducedWingMotion)> pendingActions = new();
        private float actionEndsAt, summonAt, actionMomentAt;
        private int arrowState, signatureState;
        private bool dismissAfterAction;
        private float arrowClipLength;
        private Action presentActionMoment;
        private IcarusUltimateCinematic ultimateCinematic;
        private Vector3 offset;
        private Quaternion restRotation;
        [SerializeField] private IcarusRigidWingPose wingPose;
        private float revealUntil, revealStartedAt, wingPlaybackRate = 1f;
        private bool staticWingCue;
        private bool vulnerabilityActive;
        private int reveals;
        private static readonly int Walking = Animator.StringToHash("Walking");

        public void Bind(Animator bodyAnimator, Vrm10Instance modelVrm, AudioSource source, AssetBinding[] sourceAssets, string sourceRevision,
            Transform modelFrame, AnimationClip[] presentationClips, IcarusRigidWingPose wingArticulation,
            AnimationClip relaxed, AnimationClip equipped, Mesh sourceBowMesh)
        {
            animator = bodyAnimator;
            vrm = modelVrm;
            voice = source;
            assets = sourceAssets;
            revision = sourceRevision;
            forwardFrame = modelFrame;
            actionClips = presentationClips;
            wingPose = wingArticulation;
            relaxedIdle = relaxed;
            equippedIdle = equipped;
            originalBowMesh = sourceBowMesh;
        }

        public bool HasPrivateArrow => privateArrow != null && privateArrow.Ready;
        public bool HasPrivateUltimatePhoenix => HasPrivateArrow && privateArrow.HasPhoenix;

        public bool IsPerformingAction => actionEndsAt != 0 || pendingActions.Count > 0;

        public void BindPrivateArrow(IcarusPrivateArrow arrow) => privateArrow = arrow;

        public void MarkPrivatePlazaCompanion() => privatePlazaCompanion = true;

        public Bounds PlazaBodyBounds()
        {
            var bounds = new Bounds(transform.position, Vector3.zero);
            var found = false;
            foreach (var surface in assets[0].root.GetComponentsInChildren<SkinnedMeshRenderer>(true))
            {
                if (surface.transform.IsChildOf(Wings.transform) || surface.transform.IsChildOf(Bow.transform)) continue;
                if (!found) bounds = surface.bounds;
                else bounds.Encapsulate(surface.bounds);
                found = true;
            }
            return bounds;
        }

        public void PresentPlazaLocomotion(Vector3 delta, float seconds)
        {
            if (!privatePlazaCompanion) return;
            var horizontal = Vector3.ProjectOnPlane(delta, Vector3.up);
            var moving = horizontal.sqrMagnitude > .000004f;
            animator.SetBool(Walking, moving);
            if (moving)
                forwardFrame.rotation = Quaternion.RotateTowards(forwardFrame.rotation,
                    Quaternion.LookRotation(horizontal), 480f * seconds);
        }

        public void CancelPrivateArrow()
        {
            privateArrow?.Cancel();
            arrowState = 0;
            actionMomentAt = 0;
            presentActionMoment = null;
            signatureState = 0;
            pendingActions.Clear();
        }

        public void SetBowEquipped(bool equipped)
        {
            summonAt = 0;
            if (assets == null || assets.Length < 3 || Bow == null) return;
            Bow.SetActive(equipped);
            if (animator != null && animator.isActiveAndEnabled && animator.runtimeAnimatorController != null)
                animator.SetFloat(BowEquippedParameter, equipped ? 1f : 0f);
        }

        private GameObject Wings => assets[1].root;
        private GameObject Bow => assets[2].root;

#if DEVELOPMENT_BUILD || UNITY_EDITOR
        private IcarusFirstPlayableGallery gallery;
        private string galleryOutput;

        private void Awake()
        {
            if (Application.isEditor || privatePlazaCompanion) return;
            var args = Environment.GetCommandLineArgs();
            var index = Array.IndexOf(args, "-aetheria-icarus-gallery");
            if (index < 0 || index + 1 >= args.Length) return;
            galleryOutput = args[index + 1];
            gallery = new IcarusFirstPlayableGallery(assets, animator, actionClips, wingPose, relaxedIdle, equippedIdle, SetBowEquipped, originalBowMesh);
        }
#endif

        private void Start()
        {
            restRotation = forwardFrame.localRotation;
            if (privatePlazaCompanion) return;
            var args = Environment.GetCommandLineArgs();
            var index = Array.IndexOf(args, "-aetheria-icarus-runtime-report");
            if (!Application.isEditor && index >= 0 && index + 1 < args.Length)
            {
                StartCoroutine(Observe(args[index + 1], args.Contains("-aetheria-icarus-exit-after-report")));
                return;
            }
#if DEVELOPMENT_BUILD || UNITY_EDITOR
            if (gallery != null) StartCoroutine(CaptureGallery());
#endif
        }

        public void PracticeMotion(Camera camera)
        {
            if (camera == null || actionEndsAt != 0) return;
            var horizontal = Input.GetAxisRaw("Horizontal");
            var vertical = Input.GetAxisRaw("Vertical");
            var right = Vector3.ProjectOnPlane(camera.transform.right, Vector3.up).normalized;
            var forward = Vector3.Cross(right, Vector3.up);
            var direction = Vector3.ClampMagnitude(horizontal * right + vertical * forward, 1);
            var next = Vector3.ClampMagnitude(offset + direction * (Time.deltaTime * .75f), 1.25f);
            var delta = next - offset;
            bool moving = delta.sqrMagnitude > .00000001f;
            animator.SetBool(Walking, moving);
            if (moving)
            {
                forwardFrame.rotation = Quaternion.RotateTowards(forwardFrame.rotation, Quaternion.LookRotation(direction),
                    360 * Time.deltaTime);
                forwardFrame.position += delta;
            }
            offset = next;
        }

        // Frame the current practice pose using the native model's scale. Track its
        // root at a fixed height so the camera does not cancel the motion of its hips.
        public Vector3 PracticeRoot => forwardFrame.position;

        public float PracticeHeadHeight()
        {
            vrm.TryGetBoneTransform(HumanBodyBones.Head, out var head);
            return head.position.y - PracticeRoot.y;
        }

        public void SetCommittedWingCue(bool reducedMotion) => ShowWingCue(reducedMotion, 1f);

        private void ShowWingCue(bool reducedMotion, float playbackRate)
        {
            staticWingCue = reducedMotion;
            revealStartedAt = Time.unscaledTime;
            wingPlaybackRate = playbackRate;
            revealUntil = revealStartedAt + IcarusRigidWingPose.CueDurationSeconds / playbackRate;
            wingPose.Pose(reducedMotion ? 0 : 1);
            Wings.SetActive(true);
            reveals++;
        }

        public void FinishCommittedWingCue()
        {
            revealUntil = 0;
            if (assets?.Length > 1 && Wings != null) Wings.SetActive(false);
            wingPose?.Pose(0);
        }

        public void ReturnToIdle(bool resetPracticePosition)
        {
            pendingActions.Clear();
            privateArrow?.Cancel();
            arrowState = 0;
            actionEndsAt = 0;
            actionMomentAt = 0;
            presentActionMoment = null;
            signatureState = 0;
            ultimateCinematic?.Finish();
            dismissAfterAction = false;
            SetBowEquipped(false);
            if (animator != null && animator.isActiveAndEnabled)
            {
                animator.SetBool(Walking, false);
                animator.speed = 1f;
                animator.CrossFadeInFixedTime("Base Layer.Idle", .13f);
            }
            FinishCommittedWingCue();
            if (!resetPracticePosition) return;
            forwardFrame.position -= offset;
            forwardFrame.localRotation = restRotation;
            offset = Vector3.zero;
        }

        public void PresentVulnerability(bool active, bool showArrival)
        {
            if (active == vulnerabilityActive) return;
            vulnerabilityActive = active;
            if (active)
            {
                if (showArrival) PlayAction(ActionCue.Vulnerability);
                return;
            }
            // A status may expire while its reaction is queued behind a cast.
            // Let a visible reaction recover naturally and discard only stale queued entries.
            var relevant = pendingActions.Where(action => action.cue != ActionCue.Vulnerability).ToArray();
            pendingActions.Clear();
            foreach (var action in relevant) pendingActions.Enqueue(action);
        }

        public void PlayAction(ActionCue cue, Vector3? target = null, Action presentImpact = null)
            => QueueAction(cue, target, presentImpact, null);

        public void PlayCommittedFireZone(Vector3 target, bool reducedMotion, Action presentCast)
            => QueueAction(ActionCue.Signature, target, presentCast, reducedMotion);

        private void QueueAction(ActionCue cue, Vector3? target, Action presentImpact, bool? reducedWingMotion)
        {
            if (!isActiveAndEnabled || actionClips == null || actionClips.Length <= (int)cue)
            {
                presentImpact?.Invoke();
                return;
            }
            if (actionEndsAt == 0)
            {
                StartAction(cue, target, presentImpact, reducedWingMotion: reducedWingMotion);
                return;
            }
            if (cue is ActionCue.Victory or ActionCue.Defeat)
            {
                var committedShot = pendingActions.LastOrDefault(action => action.impact != null);
                pendingActions.Clear();
                if (committedShot.impact != null) pendingActions.Enqueue(committedShot);
                pendingActions.Enqueue((cue, target, presentImpact, reducedWingMotion));
            }
            else if (pendingActions.Count < 4 && (cue != ActionCue.Damage ||
                !pendingActions.Any(action => action.cue == ActionCue.Damage)))
                pendingActions.Enqueue((cue, target, presentImpact, reducedWingMotion));
            else presentImpact?.Invoke();
        }

        public void FaceCinderEntry(Vector3 opponent, Camera arenaCamera)
        {
            if (arenaCamera == null) return;
            var toOpponent = Vector3.ProjectOnPlane(opponent - PracticeRoot, Vector3.up);
            var cameraSide = Vector3.ProjectOnPlane(-arenaCamera.transform.forward, Vector3.up);
            if (toOpponent.sqrMagnitude < .01f || cameraSide.sqrMagnitude < .01f) return;
            // Three-quarter staging keeps the eyes readable across the board.
            forwardFrame.localRotation = restRotation;
            var bearing = Vector3.Slerp(cameraSide.normalized, toOpponent.normalized, .33f);
            forwardFrame.rotation = Quaternion.FromToRotation(cameraSide.normalized, bearing) * forwardFrame.rotation;
        }

        public void PlayCommittedUltimate(Vector3 target, VisualElement battleHud, bool reducedMotion, Action presentImpact)
        {
            if (!isActiveAndEnabled || actionClips == null || actionClips.Length <= (int)ActionCue.Ultimate) return;
            pendingActions.Clear();
            SetBowEquipped(true);
            SetCommittedWingCue(reducedMotion);
            privateArrow?.Complete();
            PresentPendingActionMoment();
            StartAction(ActionCue.Ultimate, target, HasPrivateArrow ? presentImpact : null, releasePhoenix: true);
            if (!HasPrivateArrow && presentImpact != null)
            {
                presentActionMoment = presentImpact;
                actionMomentAt = Time.time + UltimateImpactSeconds;
            }
            if (reducedMotion) return;
            // Summon the native bow into the extended hand as the portrait cuts to the draw.
            // A previous normal shot may have left the same bow equipped.
            if (Bow != null)
            {
                Bow.SetActive(false);
                summonAt = Time.time + IcarusUltimateCinematic.UltimateFaceEnd + .06f;
            }
            ultimateCinematic ??= GetComponent<IcarusUltimateCinematic>() ?? gameObject.AddComponent<IcarusUltimateCinematic>();
            ultimateCinematic.Begin(Camera.main, forwardFrame, PracticeHeadHeight(), target, battleHud, presentImpact != null);
        }

        public void BeginCinematicStudy(Camera camera, Vector3 opponent)
        {
            ultimateCinematic ??= GetComponent<IcarusUltimateCinematic>() ?? gameObject.AddComponent<IcarusUltimateCinematic>();
            ultimateCinematic.BeginStudy(camera, forwardFrame, PracticeHeadHeight(), opponent);
        }

        public void PlayCinematicStudyShot(Vector3 target, float playbackRate, Action presentImpact)
        {
            pendingActions.Clear();
            ShowWingCue(false, playbackRate);
            StartAction(ActionCue.Ultimate, target, presentImpact, playbackRate);
        }

        private void StartAction(ActionCue cue, Vector3? target, Action presentImpact, float playbackRate = 1f,
            bool? reducedWingMotion = null, bool releasePhoenix = false)
        {
            if (reducedWingMotion.HasValue) SetCommittedWingCue(reducedWingMotion.Value);
            animator.SetBool(Walking, false);
            animator.speed = playbackRate;
            if (target.HasValue)
            {
                var direction = Vector3.ProjectOnPlane(target.Value - forwardFrame.position, Vector3.up);
                if (direction.sqrMagnitude > .01f)
                    forwardFrame.rotation = Quaternion.LookRotation(direction);
            }
            SetBowEquipped(cue != ActionCue.Intro);
            if (cue == ActionCue.Intro) summonAt = Time.time + SummonSeconds;
            dismissAfterAction = cue is ActionCue.Defeat or ActionCue.Victory;
            var state = "Base Layer." + cue;
            animator.CrossFadeInFixedTime(state, .12f);
            privateArrow?.Cancel();
            var release = cue switch {
                ActionCue.Normal => NormalReleaseSeconds,
                ActionCue.Rage => RageReleaseSeconds,
                ActionCue.Ultimate => UltimateReleaseSeconds,
                _ => 0
            };
            if (HasPrivateArrow && target.HasValue && release > 0)
            {
                arrowState = Animator.StringToHash(state);
                arrowClipLength = actionClips[(int)cue].length;
                var travel = cue == ActionCue.Ultimate ? UltimateImpactSeconds - UltimateReleaseSeconds : .23f;
                var length = cue switch {
                    ActionCue.Ultimate => 1.35f,
                    ActionCue.Rage => .86f,
                    _ => .68f
                };
                privateArrow.Load(target.Value, release, travel / playbackRate, length, presentImpact, releasePhoenix);
            }
            else
            {
                arrowState = 0;
                if (cue == ActionCue.Signature && presentImpact != null)
                {
                    presentActionMoment = presentImpact;
                    signatureState = Animator.StringToHash(state);
                    actionMomentAt = Time.time + (SignatureReleaseSeconds + .13f) / playbackRate;
                }
                else presentImpact?.Invoke();
            }
            actionEndsAt = Time.time + actionClips[(int)cue].length / playbackRate + .08f;
            var voiceCue = cue switch {
                ActionCue.Intro => "entry", ActionCue.Normal => "attack", ActionCue.Rage => "skill",
                ActionCue.Signature => "kit_signature", ActionCue.Ultimate => "ultimate",
                ActionCue.Damage => "damage", ActionCue.Victory => "victory", ActionCue.Defeat => "defeat",
                ActionCue.Guard => "guard", _ => null
            };
            if (voiceCue != null) PlayVoice(voiceCue);
        }

        public void PlayVoice(string cue)
        {
            var clip = Resources.Load<AudioClip>("WaveD4/Audio/Vocals/icarus_" + cue);
            if (clip != null) voice.PlayOneShot(clip);
        }

        private void PresentPendingActionMoment()
        {
            var impact = presentActionMoment;
            presentActionMoment = null;
            signatureState = 0;
            actionMomentAt = 0;
            impact?.Invoke();
        }

        private void OnDisable()
        {
            pendingActions.Clear();
            vulnerabilityActive = false;
            privateArrow?.Cancel();
            arrowState = 0;
            actionEndsAt = 0;
            actionMomentAt = 0;
            presentActionMoment = null;
            signatureState = 0;
            dismissAfterAction = false;
            SetBowEquipped(false);
            FinishCommittedWingCue();
        }

        private void LateUpdate()
        {
            if (summonAt > 0 && Time.time >= summonAt) SetBowEquipped(true);
            if (revealUntil > 0)
            {
                if (Time.unscaledTime >= revealUntil) FinishCommittedWingCue();
                else if (!staticWingCue) wingPose.SampleCue((Time.unscaledTime - revealStartedAt) * wingPlaybackRate);
            }
            if (arrowState != 0 || actionMomentAt > 0)
            {
                var state = animator.IsInTransition(0) ? animator.GetNextAnimatorStateInfo(0) :
                    animator.GetCurrentAnimatorStateInfo(0);
                if (arrowState != 0 && privateArrow != null)
                    privateArrow.Tick(state.fullPathHash == arrowState ? state.normalizedTime * arrowClipLength : 0,
                        actionEndsAt > 0 && Time.time >= actionEndsAt);
                var signatureReleased = signatureState != 0 && state.fullPathHash == signatureState &&
                    state.normalizedTime * actionClips[(int)ActionCue.Signature].length >= SignatureReleaseSeconds;
                if (actionMomentAt > 0 && (signatureReleased || Time.time >= actionMomentAt))
                    PresentPendingActionMoment();
            }
            if (actionEndsAt > 0 && Time.time >= actionEndsAt)
            {
                privateArrow?.Complete();
                arrowState = 0;
                actionEndsAt = 0;
                animator.speed = 1f;
                if (dismissAfterAction) SetBowEquipped(false);
                dismissAfterAction = false;
                if (pendingActions.Count > 0)
                {
                    var next = pendingActions.Dequeue();
                    StartAction(next.cue, next.target, next.impact, reducedWingMotion: next.reducedWingMotion);
                }
            }
            // Run only the provider's spring chains after the locomotion Animator.
            // UniVRM's full Process would separately apply its look-at/expression stage.
            vrm.Runtime.SpringBone.Process(Time.deltaTime);
        }

        private SelectedAsset ObserveAsset(AssetBinding binding)
        {
            var root = binding.root;
            var attachments = assets.Where(asset => asset != binding && asset.root.transform.IsChildOf(root.transform))
                .Select(asset => asset.root.transform).ToArray();
            bool Owned(Component component) => !attachments.Any(attachment => component.transform.IsChildOf(attachment));
            var renderers = root.GetComponentsInChildren<Renderer>(true).Where(Owned).ToArray();
            var skins = renderers.OfType<SkinnedMeshRenderer>().ToArray();
            var meshes = root.GetComponentsInChildren<MeshFilter>(true).Where(Owned).Select(filter => filter.sharedMesh)
                .Concat(skins.Select(skin => skin.sharedMesh)).Where(mesh => mesh != null).ToArray();
            var materials = renderers.SelectMany(renderer => renderer.sharedMaterials).Where(material => material != null)
                .Distinct().ToArray();
            var baseColors = materials.Select(material => material.mainTexture).Where(texture => texture != null)
                .Distinct().ToArray();
            var maps = materials.SelectMany(material => material.GetTexturePropertyNames()
                .Select(material.GetTexture)).Where(texture => texture != null).Distinct().ToArray();
            if (renderers.Length == 0 || meshes.Length == 0 || materials.Length == 0 || maps.Length == 0)
                throw new InvalidOperationException("Packaged Icarus asset has no complete render binding: " + binding.id);
            return new SelectedAsset {
                id = binding.id, sha256 = binding.sha256, nativeSha256 = binding.nativeSha256,
                initiallyVisible = renderers.Any(renderer => renderer.enabled && renderer.gameObject.activeInHierarchy),
                renderers = renderers.Length, triangles = meshes.Sum(mesh => Enumerable.Range(0, mesh.subMeshCount)
                    .Where(index => mesh.GetTopology(index) == MeshTopology.Triangles)
                    .Sum(index => (int)mesh.GetIndexCount(index) / 3)),
                bones = skins.SelectMany(skin => skin.bones).Where(bone => bone != null).Distinct().Count(),
                vertices = meshes.Sum(mesh => mesh.vertexCount),
                submeshes = meshes.Sum(mesh => mesh.subMeshCount),
                meshesWithNormals = meshes.Count(mesh => mesh.HasVertexAttribute(VertexAttribute.Normal)),
                meshesWithUv = meshes.Count(mesh => mesh.HasVertexAttribute(VertexAttribute.TexCoord0)),
                blendShapes = meshes.Sum(mesh => mesh.blendShapeCount),
                materials = materials.Select(material => material.name).ToArray(),
                textures = maps.Select(DescribeTexture).ToArray(),
                baseColorMaps = baseColors.Select(texture => new BaseColorMap {
                    name = texture.name, width = texture.width, height = texture.height
                }).ToArray(),
                textureMemoryBytes = maps.Sum(map => Profiler.GetRuntimeMemorySizeLong(map))
            };
        }

        private static string DescribeTexture(Texture texture) => $"{texture.name} {texture.width}x{texture.height}";

#if DEVELOPMENT_BUILD || UNITY_EDITOR
        [Serializable]
        private sealed class BowLifecycle
        {
            public bool beforeIntro, atIntroStart, afterSummon, afterDefeat;
            public float dismissedFingerErrorDegrees;
        }

        private System.Collections.IEnumerator CaptureGallery()
        {
            yield return new WaitForEndOfFrame();
            gallery.Capture(galleryOutput);
            var fingers = Enumerable.Range((int)HumanBodyBones.RightThumbProximal, 15)
                .Select(i => vrm.TryGetBoneTransform((HumanBodyBones)i, out var joint) ? joint :
                    throw new InvalidDataException("Missing Icarus right finger " + i)).ToArray();
            var original = fingers.Select(joint => joint.localRotation).ToArray();
            var facts = new BowLifecycle { beforeIntro = Bow.activeSelf };
            PlayAction(ActionCue.Intro);
            facts.atIntroStart = Bow.activeSelf;
            yield return new WaitForSeconds(SummonSeconds + .15f);
            // The summon and dismissal both take effect in LateUpdate. Read the rendered frame.
            yield return new WaitForEndOfFrame();
            facts.afterSummon = Bow.activeSelf;
            PlayAction(ActionCue.Defeat);
            yield return new WaitForSeconds(actionClips[(int)ActionCue.Intro].length +
                actionClips[(int)ActionCue.Defeat].length + .65f);
            yield return new WaitForEndOfFrame();
            facts.afterDefeat = Bow.activeSelf;
            facts.dismissedFingerErrorDegrees = fingers.Select((joint, i) =>
                Quaternion.Angle(joint.localRotation, original[i])).Max();
            File.WriteAllText(Path.Combine(galleryOutput, "bow-lifecycle.json"), JsonUtility.ToJson(facts, true));
            if (facts.beforeIntro || facts.atIntroStart || !facts.afterSummon || facts.afterDefeat ||
                facts.dismissedFingerErrorDegrees > .1f)
                throw new InvalidDataException("The live action sequence left the bow or holding hand in the wrong state.");
        }
#endif

        private System.Collections.IEnumerator Observe(string path, bool quit)
        {
            if (!Path.IsPathRooted(path) || File.Exists(path))
                throw new IOException("Provide a new absolute Icarus runtime report path.");
            yield return new WaitForEndOfFrame();
            var startSeconds = Time.realtimeSinceStartup;
            var selected = assets.Select(ObserveAsset).ToArray();
            var frameTimes = new List<float>(240);
            using var graphicsMemory = ProfilerRecorder.StartNew(ProfilerCategory.Memory, "Gfx Used Memory", 1);
            long prior = Stopwatch.GetTimestamp();
            for (var i = 0; i < 270; i++)
            {
                yield return null;
                long now = Stopwatch.GetTimestamp();
                if (i >= 30) frameTimes.Add((now - prior) * (1000f / Stopwatch.Frequency));
                prior = now;
            }
            frameTimes.Sort();
            float At(double quantile) => frameTimes[(int)Math.Ceiling(frameTimes.Count * quantile) - 1];
            using var process = Process.GetCurrentProcess();
            var report = new Observation {
                revision = revision,
                executableSha256 = FileHash(process.MainModule.FileName),
                dataPackageSha256 = DataPackageHash(Application.dataPath),
                selectedAssets = selected, scene = gameObject.scene.name, unity = Application.unityVersion,
                cpu = SystemInfo.processorType, gpu = SystemInfo.graphicsDeviceName,
                os = SystemInfo.operatingSystem, graphicsApi = SystemInfo.graphicsDeviceType.ToString(),
                width = Screen.width, height = Screen.height,
                graphicsMemoryMB = SystemInfo.graphicsMemorySize, systemMemoryMB = SystemInfo.systemMemorySize,
                unityAllocatedBytes = Profiler.GetTotalAllocatedMemoryLong(), processWorkingSetBytes = process.WorkingSet64,
                unityReportedGraphicsBytes = graphicsMemory.Valid && graphicsMemory.Count > 0 ? graphicsMemory.LastValue : -1,
                frameTimeMsP50 = At(.50), frameTimeMsP95 = At(.95), frameTimeMsP99 = At(.99),
                loadToFirstRenderedSceneFrameSeconds = startSeconds, samples = frameTimes.Count,
                committedWingActivations = reveals
            };
            using (var output = new StreamWriter(new FileStream(path, FileMode.CreateNew)))
                output.Write(JsonUtility.ToJson(report, true));
#if DEVELOPMENT_BUILD || UNITY_EDITOR
            if (gallery != null) yield return CaptureGallery();
#endif
            if (quit) Application.Quit(0);
        }

        public static string DataPackageHash(string directory)
        {
            using var sha = SHA256.Create();
            var manifest = new StringBuilder();
            var files = Directory.GetFiles(directory, "*", SearchOption.AllDirectories)
                .Select(path => (path, relative: Path.GetRelativePath(directory, path).Replace('\\', '/')))
                .OrderBy(file => file.relative, StringComparer.Ordinal);
            foreach (var (path, relative) in files)
                manifest.Append(relative).Append('\t').Append(FileHash(path)).Append('\n');
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(manifest.ToString())))
                .Replace("-", "").ToLowerInvariant();
        }

        private static string FileHash(string path)
        {
            using var sha = SHA256.Create();
            using var file = File.OpenRead(path);
            return BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
        }
    }
}
