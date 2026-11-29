using System;
using System.Collections.Generic;
using UniVRM10;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.Icarus
{
    [DisallowMultipleComponent, DefaultExecutionOrder(400)]
    public sealed class IcarusUltimateCinematic : MonoBehaviour
    {
        private const float ReturnStart = 1.61f;
        private const float EncounterReturn = 1.25f;
        private const float EncounterEnd = 1.72f;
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
                fov = Mathf.Clamp(2 * Mathf.Atan2(scale, offset.magnitude) * Mathf.Rad2Deg, 10, 65);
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
        private Shot original, follow;
        private Transform subject, head;
        private IcarusPrivateArrow arrow;
        private NativeEye leftEye, rightEye;
        private Func<bool> encounterEnded;
        private Vector3 opponent;
        private float started, height, followedAt, landedAt;
        private bool running, encounter, impactCommitted, observedFlight;

        public static void BeginEncounter(IcarusFirstPlayableActor actor, Vector3 opponent,
            VisualElement battleHud, Func<bool> encounterEnded)
        {
            if (actor == null || !actor.isActiveAndEnabled) return;
            var vrm = actor.GetComponentInChildren<Vrm10Instance>(true);
            if (vrm == null || !vrm.TryGetBoneTransform(HumanBodyBones.Head, out var nativeHead)) return;
            var component = actor.GetComponent<IcarusUltimateCinematic>() ??
                actor.gameObject.AddComponent<IcarusUltimateCinematic>();
            component.StartSequence(Camera.main, vrm.transform, nativeHead.position.y - actor.PracticeRoot.y,
                opponent, battleHud, false, true, encounterEnded);
        }

        internal void Begin(Camera camera, Transform actor, float headHeight, Vector3 opponent,
            VisualElement battleHud, bool impactCommitted) =>
            StartSequence(camera, actor, headHeight, opponent, battleHud, impactCommitted, false, null);

        private void StartSequence(Camera camera, Transform actor, float headHeight, Vector3 target,
            VisualElement battleHud, bool affectsTarget, bool isEncounter, Func<bool> shouldRestore)
        {
            Finish();
            if (camera == null || actor == null || headHeight < .15f) return;
            view = camera;
            original = new Shot(camera);
            hud = battleHud;
            subject = actor;
            height = headHeight;
            opponent = target;
            encounter = isEncounter;
            impactCommitted = affectsTarget;
            encounterEnded = shouldRestore;
            observedFlight = false;
            landedAt = 0;
            arrow = GetComponent<IcarusPrivateArrow>();
            var vrm = actor.GetComponentInChildren<Vrm10Instance>(true);
            head = Bone(vrm, HumanBodyBones.Head);
            leftEye = new NativeEye(Bone(vrm, HumanBodyBones.LeftEye));
            rightEye = new NativeEye(Bone(vrm, HumanBodyBones.RightEye));
            started = Time.unscaledTime;
            running = true;
            Debug.Log($"[Icarus cinematic] {(encounter ? "Cinder encounter" : "Ultimate")} started; native eyes={leftEye.Present && rightEye.Present}");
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

        private static Transform Bone(Vrm10Instance model, HumanBodyBones bone) =>
            model != null && model.TryGetBoneTransform(bone, out var joint) ? joint : null;

        private sealed class NativeEye
        {
            private readonly Transform joint;
            private Quaternion baseline, applied;
            private bool ownsPose;
            internal bool Present => joint != null;
            internal Vector3 Position => joint.position;

            internal NativeEye(Transform joint) => this.joint = joint;

            internal void Aim(Vector3 forward, Vector3 target, float weight)
            {
                if (joint == null || joint.parent == null) return;
                var current = joint.localRotation;
                if (!ownsPose || Quaternion.Angle(current, applied) > .01f) baseline = current;
                var direction = target - joint.position;
                if (direction.sqrMagnitude < .01f) return;
                var worldTurn = Quaternion.RotateTowards(Quaternion.identity,
                    Quaternion.FromToRotation(forward, direction.normalized), 8 * weight);
                var parentRotation = joint.parent.rotation;
                applied = Quaternion.Inverse(parentRotation) * worldTurn * parentRotation * baseline;
                joint.localRotation = applied;
                ownsPose = true;
            }

            internal void Restore()
            {
                if (joint != null && ownsPose && Quaternion.Angle(joint.localRotation, applied) <= .01f)
                    joint.localRotation = baseline;
                ownsPose = false;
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
            leftEye.Restore();
            rightEye.Restore();
            encounterEnded = null;
            Debug.Log($"[Icarus cinematic] {(encounter ? "Cinder encounter" : "Ultimate")} restored camera and HUD; tracked arrow={observedFlight}");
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
            if (elapsed >= (encounter ? EncounterEnd : End) || view == null || subject == null ||
                encounterEnded?.Invoke() == true || Input.GetKeyDown(KeyCode.Escape))
            {
                Finish();
                return;
            }
            UpdateHud();

            var attack = Vector3.ProjectOnPlane(opponent - subject.position, Vector3.up).normalized;
            if (attack.sqrMagnitude < .1f) attack = subject.forward;
            var side = Vector3.Cross(Vector3.up, attack);
            var bodyFocus = subject.position + Vector3.up * (height * .67f);
            var eyeLine = head != null ? head.position + Vector3.up * (height * .075f) :
                subject.position + Vector3.up * height;
            var faceForward = subject.forward;
            if (leftEye.Present && rightEye.Present)
            {
                eyeLine = (leftEye.Position + rightEye.Position) * .5f;
                var eyesForward = Vector3.Cross(rightEye.Position - leftEye.Position, Vector3.up).normalized;
                if (eyesForward.sqrMagnitude > .5f)
                    faceForward = Vector3.Dot(eyesForward, faceForward) > 0 ? eyesForward : -eyesForward;
            }
            var opponentFocus = opponent + Vector3.up * (height * (encounter ? .78f : .47f));
            var face = Frame(eyeLine - Vector3.up * (height * .045f), faceForward * 1.62f - side * .42f, .175f);
            var draw = Frame(bodyFocus + Vector3.up * (height * .055f), attack * 1.30f - side * 1.71f + Vector3.up * .12f, .70f);
            var focus = Frame(opponentFocus, -attack * 1.92f - side * 1.21f + Vector3.up * .37f, .81f);
            float gazeWeight = Blend(.10f, .32f) * (1 - Blend(.69f, .99f));
            leftEye.Aim(faceForward, opponentFocus, gazeWeight);
            rightEye.Aim(faceForward, opponentFocus, gazeWeight);

            if (encounter)
            {
                // The Start animation and boss presentation run on their original clocks.
                var midpoint = Vector3.Lerp(bodyFocus, opponentFocus, .5f);
                var distance = Vector3.Distance(bodyFocus, opponentFocus);
                var faceoff = Frame(midpoint, -side * Mathf.Max(2f, distance / height) + Vector3.up * .32f,
                    Mathf.Max(.90f, distance / (height * Mathf.Max(1f, view.aspect) * 1.65f)));
                if (elapsed < .40f) Move(original, face, .08f, .40f);
                else if (elapsed < .86f) Move(face, focus, .46f, .86f);
                else if (elapsed < EncounterReturn) Move(focus, faceoff, .97f, EncounterReturn);
                else Move(faceoff, original, EncounterReturn, EncounterEnd);
                return;
            }

            var release = IcarusFirstPlayableActor.UltimateReleaseSeconds;
            var impact = IcarusFirstPlayableActor.UltimateImpactSeconds;
            if (arrow != null && arrow.TryGetFlightTip(out var tip))
            {
                if (!observedFlight)
                {
                    observedFlight = true;
                    followedAt = elapsed;
                }
                follow = Frame(Vector3.Lerp(tip, opponentFocus, .30f) + Vector3.up * (height * .16f),
                    -attack * .88f - side * 2.08f + Vector3.up * .32f, .74f);
                Move(draw, follow, followedAt, followedAt + .12f);
            }
            else if (elapsed < .38f) Move(original, face, .035f, .38f);
            else if (elapsed < release) Move(face, draw, .46f, .91f);
            else if (elapsed < ReturnStart)
            {
                if (observedFlight && landedAt == 0)
                {
                    landedAt = elapsed;
                    follow = new Shot(view);
                }
                if (observedFlight) Move(follow, impactCommitted ? focus : draw, landedAt, landedAt + .16f);
                else Move(draw, impactCommitted ? focus : draw, release, impact);
            }
            else Move(impactCommitted ? focus : draw, original, ReturnStart, End);

            Shot Frame(Vector3 center, Vector3 offset, float size) => new(center, offset * height, size * height);
            float Blend(float first, float last) => Mathf.SmoothStep(0, 1, Mathf.InverseLerp(first, last, elapsed));
            void Move(Shot from, Shot to, float first, float last) => from.LerpTo(to, view, Blend(first, last));
        }
    }
}
