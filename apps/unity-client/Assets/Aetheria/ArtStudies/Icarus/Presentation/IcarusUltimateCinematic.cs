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
        private const float EncounterFaceEnd = .70f;
        private const float EncounterBossEnd = 1.35f;
        private const float EncounterEnd = 1.76f;
        internal const float UltimateFaceEnd = .52f;
        private const float UltimateImpactEnd = 1.66f;
        private const float UltimateEnd = 2.02f;
        public const float StudyShotTime = 4.40f;
        public const float StudyGuardTime = 6.52f;
        public const float StudyPlaybackRate = .43f;
        public const float StudyEnd = 10.65f;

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

            internal void Apply(Camera camera)
            {
                camera.transform.SetPositionAndRotation(position, rotation);
                camera.orthographicSize = orthographicSize;
                camera.fieldOfView = fov;
                camera.nearClipPlane = near;
            }
        }

        private readonly Dictionary<VisualElement, StyleEnum<Visibility>> hidden = new();
        private Camera view;
        private VisualElement hud;
        private Button skip;
        private Shot original;
        private Transform subject, head, gripHand;
        private IcarusPrivateArrow arrow;
        private NativeEye leftEye, rightEye;
        private Func<bool> encounterEnded;
        private Vector3 opponent;
        private float started, height;
        private bool running, encounter, impactCommitted, observedFlight, study;
        private string studyBeat;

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

        internal void BeginStudy(Camera camera, Transform actor, float headHeight, Vector3 target) =>
            StartSequence(camera, actor, headHeight, target, null, false, false, null, true);

        private void StartSequence(Camera camera, Transform actor, float headHeight, Vector3 target,
            VisualElement battleHud, bool affectsTarget, bool isEncounter, Func<bool> shouldRestore, bool cinematicStudy = false)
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
            study = cinematicStudy;
            studyBeat = null;
            impactCommitted = affectsTarget;
            encounterEnded = shouldRestore;
            observedFlight = false;
            arrow = GetComponent<IcarusPrivateArrow>();
            var vrm = actor.GetComponentInChildren<Vrm10Instance>(true);
            head = Bone(vrm, HumanBodyBones.Head);
            gripHand = Bone(vrm, HumanBodyBones.RightHand);
            leftEye = new NativeEye(Bone(vrm, HumanBodyBones.LeftEye));
            rightEye = new NativeEye(Bone(vrm, HumanBodyBones.RightEye));
            started = Time.unscaledTime;
            running = true;
            Debug.Log($"[Icarus cinematic] {(study ? "Offline study" : encounter ? "Cinder encounter" : "Ultimate")} started; native eyes={leftEye.Present && rightEye.Present}");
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
                if (item == skip || item.name == "coop-turn" || item.name == "coop-footer" ||
                    item.name == "coop-network" || item.name == "coop-reward") continue;
                if (!hidden.ContainsKey(item)) hidden.Add(item, item.style.visibility);
                item.style.visibility = Visibility.Hidden;
            }
            if (skip.parent != hud) hud.Add(skip);
        }

        public void Finish()
        {
            if (!running) return;
            running = false;
            if (view != null) original.Apply(view);
            view = null;
            leftEye.Restore();
            rightEye.Restore();
            encounterEnded = null;
            Debug.Log($"[Icarus cinematic] {(study ? "Offline study" : encounter ? "Cinder encounter" : "Ultimate")} restored camera and HUD; tracked arrow={observedFlight}");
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
            float end = study ? StudyEnd : encounter ? EncounterEnd : UltimateEnd;
            if (elapsed >= end || view == null || subject == null ||
                encounterEnded?.Invoke() == true || (!study && Input.GetKeyDown(KeyCode.Escape)))
            {
                Finish();
                return;
            }
            UpdateHud();

            var cameraSide = original.rotation * Vector3.back;
            var screenRight = original.rotation * Vector3.right;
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
            var faceEnd = encounter ? EncounterFaceEnd : UltimateFaceEnd;
            if (study) faceEnd = 1.95f;
            float gazeWeight = Mathf.SmoothStep(0, 1, elapsed / .32f) *
                (1 - Mathf.SmoothStep(0, 1, (elapsed - faceEnd) / .22f));
            leftEye.Aim(faceForward, opponent, gazeWeight);
            rightEye.Aim(faceForward, opponent, gazeWeight);

            var boss = Frame(opponent, cameraSide * 2.8f, .96f);
            var duoCenter = (bodyFocus + opponent) * .5f;
            var horizontalGap = Mathf.Abs(Vector3.Dot(opponent - bodyFocus, screenRight)) / height;
            var duoSize = Mathf.Max(.98f, (horizontalGap * .5f + .90f) / Mathf.Max(view.aspect, .6f));
            var duo = Frame(duoCenter, cameraSide * Mathf.Max(3.2f, duoSize * 2.9f), duoSize);

            // Keep the upper face and both feather fans visible across the draw.
            var shootingSide = (faceForward * .84f + cameraSide * .49f).normalized;
            // Cut between subjects. The face push, projectile tracking and Warden
            // hold each keep their own subject centered throughout the shot.
            if (study)
            {
                var drawCenter = bodyFocus + Vector3.up * (height * .06f);
                if (elapsed < faceEnd) StudyCut("native gaze", Portrait(), elapsed);
                else if (elapsed < 3.40f) StudyCut("Warden breath", boss, elapsed);
                else if (elapsed < StudyShotTime) StudyCut("faceoff", duo, elapsed);
                else if (arrow != null && arrow.TryGetFlightTip(out var studyTip))
                {
                    observedFlight = true;
                    StudyCut("solar arrow flight", Frame(studyTip, cameraSide * 2.35f, .70f), elapsed);
                }
                else if (elapsed < StudyShotTime + 1.52f)
                    StudyCut("wing spread", Frame(drawCenter, shootingSide * 2.8f, .76f), elapsed);
                else if (elapsed < StudyGuardTime)
                {
                    var grip = gripHand != null ? gripHand.position : drawCenter;
                    var tension = Vector3.Lerp(eyeLine, grip, .62f);
                    StudyCut("bowstring tension", Frame(tension, (shootingSide + cameraSide).normalized * 2.2f, .42f), elapsed);
                }
                else if (!observedFlight && elapsed < StudyShotTime +
                    IcarusFirstPlayableActor.UltimateImpactSeconds / StudyPlaybackRate)
                    StudyCut("Warden braces", boss, elapsed);
                else if (elapsed < 9.10f) StudyCut("Warden guard and flame", boss, elapsed);
                else StudyCut("wide return", duo, elapsed);
            }
            else if (elapsed < faceEnd) Portrait().Apply(view);
            else if (encounter)
            {
                (elapsed < EncounterBossEnd ? boss : duo).Apply(view);
            }
            else if (arrow != null && arrow.TryGetFlightTip(out var tip))
            {
                observedFlight = true;
                Frame(tip + Vector3.up * (height * .10f), cameraSide * 2.6f, .80f).Apply(view);
            }
            else if (elapsed < IcarusFirstPlayableActor.UltimateReleaseSeconds ||
                (!observedFlight && elapsed < IcarusFirstPlayableActor.UltimateImpactSeconds))
            {
                Frame(bodyFocus + Vector3.up * (height * .05f), shootingSide * 2.6f, .77f).Apply(view);
            }
            else
            {
                (elapsed < UltimateImpactEnd && impactCommitted ? boss : duo).Apply(view);
            }

            Shot Portrait()
            {
                var push = Mathf.SmoothStep(0, 1, elapsed / faceEnd);
                var towardCamera = Vector3.ProjectOnPlane(cameraSide, Vector3.up).normalized;
                var offset = (faceForward * 1.62f + towardCamera * .28f).normalized;
                return Frame(eyeLine - Vector3.up * (height * .045f),
                    offset * Mathf.Lerp(1.72f, 1.62f, push), Mathf.Lerp(.20f, .17f, push));
            }

            Shot Frame(Vector3 center, Vector3 offset, float size) => new(center, offset * height, size * height);
        }

        private void StudyCut(string name, Shot shot, float elapsed)
        {
            shot.Apply(view);
            if (studyBeat == name) return;
            studyBeat = name;
            Debug.Log(FormattableString.Invariant($"[Icarus film] {elapsed:F2}s {name}"));
        }
    }
}
