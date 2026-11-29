using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using UnityEngine;
using UnityEngine.Profiling;

namespace Aetheria.Icarus
{
    // References to the three imported assets are baked by the private build.
    // Local training controls locomotion and audio. Only a committed match cue reveals wings in combat.
    [DisallowMultipleComponent]
    public sealed class IcarusFirstPlayableActor : MonoBehaviour
    {
        [Serializable]
        public sealed class AssetBinding
        {
            public string id, sha256, nativeSha256;
            public GameObject root;
        }

        [Serializable]
        sealed class SelectedAsset
        {
            public string id, sha256, nativeSha256;
            public bool initiallyVisible;
            public int renderers, triangles, bones;
            public string[] materials, textures;
            public long textureMemoryBytes;
        }

        [Serializable]
        sealed class Observation
        {
            public int schemaVersion = 1;
            public string revision, mode = "packaged-player", executableSha256, scene, unity, gpu, cpu, os, graphicsApi;
            public int width, height, graphicsMemoryMB, systemMemoryMB, samples, committedWingActivations;
            public long unityAllocatedBytes, processWorkingSetBytes;
            public float loadToFirstRenderedSceneFrameSeconds, frameTimeMsP50, frameTimeMsP95, frameTimeMsP99;
            public SelectedAsset[] selectedAssets;
        }

        [SerializeField] private Animator animator;
        [SerializeField] private AudioSource voice;
        [SerializeField] private AssetBinding[] assets;
        [SerializeField] private string revision;
        [SerializeField] private Transform forwardFrame;
        private Vector3 offset;
        private Quaternion restRotation;
        private float revealUntil;
        private int reveals;
        private bool walking;
        private static readonly int Walking = Animator.StringToHash("Walking");

        public void Bind(Animator bodyAnimator, AudioSource source, AssetBinding[] sourceAssets, string sourceRevision,
            Transform modelFrame)
        {
            animator = bodyAnimator;
            voice = source;
            assets = sourceAssets;
            revision = sourceRevision;
            forwardFrame = modelFrame;
        }

        private GameObject Wings => assets[1].root;

        private void Start()
        {
            restRotation = forwardFrame.localRotation;
            var args = Environment.GetCommandLineArgs();
            var index = Array.IndexOf(args, "-aetheria-icarus-runtime-report");
            if (!Application.isEditor && index >= 0 && index + 1 < args.Length)
                StartCoroutine(Observe(args[index + 1], args.Contains("-aetheria-icarus-exit-after-report")));
        }

        public void PracticeMotion(Camera camera)
        {
            if (camera == null) return;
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
            walking = moving;
        }

        public void SetCommittedWingCue()
        {
            Wings.SetActive(true);
            revealUntil = Time.unscaledTime + 1.5f;
            reveals++;
        }

        public void FinishCommittedWingCue()
        {
            revealUntil = 0;
            if (assets?.Length > 1 && Wings != null) Wings.SetActive(false);
        }

        public void ReturnToIdle(bool resetPracticePosition)
        {
            if (walking) animator.SetBool(Walking, false);
            walking = false;
            FinishCommittedWingCue();
            if (!resetPracticePosition) return;
            forwardFrame.position -= offset;
            forwardFrame.localRotation = restRotation;
            offset = Vector3.zero;
        }

        public void PlayVoice(string cue)
        {
            var clip = Resources.Load<AudioClip>("WaveD4/Audio/Vocals/icarus_" + cue);
            if (clip != null) voice.PlayOneShot(clip);
        }

        private void OnDisable() => FinishCommittedWingCue();

        private void LateUpdate()
        {
            if (revealUntil > 0 && Time.unscaledTime >= revealUntil) FinishCommittedWingCue();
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
                materials = materials.Select(material => material.name).ToArray(),
                textures = maps.Select(texture => $"{texture.name} {texture.width}x{texture.height}").ToArray(),
                textureMemoryBytes = maps.Sum(map => Profiler.GetRuntimeMemorySizeLong(map))
            };
        }

        private System.Collections.IEnumerator Observe(string path, bool quit)
        {
            if (!Path.IsPathRooted(path) || File.Exists(path))
                throw new IOException("Provide a new absolute Icarus runtime report path.");
            yield return new WaitForEndOfFrame();
            var startSeconds = Time.realtimeSinceStartup;
            var selected = assets.Select(ObserveAsset).ToArray();
            var frameTimes = new List<float>(240);
            for (var i = 0; i < 270; i++)
            {
                yield return null;
                if (i >= 30) frameTimes.Add(Time.unscaledDeltaTime * 1000);
            }
            frameTimes.Sort();
            float At(double quantile) => frameTimes[(int)Math.Ceiling(frameTimes.Count * quantile) - 1];
            using var process = Process.GetCurrentProcess();
            using var sha = SHA256.Create();
            using var executable = File.OpenRead(process.MainModule.FileName);
            var report = new Observation {
                revision = revision,
                executableSha256 = BitConverter.ToString(sha.ComputeHash(executable)).Replace("-", "").ToLowerInvariant(),
                selectedAssets = selected, scene = gameObject.scene.name, unity = Application.unityVersion,
                cpu = SystemInfo.processorType, gpu = SystemInfo.graphicsDeviceName,
                os = SystemInfo.operatingSystem, graphicsApi = SystemInfo.graphicsDeviceType.ToString(),
                width = Screen.width, height = Screen.height,
                graphicsMemoryMB = SystemInfo.graphicsMemorySize, systemMemoryMB = SystemInfo.systemMemorySize,
                unityAllocatedBytes = Profiler.GetTotalAllocatedMemoryLong(), processWorkingSetBytes = process.WorkingSet64,
                frameTimeMsP50 = At(.50), frameTimeMsP95 = At(.95), frameTimeMsP99 = At(.99),
                loadToFirstRenderedSceneFrameSeconds = startSeconds, samples = frameTimes.Count,
                committedWingActivations = reveals
            };
            using (var output = new StreamWriter(new FileStream(path, FileMode.CreateNew)))
                output.Write(JsonUtility.ToJson(report, true));
            if (quit) Application.Quit(0);
        }
    }
}
