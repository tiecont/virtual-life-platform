using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.Icarus
{
    [DisallowMultipleComponent, DefaultExecutionOrder(400)]
    internal sealed class IcarusUltimateCinematic : MonoBehaviour
    {
        private const float ReturnStart = 1.57f;
        private const float End = 2.02f;

        private readonly struct Shot
        {
            internal readonly Vector3 position;
            internal readonly Quaternion rotation;
            internal readonly float orthographicSize, fov, near;

            internal Shot(Camera camera)
            {
                position = camera.transform.position;
                rotation = camera.transform.rotation;
                orthographicSize = camera.orthographicSize;
                fov = camera.fieldOfView;
                near = camera.nearClipPlane;
            }

            internal Shot(Vector3 focus, Vector3 offset, float scale)
            {
                position = focus + offset;
                rotation = Quaternion.LookRotation(-offset, Vector3.up);
                orthographicSize = scale;
                fov = 35;
                near = .035f;
            }

            internal void LerpTo(Shot destination, Camera camera, float t)
            {
                camera.transform.SetPositionAndRotation(Vector3.Lerp(position, destination.position, t),
                    Quaternion.Slerp(rotation, destination.rotation, t));
                camera.orthographicSize = Mathf.Lerp(orthographicSize, destination.orthographicSize, t);
                camera.fieldOfView = Mathf.Lerp(fov, destination.fov, t);
                camera.nearClipPlane = Mathf.Lerp(near, destination.near, t);
            }
        }

        private readonly Dictionary<VisualElement, StyleEnum<Visibility>> hidden = new();
        private Camera view;
        private VisualElement hud;
        private Button skip;
        private Shot original, reveal, draw, impact;
        private float started;
        private bool running;

        internal void Begin(Camera camera, Transform actor, float headHeight, Vector3 opponent,
            VisualElement battleHud, bool impactCommitted)
        {
            Finish();
            if (camera == null || actor == null || headHeight < .15f) return;
            view = camera;
            original = new Shot(camera);
            hud = battleHud;
            float h = headHeight;
            var attack = Vector3.ProjectOnPlane(opponent - actor.position, Vector3.up).normalized;
            if (attack.sqrMagnitude < .1f) attack = actor.forward;
            var side = Vector3.Cross(Vector3.up, attack);
            var actorFocus = actor.position + Vector3.up * (h * .66f);
            reveal = new Shot(actorFocus, h * (attack * 2.18f - side * 1.16f + Vector3.up * .26f), h * .78f);
            draw = new Shot(actorFocus + Vector3.up * (h * .09f),
                h * (attack * 1.72f - side * 1.54f + Vector3.up * .12f), h * .54f);
            var impactFocus = new Vector3(opponent.x, Mathf.Max(opponent.y, actor.position.y + h * .55f), opponent.z);
            impact = impactCommitted
                ? new Shot(impactFocus, h * (-attack * 1.98f - side * 1.18f + Vector3.up * .43f), h * .66f)
                : draw;
            started = Time.unscaledTime;
            running = true;
            if (hud != null)
            {
                skip = new Button(Finish) { name = "icarus-ultimate-skip", text = "Skip cinematic · Esc" };
                skip.style.position = Position.Absolute;
                skip.style.bottom = 18;
                skip.style.right = 24;
                skip.style.minHeight = 34;
                UpdateHud();
            }
        }

        private void UpdateHud()
        {
            if (hud == null) return;
            foreach (var item in hud.Children())
            {
                if (item == skip) continue;
                if (!hidden.ContainsKey(item)) hidden.Add(item, item.style.visibility);
                item.style.visibility = Visibility.Hidden;
            }
            if (skip.parent != hud) hud.Add(skip);
        }

        internal void Finish()
        {
            if (!running) return;
            running = false;
            if (view != null) original.LerpTo(original, view, 0);
            view = null;
            foreach (var (item, visibility) in hidden) item.style.visibility = visibility;
            hidden.Clear();
            if (skip != null)
            {
                skip.RemoveFromHierarchy();
                skip = null;
            }
            hud = null;
        }

        private void OnDisable() => Finish();

        private void LateUpdate()
        {
            if (!running) return;
            float elapsed = Time.unscaledTime - started;
            if (elapsed >= End || view == null || Input.GetKeyDown(KeyCode.Escape))
            {
                Finish();
                return;
            }
            UpdateHud();
            if (elapsed < .26f) Move(original, reveal, 0, .26f);
            else if (elapsed < IcarusFirstPlayableActor.UltimateReleaseSeconds)
                Move(reveal, draw, .26f, IcarusFirstPlayableActor.UltimateReleaseSeconds);
            else if (elapsed < ReturnStart)
                Move(draw, impact, IcarusFirstPlayableActor.UltimateReleaseSeconds,
                    IcarusFirstPlayableActor.UltimateImpactSeconds);
            else Move(impact, original, ReturnStart, End);

            void Move(Shot from, Shot to, float first, float last) =>
                from.LerpTo(to, view, Mathf.SmoothStep(0, 1, Mathf.InverseLerp(first, last, elapsed)));
        }
    }
}
