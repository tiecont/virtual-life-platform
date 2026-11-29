using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace Aetheria.Icarus
{
    [DisallowMultipleComponent]
    public sealed class IcarusPrivateArrow : MonoBehaviour
    {
        [SerializeField] private Material material;
        [SerializeField] private SkinnedMeshRenderer bowstring;
        [SerializeField] private Vector3 nockRest, nockDraw;
        [SerializeField] private float drawWeight;
        private GameObject ribbon;
        private Mesh mesh;
        private Vector3 target, lastNock;
        private float loadAt, releaseAt, flightSeconds, flightStarted, flightLength;
        private bool shotPending, flying, nockSampled;
        private Action impact;
        public bool Ready => material != null && bowstring != null;

        public void Bind(Material artwork, SkinnedMeshRenderer nativeBowstring, Vector3 rest,
            Vector3 draw, float fullDrawWeight)
        {
            material = artwork;
            bowstring = nativeBowstring;
            nockRest = rest;
            nockDraw = draw;
            drawWeight = fullDrawWeight;
        }

        internal void Load(Vector3 destination, float release, float travel, float length, Action onImpact)
        {
            Cancel();
            if (!Ready) return;
            target = destination;
            releaseAt = release;
            loadAt = release * .25f;
            flightSeconds = travel;
            flightLength = length;
            impact = onImpact;
            shotPending = true;
        }

        internal void Tick(float animationSeconds, bool forceRelease)
        {
            if (!shotPending) return;
            if (!flying)
            {
                if (animationSeconds < loadAt && !forceRelease) return;
                var strength = Mathf.Clamp01(bowstring.GetBlendShapeWeight(0) / drawWeight);
                var point = bowstring.transform.TransformPoint(nockRest + nockDraw * strength);
                if (animationSeconds < releaseAt && !forceRelease)
                {
                    lastNock = point;
                    nockSampled = true;
                    Draw(point, target - point, Mathf.Min(.58f, Vector3.Distance(point, target) * .75f));
                    return;
                }

                // The last loaded pose was sampled before the string snapped back.
                if (!nockSampled) lastNock = point;
                flying = true;
                flightStarted = Time.time;
            }
            var age = Mathf.Clamp01((Time.time - flightStarted) / flightSeconds);
            var direction = (target - lastNock).normalized;
            var length = Mathf.Lerp(.58f, flightLength, Mathf.SmoothStep(0, 1, age * 4f));
            var displayLength = Mathf.Min(length, Vector3.Distance(lastNock, target) * .75f);
            Draw(Vector3.Lerp(lastNock, target - direction * displayLength, age), direction, displayLength);
            if (age >= 1f) Complete();
        }

        internal bool TryGetFlightTip(out Vector3 tip)
        {
            tip = default;
            if (!flying || ribbon == null || !ribbon.activeSelf) return false;
            tip = ribbon.transform.TransformPoint(Vector3.right);
            return true;
        }

        internal void Complete()
        {
            var readyImpact = impact;
            Cancel();
            readyImpact?.Invoke();
        }

        internal void Cancel()
        {
            shotPending = flying = nockSampled = false;
            impact = null;
            if (ribbon != null) ribbon.SetActive(false);
        }

        private void Draw(Vector3 point, Vector3 direction, float length)
        {
            if (direction.sqrMagnitude < .0001f) return;
            if (ribbon == null) CreateRibbon();
            var axis = direction.normalized;
            var camera = Camera.main;
            var facing = camera != null ? camera.transform.position - point : Vector3.up;
            var up = Vector3.Cross(facing, axis).normalized;
            if (up.sqrMagnitude < .01f) up = Vector3.ProjectOnPlane(Vector3.up, axis).normalized;
            if (up.sqrMagnitude < .01f) up = Vector3.right;
            var frame = ribbon.transform;
            frame.SetPositionAndRotation(point, Quaternion.LookRotation(Vector3.Cross(axis, up), up));
            frame.localScale = new Vector3(length, length, 1f);
            ribbon.SetActive(true);
        }

        private void CreateRibbon()
        {
            ribbon = new GameObject("Icarus authored solar arrow");
            mesh = new Mesh {
                name = "Solar arrow billboard",
                vertices = new[] {
                    new Vector3(0, -.5f), new Vector3(0, .5f), new Vector3(1, .5f), new Vector3(1, -.5f)
                },
                uv = new[] { new Vector2(0, 0), new Vector2(0, 1), new Vector2(1, 1), new Vector2(1, 0) },
                triangles = new[] { 0, 1, 2, 0, 2, 3 }
            };
            ribbon.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = ribbon.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
        }

        private void OnDisable() => Cancel();

        private void OnDestroy()
        {
            if (ribbon != null) Destroy(ribbon);
            if (mesh != null) Destroy(mesh);
        }
    }
}
