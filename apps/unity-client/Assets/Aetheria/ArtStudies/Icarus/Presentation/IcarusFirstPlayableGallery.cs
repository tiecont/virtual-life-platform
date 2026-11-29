#if DEVELOPMENT_BUILD || UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Aetheria.Icarus
{
    internal sealed class IcarusFirstPlayableGallery
    {
        private const int InspectionLayer = 31;
        private readonly GameObject body, wing, bow;
        private readonly Animator animator;
        private readonly AnimationClip[] actions;
        private readonly IcarusRigidWingPose wingPose;

        private readonly IcarusFirstPlayableActor.AssetBinding[] assets;

        internal IcarusFirstPlayableGallery(IcarusFirstPlayableActor.AssetBinding[] assets, Animator animator,
            AnimationClip[] actions, IcarusRigidWingPose wingPose)
        {
            this.assets = assets;
            body = assets[0].root;
            wing = assets[1].root;
            bow = assets[2].root;
            this.animator = animator;
            this.actions = actions;
            this.wingPose = wingPose;
        }

        internal void Capture(string output)
        {
            if (!Path.IsPathFullyQualified(output) || Directory.Exists(output) || File.Exists(output))
                throw new IOException("Provide a fresh Icarus visual inspection directory.");
            if (!animator.isInitialized || !animator.GetCurrentAnimatorStateInfo(0).IsName("Idle") ||
                animator.IsInTransition(0))
                throw new InvalidOperationException("Capture requires Icarus to be in the idle state.");
            var idle = animator.GetCurrentAnimatorClipInfo(0).Single().clip;
            Directory.CreateDirectory(output);
            const int size = 960;
            var camera = new GameObject("Private Icarus inspection camera").AddComponent<Camera>();
            camera.enabled = false;
            camera.cullingMask = 1 << InspectionLayer;
            camera.orthographic = true;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(.09f, .10f, .13f);
            camera.nearClipPlane = .015f;
            camera.farClipPlane = 30;
            var target = new RenderTexture(size, size, 24);
            var supersampled = new RenderTexture(size * 2, size * 2, 24) { filterMode = FilterMode.Bilinear };
            var pixels = new Texture2D(size, size, TextureFormat.RGB24, false);
            bool wingActive = wing.activeSelf, bowActive = bow.activeSelf;
            var currentPose = body.GetComponentsInChildren<Transform>(true)
                .Select(joint => (joint, joint.localPosition, joint.localRotation)).ToArray();
            var layers = body.GetComponentsInChildren<Renderer>(true).Select(renderer => renderer.gameObject).Distinct()
                .Select(surface => (surface, surface.layer)).ToArray();
            var snapshots = new List<(SkinnedMeshRenderer source, GameObject surface, Mesh mesh)>();
            var activeTarget = RenderTexture.active;
            try
            {
                wing.SetActive(true);
                bow.SetActive(true);
                idle.SampleAnimation(animator.gameObject, 0);
                foreach (var (surface, _) in layers) surface.layer = InspectionLayer;
                // These synchronous renders share a player-loop frame. Bake the sampled
                // skin matrices once so the skin and the rigid attachments use the same pose.
                foreach (var skin in body.GetComponentsInChildren<SkinnedMeshRenderer>().Where(skin => skin.enabled))
                {
                    var mesh = new Mesh { name = skin.name + " inspection pose" };
                    var surface = new GameObject(mesh.name) { layer = skin.gameObject.layer };
                    snapshots.Add((skin, surface, mesh));
                    surface.transform.SetParent(skin.transform, false);
                    skin.BakeMesh(mesh, false);
                    if (mesh.vertexCount != skin.sharedMesh.vertexCount)
                        throw new InvalidDataException("Incomplete skinned inspection pose: " + skin.name);
                    surface.AddComponent<MeshFilter>().sharedMesh = mesh;
                    var renderer = surface.AddComponent<MeshRenderer>();
                    renderer.sharedMaterials = skin.sharedMaterials;
                    renderer.renderingLayerMask = skin.renderingLayerMask;
                    renderer.shadowCastingMode = skin.shadowCastingMode;
                    renderer.receiveShadows = skin.receiveShadows;
                    renderer.lightProbeUsage = skin.lightProbeUsage;
                    renderer.reflectionProbeUsage = skin.reflectionProbeUsage;
                    renderer.probeAnchor = skin.probeAnchor;
                    skin.enabled = false;
                }

                var faces = new[] { body.transform.forward, -body.transform.forward, body.transform.right,
                    (body.transform.forward + body.transform.right * .65f).normalized };
                string[] names = { "front", "rear", "right", "quarter" };
                var bodyBounds = BoundsOf(body, renderer => !renderer.transform.IsChildOf(wing.transform) &&
                    !renderer.transform.IsChildOf(bow.transform));
                var whole = bodyBounds;
                whole.Encapsulate(BoundsOf(wing));
                whole.Encapsulate(BoundsOf(bow));

                void Still(string label, Bounds frame, Vector3 direction, bool supersample = false)
                {
                    camera.transform.position = frame.center + direction.normalized * (frame.size.magnitude + 2);
                    camera.transform.LookAt(frame.center);
                    camera.orthographicSize = Mathf.Max(frame.size.x, frame.size.y, frame.size.z) * .62f;
                    RenderPipeline.SubmitRenderRequest(camera,
                        new UniversalRenderPipeline.SingleCameraRequest { destination = supersample ? supersampled : target });
                    if (supersample) Graphics.Blit(supersampled, target);
                    RenderTexture.active = target;
                    pixels.ReadPixels(new Rect(0, 0, size, size), 0, 0);
                    pixels.Apply();
                    var bytes = pixels.EncodeToPNG();
                    if (bytes == null || bytes.Length < 1500) throw new IOException("Empty private render " + label);
                    File.WriteAllBytes(Path.Combine(output, label + ".png"), bytes);
                }

                wing.SetActive(false);
                bow.SetActive(false);
                for (int i = 0; i < faces.Length; i++) Still("source-body-" + names[i], whole, faces[i]);
                wing.SetActive(true);
                bow.SetActive(true);
                // The two passes share one frozen pose, camera setup, light rig and render target.
                var changedSlots = new List<(Renderer renderer, Material[] slots)>();
                try
                {
                    foreach (var binding in assets.Where(asset => asset.root != body))
                    {
                        var native = binding.nativeMaterial;
                        if (!native) throw new InvalidDataException("Missing imported material for " + binding.id);
                        var changed = false;
                        foreach (var renderer in binding.root.GetComponentsInChildren<Renderer>().Where(r => r.enabled))
                        {
                            var slots = renderer.sharedMaterials;
                            if (!slots.Any(slot => slot.name == native.name)) continue;
                            changedSlots.Add((renderer, slots));
                            renderer.sharedMaterials = slots.Select(slot => slot.name == native.name ? native : slot).ToArray();
                            changed = true;
                        }
                        if (!changed) throw new InvalidDataException("Missing displayed surface for " + binding.id);
                    }
                    for (int i = 0; i < faces.Length; i++) Still("A-assembly-" + names[i], whole, faces[i]);
                }
                finally
                {
                    foreach (var (renderer, slots) in changedSlots) renderer.sharedMaterials = slots;
                }
                for (int i = 0; i < faces.Length; i++)
                {
                    Still("B-color-" + names[i], whole, faces[i]);
                    Still("B-supersampled-" + names[i], whole, faces[i], true);
                }

                var height = bodyBounds.size.y;
                var head = bodyBounds.center + Vector3.up * height * .41f;
                Still("assembly-face-and-hair", new Bounds(head, Vector3.one * height * .31f), faces[0]);
                var waist = bodyBounds.center + Vector3.up * height * .04f;
                Still("assembly-skirt-and-thighs", new Bounds(waist, Vector3.one * height * .38f), faces[3]);
                Still("assembly-wings", BoundsOf(wing), faces[1]);

                var wingSnapshot = snapshots.Single(snapshot => snapshot.source.transform.IsChildOf(wing.transform));
                void WingStill(string label, float fold)
                {
                    wingPose.Pose(fold);
                    wingSnapshot.source.BakeMesh(wingSnapshot.mesh, false);
                    Still("wing-" + label, whole, -faces[0] + faces[2] * .62f);
                }
                WingStill("01-spread", 0);
                WingStill("02-intermediate", .5f);
                WingStill("03-folded", 1);
                WingStill("04-return-to-spread", 0);

                Still("assembly-bow", BoundsOf(bow), faces[2]);
                var grip = bow.transform.Find("BowHandleContact");
                if (grip == null) throw new InvalidDataException("The native bow has no grip marker.");
                var gripBounds = new Bounds(grip.position,
                    Vector3.one * height * .16f);
                var side = Mathf.Sign(Vector3.Dot(bow.transform.parent.position - body.transform.position, body.transform.right));
                var outside = body.transform.right * side;
                var gripFront = outside + faces[0] * .70f - Vector3.up * .12f;
                var gripRear = outside - faces[0] * .85f - Vector3.up * .42f;
                Still("assembly-grip", gripBounds, gripFront);
                Still("assembly-grip-inside", gripBounds, gripRear);
                Still("assembly-grip-outside", gripBounds, outside);
                var rig = body.GetComponentsInChildren<UniVRM10.Vrm10Instance>(true).Single();
                void ThumbStill(string label)
                {
                    if (!rig.TryGetBoneTransform(HumanBodyBones.RightThumbDistal, out var thumb) ||
                        !rig.TryGetBoneTransform(HumanBodyBones.RightLittleProximal, out var little))
                        throw new InvalidDataException("The native grip review requires the thumb and little finger.");
                    var thumbSide = (thumb.position - little.position).normalized;
                    var center = (thumb.position + grip.position) * .5f;
                    Still(label, new Bounds(center, Vector3.one * height * .13f),
                        thumbSide - bow.transform.up * .45f);
                }
                ThumbStill("assembly-grip-thumb");

                // Fixed action camera and sampled source clips use the same pipeline as
                // the comparison stills. Only the private inspection camera sees these passes.
                var actionFrame = new Bounds(bodyBounds.center + Vector3.up * height * .18f, Vector3.one * height * .87f);
                wing.SetActive(false);
                var stringSkin = bow.GetComponentsInChildren<SkinnedMeshRenderer>(true)
                    .Single(skin => skin.sharedMesh.blendShapeCount == 1);
                void ActionStill(IcarusFirstPlayableActor.ActionCue cue, string beat, float time, bool summon = false)
                {
                    bow.SetActive(true);
                    actions[(int)cue].SampleAnimation(animator.gameObject, time);
                    foreach (var (source, _, mesh) in snapshots)
                    {
                        source.BakeMesh(mesh, false);
                        source.enabled = false;
                    }
                    bow.SetActive(!summon);
                    Still("action-" + beat, actionFrame, faces[3]);
                }
                var intro = IcarusFirstPlayableActor.ActionCue.Intro;
                ActionStill(intro, "01-before-summon", .10f, summon: true);
                ActionStill(intro, "02-bow-summoned", .44f);
                var normal = IcarusFirstPlayableActor.ActionCue.Normal;
                ActionStill(normal, "03-normal-anticipation", .22f);
                ActionStill(normal, "04-normal-hold", .48f);
                // At full draw the hand rises in front of the face. Keep the camera on
                // the hand side of the head so the hair cannot fill the close-up.
                if (!rig.TryGetBoneTransform(HumanBodyBones.Head, out var drawnHead))
                    throw new InvalidDataException("The full draw review requires the mapped head.");
                var drawFrame = new Bounds(grip.position, Vector3.one * height * .16f);
                var towardHand = (grip.position - drawnHead.position).normalized;
                Still("action-grip-at-full-draw", drawFrame, towardHand);
                Still("action-grip-at-full-draw-quarter", drawFrame,
                    Quaternion.AngleAxis(40, Vector3.up) * towardHand);
                Still("action-grip-at-full-draw-reverse-quarter", drawFrame,
                    Quaternion.AngleAxis(-40, Vector3.up) * towardHand);
                ActionStill(normal, "05-normal-release", .64f);
                ActionStill(normal, "06-normal-recovery", 1.18f);
                ActionStill(IcarusFirstPlayableActor.ActionCue.Victory, "07-victory", .63f);
                ActionStill(IcarusFirstPlayableActor.ActionCue.Defeat, "08-defeat", .64f);
                ActionStill(IcarusFirstPlayableActor.ActionCue.Guard, "09-guard-brace", .28f);
                ActionStill(IcarusFirstPlayableActor.ActionCue.Guard, "10-guard-recovery", .90f);
                ActionStill(IcarusFirstPlayableActor.ActionCue.Vulnerability, "11-vulnerability", .28f);
                idle.SampleAnimation(animator.gameObject, 0);
                stringSkin.SetBlendShapeWeight(0, 0);

            }
            finally
            {
                RenderTexture.active = activeTarget;
                foreach (var (source, surface, mesh) in snapshots)
                {
                    surface.SetActive(false);
                    source.enabled = true;
                    UnityEngine.Object.Destroy(surface);
                    UnityEngine.Object.Destroy(mesh);
                }
                foreach (var (surface, layer) in layers) surface.layer = layer;
                foreach (var (joint, position, rotation) in currentPose) joint.SetLocalPositionAndRotation(position, rotation);
                wing.SetActive(wingActive);
                bow.SetActive(bowActive);
                target.Release();
                supersampled.Release();
                UnityEngine.Object.Destroy(target);
                UnityEngine.Object.Destroy(supersampled);
                UnityEngine.Object.Destroy(pixels);
                UnityEngine.Object.Destroy(camera.gameObject);
            }
        }

        private static Bounds BoundsOf(GameObject root, Func<Renderer, bool> include = null)
        {
            var renderers = root.GetComponentsInChildren<Renderer>(true)
                .Where(renderer => renderer.enabled && (include == null || include(renderer))).ToArray();
            if (renderers.Length == 0) throw new InvalidDataException("No visual surfaces for " + root.name);
            var bounds = renderers[0].bounds;
            foreach (var renderer in renderers.Skip(1)) bounds.Encapsulate(renderer.bounds);
            return bounds;
        }
    }
}
#endif
