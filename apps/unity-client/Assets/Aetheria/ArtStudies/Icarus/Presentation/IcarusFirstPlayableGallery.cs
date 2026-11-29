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
        private readonly GameObject body, wing, bow;
        private readonly Animator animator;

        internal IcarusFirstPlayableGallery(GameObject body, GameObject wing, GameObject bow, Animator animator)
        {
            this.body = body;
            this.wing = wing;
            this.bow = bow;
            this.animator = animator;
        }

        internal void Capture(string output)
        {
            if (!Path.IsPathFullyQualified(output) || Directory.Exists(output) || File.Exists(output))
                throw new IOException("Provide a fresh Icarus visual inspection directory.");
            if (!animator.isInitialized)
                throw new InvalidOperationException("Capture requires an evaluated Icarus animator.");
            Directory.CreateDirectory(output);
            const int size = 960;
            var camera = new GameObject("Private Icarus inspection camera").AddComponent<Camera>();
            camera.enabled = false;
            camera.orthographic = true;
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = new Color(.09f, .10f, .13f);
            camera.nearClipPlane = .015f;
            camera.farClipPlane = 30;
            var target = new RenderTexture(size, size, 24);
            var supersampled = new RenderTexture(size * 2, size * 2, 24) { filterMode = FilterMode.Bilinear };
            var pixels = new Texture2D(size, size, TextureFormat.RGB24, false);
            bool wingActive = wing.activeSelf, bowActive = bow.activeSelf;
            var snapshots = new List<(SkinnedMeshRenderer source, GameObject surface, Mesh mesh)>();
            var activeTarget = RenderTexture.active;
            try
            {
                wing.SetActive(true);
                bow.SetActive(true);
                // These camera renders share a player-loop frame. Bake the current
                // skin matrices once so the body and sockets use the same evaluated pose.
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
                for (int i = 0; i < faces.Length; i++)
                {
                    Still("A-assembly-" + names[i], whole, faces[i]);
                    Still("B-supersampled-" + names[i], whole, faces[i], true);
                }

                var height = bodyBounds.size.y;
                var head = bodyBounds.center + Vector3.up * height * .41f;
                Still("assembly-face-and-hair", new Bounds(head, Vector3.one * height * .31f), faces[0]);
                var waist = bodyBounds.center + Vector3.up * height * .04f;
                Still("assembly-skirt-and-thighs", new Bounds(waist, Vector3.one * height * .38f), faces[3]);
                Still("assembly-wings", BoundsOf(wing), faces[1]);
                Still("assembly-bow", BoundsOf(bow), faces[2]);
                var grip = bow.transform.Find("BowHandleContact");
                var gripBounds = new Bounds(grip != null ? grip.position : bow.transform.position,
                    Vector3.one * height * .16f);
                Still("assembly-grip", gripBounds, faces[3]);
                Still("assembly-grip-inside", gripBounds, -bow.transform.right + faces[0] * .25f);
                Still("assembly-grip-outside", gripBounds, bow.transform.right + faces[0] * .25f);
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
