using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Aetheria.Icarus;
using UniVRM10;
using UnityEditor;
using UnityEngine;
using Cue = Aetheria.Icarus.IcarusFirstPlayableActor.ActionCue;

namespace Aetheria.Editor
{
    internal static class IcarusFirstPlayablePerformance
    {
        const int SamplesPerSecond = 30;

        [Serializable]
        internal sealed class ClipEvidence
        {
            public string cue;
            public float duration, minimumNockDistanceMeters = -1, maximumDrawWeight, maximumJointDegrees;
            public float recoveryJointDegrees, recoveryDrawWeight;
            public float leftForearmDegrees, rightForearmDegrees;
        }

        // The marks are authored timing for anticipation, hold, release and recovery.
        // The rig solver only preserves hand contact and the measured limb lengths.
        readonly struct Mark
        {
            public readonly float Time, Raise, Draw, Loose, Torso;
            public Mark(float time, float raise, float draw, float loose = 0, float torso = 0)
            { Time = time; Raise = raise; Draw = draw; Loose = loose; Torso = torso; }
        }

        internal static Dictionary<Cue, AnimationClip> Bake(Animator animator, Vrm10Instance vrm,
            AnimationClip idle, AnimationClip walk, GameObject bow, IReadOnlyDictionary<Transform, Quaternion> unarmedHand,
            out ClipEvidence[] evidence)
        {
            var model = animator.transform;
            var joints = Enumerable.Range(0, (int)HumanBodyBones.LastBone).Select(index => (HumanBodyBones)index)
                .Where(kind => vrm.TryGetBoneTransform(kind, out var joint) && joint)
                .ToDictionary(kind => kind, kind => { vrm.TryGetBoneTransform(kind, out var joint); return joint; });
            Transform Joint(HumanBodyBones kind) => joints.TryGetValue(kind, out var joint) ? joint
                : throw new InvalidDataException("Icarus action requires mapped " + kind);
            var hips = Joint(HumanBodyBones.Hips);
            var chest = Joint(HumanBodyBones.Chest);
            var head = Joint(HumanBodyBones.Head);
            var rightShoulder = Joint(HumanBodyBones.RightUpperArm);
            var rightElbow = Joint(HumanBodyBones.RightLowerArm);
            var rightHand = Joint(HumanBodyBones.RightHand);
            var leftShoulder = Joint(HumanBodyBones.LeftUpperArm);
            var leftElbow = Joint(HumanBodyBones.LeftLowerArm);
            var leftHand = Joint(HumanBodyBones.LeftHand);
            var index = Joint(HumanBodyBones.LeftIndexProximal);
            var middle = Joint(HumanBodyBones.LeftMiddleProximal);
            var little = Joint(HumanBodyBones.LeftLittleProximal);
            var fingers = new[] {
                HumanBodyBones.LeftIndexIntermediate, HumanBodyBones.LeftIndexDistal,
                HumanBodyBones.LeftMiddleIntermediate, HumanBodyBones.LeftMiddleDistal,
                HumanBodyBones.LeftRingIntermediate, HumanBodyBones.LeftRingDistal,
                HumanBodyBones.LeftLittleIntermediate, HumanBodyBones.LeftLittleDistal
            }.Select(Joint).ToArray();

            var stringRenderer = bow.GetComponentsInChildren<SkinnedMeshRenderer>(true)
                .Single(renderer => renderer.name == "BowString" && renderer.sharedMesh.blendShapeCount == 1);
            var stringMesh = stringRenderer.sharedMesh;
            var stringDeltas = new Vector3[stringMesh.vertexCount];
            stringMesh.GetBlendShapeFrameVertices(0, 0, stringDeltas, null, null);
            var strongest = stringDeltas.Max(delta => delta.magnitude);
            var central = Enumerable.Range(0, stringDeltas.Length)
                .Where(vertex => stringDeltas[vertex].magnitude >= strongest * .97f).ToArray();
            if (strongest <= .0001f || central.Length == 0)
                throw new InvalidDataException("No native nock motion was found on the bowstring.");
            var source = stringMesh.vertices;
            var nock = central.Aggregate(Vector3.zero, (sum, vertex) => sum + source[vertex]) / central.Length;
            var draw = central.Aggregate(Vector3.zero, (sum, vertex) => sum + stringDeltas[vertex]) / central.Length;
            var drawFrame = stringMesh.GetBlendShapeFrameWeight(0, 0);
            var stringPath = AnimationUtility.CalculateTransformPath(stringRenderer.transform, model);
            var stringProperty = "blendShape." + stringMesh.GetBlendShapeName(0);
            foreach (var clip in new[] { idle, walk })
                clip.SetCurve(stringPath, typeof(SkinnedMeshRenderer), stringProperty, AnimationCurve.Constant(0, clip.length, 0));

            idle.SampleAnimation(animator.gameObject, 0);
            var restRotation = joints.Values.ToDictionary(joint => joint, joint => joint.localRotation);
            var restHips = hips.localPosition;
            var rightOutside = Vector3.Dot(rightShoulder.position - chest.position, model.right) < 0 ? -model.right : model.right;
            var leftOutside = -rightOutside;
            var nockBasis = Quaternion.LookRotation(-stringRenderer.transform.TransformDirection(draw),
                bow.transform.up);
            var wristToAim = Quaternion.Inverse(rightHand.rotation) * nockBasis;
            var restRightHandOffset = rightHand.position - rightShoulder.position;
            var restLeftHandOffset = leftHand.position - leftShoulder.position;
            var rightReach = LimbLength(rightShoulder, rightElbow, rightHand);
            var leftReach = LimbLength(leftShoulder, leftElbow, leftHand);
            var leftForearmRest = leftHand.position - leftElbow.position;
            var rightForearmRest = rightHand.position - rightElbow.position;
            var keyed = new Dictionary<Cue, Mark[]> {
                [Cue.Intro] = new[] { new Mark(0, 0, 0), new Mark(.24f, .12f, 0, torso: -.06f),
                    new Mark(.62f, .44f, 0, torso: .21f), new Mark(1.02f, .34f, 0, torso: .13f), new Mark(1.35f, 0, 0) },
                [Cue.Normal] = Shot(1.18f, .38f, IcarusFirstPlayableActor.NormalReleaseSeconds, .65f, .09f),
                [Cue.Rage] = Shot(1.39f, .48f, IcarusFirstPlayableActor.RageReleaseSeconds, .85f, .19f),
                [Cue.Signature] = Shot(1.58f, .54f, IcarusFirstPlayableActor.SignatureReleaseSeconds, .94f, .31f),
                [Cue.Ultimate] = Shot(1.78f, .63f, IcarusFirstPlayableActor.UltimateReleaseSeconds, 1f, .44f),
                [Cue.Damage] = new[] { new Mark(0, 0, 0), new Mark(.12f, 0, 0, torso: -.46f),
                    new Mark(.29f, 0, 0, torso: -.28f), new Mark(.59f, 0, 0) },
                [Cue.Victory] = new[] { new Mark(0, 0, 0), new Mark(.28f, .19f, 0, torso: .12f),
                    new Mark(.63f, .45f, 0, torso: .31f), new Mark(1.10f, .36f, 0, torso: .22f), new Mark(1.56f, 0, 0) },
                [Cue.Defeat] = new[] { new Mark(0, 0, 0), new Mark(.30f, 0, 0, torso: -.31f),
                    new Mark(.75f, 0, 0, torso: -.28f), new Mark(1.18f, 0, 0, torso: -.14f), new Mark(1.60f, 0, 0) },
                [Cue.Guard] = new[] { new Mark(0, 0, 0), new Mark(.19f, 1, 0, torso: .44f),
                    new Mark(.43f, .92f, 0, torso: .36f), new Mark(.67f, .45f, 0, torso: .17f), new Mark(.90f, 0, 0) },
                [Cue.Vulnerability] = new[] { new Mark(0, 0, 0), new Mark(.20f, .85f, 0, torso: -.68f),
                    new Mark(.42f, .69f, 0, torso: -.52f), new Mark(.80f, 0, 0) }
            };
            var evidenceList = new List<ClipEvidence>();
            var output = new Dictionary<Cue, AnimationClip>();
            foreach (var (cue, marks) in keyed)
            {
                var length = marks.Last().Time;
                var clip = new AnimationClip { name = "Icarus " + cue, frameRate = SamplesPerSecond };
                var rotations = restRotation.Keys.ToDictionary(joint => joint, _ => new List<(float time, Quaternion value)>());
                var bowstring = new AnimationCurve();
                var facts = new ClipEvidence { cue = cue.ToString(), duration = length };
                bool isShot = cue is Cue.Normal or Cue.Rage or Cue.Signature or Cue.Ultimate;
                int frames = Mathf.CeilToInt(length * SamplesPerSecond);
                for (int frame = 0; frame <= frames; frame++)
                {
                    float t = length * frame / frames;
                    foreach (var (joint, rotation) in restRotation) joint.localRotation = rotation;
                    hips.localPosition = restHips;
                    var mark = Interpolate(marks, t);
                    // Anticipation and recoil use the authored shot marks; the release
                    // timestamps and hand-contact solver remain unchanged.
                    if (isShot)
                    {
                        hips.rotation = Quaternion.AngleAxis((mark.Draw * 2.2f - mark.Loose * 3f) * strengthFor(cue), model.up) * hips.rotation;
                        if (joints.TryGetValue(HumanBodyBones.Spine, out var spine))
                            spine.rotation = Quaternion.AngleAxis((mark.Draw * -2f + mark.Loose * 3f), model.right) * spine.rotation;
                        if (joints.TryGetValue(HumanBodyBones.Neck, out var neck))
                            neck.rotation = Quaternion.AngleAxis((mark.Draw * -1.5f + mark.Loose * 1.2f), model.right) * neck.rotation;
                    }
                    chest.rotation = Quaternion.AngleAxis(mark.Torso * 24, model.up) *
                        Quaternion.AngleAxis(mark.Torso * -18, model.right) * chest.rotation;
                    head.rotation = Quaternion.AngleAxis(
                        (cue == Cue.Defeat ? Mathf.Abs(mark.Torso) * 72 : mark.Torso * 16), model.right) * head.rotation;
                    if (cue is Cue.Guard or Cue.Vulnerability)
                    {
                        if (mark.Raise > 0)
                        {
                            bool brace = cue == Cue.Guard;
                            var leftGoal = leftShoulder.position + leftReach * (brace
                                ? model.forward * .50f - leftOutside * .14f + model.up * .23f
                                : model.forward * .20f + leftOutside * .37f - model.up * .30f);
                            RotateLimb(leftShoulder, leftElbow, leftHand,
                                Vector3.Lerp(leftShoulder.position + restLeftHandOffset, leftGoal, mark.Raise),
                                leftOutside - model.up * .59f);
                            // The hand carries the existing grip throughout the brace.
                            // Vulnerability keeps the bow down and moves only the off arm.
                            if (brace)
                            {
                                var rightGoal = rightShoulder.position + rightReach *
                                    (model.forward * .39f + rightOutside * .32f - model.up * .37f);
                                RotateLimb(rightShoulder, rightElbow, rightHand,
                                    Vector3.Lerp(rightShoulder.position + restRightHandOffset, rightGoal, mark.Raise),
                                    rightOutside - model.up * .70f);
                            }
                            facts.leftForearmDegrees = Mathf.Max(facts.leftForearmDegrees,
                                Vector3.Angle(leftHand.position - leftElbow.position, leftForearmRest));
                            facts.rightForearmDegrees = Mathf.Max(facts.rightForearmDegrees,
                                Vector3.Angle(rightHand.position - rightElbow.position, rightForearmRest));
                        }
                    }
                    else if (mark.Raise > 0)
                    {
                        var rightGoal = rightShoulder.position + rightReach *
                            (model.forward * .79f + rightOutside * .25f + model.up * .05f);
                        RotateLimb(rightShoulder, rightElbow, rightHand,
                            Vector3.Lerp(rightShoulder.position + restRightHandOffset, rightGoal, mark.Raise),
                            rightOutside - model.up * .76f);
                        var previousWrist = rightHand.rotation;
                        var aim = Quaternion.LookRotation(model.forward + model.up * .045f, model.up);
                        rightHand.rotation = Quaternion.Slerp(previousWrist, aim * Quaternion.Inverse(wristToAim), mark.Raise);
                    }

                    if (isShot && mark.Raise > 0)
                    {
                        var stringPoint = stringRenderer.transform.TransformPoint(nock + draw * mark.Draw);
                        var followThrough = -model.forward * (leftReach * .24f * mark.Loose);
                        var reachWeight = Mathf.Clamp01(mark.Raise * 1.62f);
                        var leftContact = Vector3.Lerp(leftShoulder.position + restLeftHandOffset,
                            stringPoint + followThrough, reachWeight);
                        for (int iteration = 0; iteration < 2; iteration++)
                        {
                            var previousGrip = (index.position + middle.position) * .5f;
                            var wristToGrip = previousGrip - leftHand.position;
                            RotateLimb(leftShoulder, leftElbow, leftHand, leftContact - wristToGrip,
                                leftOutside - model.forward * .45f - model.up * .18f);
                            var desiredAcross = Vector3.ProjectOnPlane(model.up, leftHand.position - leftElbow.position);
                            var presentAcross = Vector3.ProjectOnPlane(index.position - little.position, leftHand.position - leftElbow.position);
                            if (presentAcross.sqrMagnitude > .000001f && desiredAcross.sqrMagnitude > .000001f)
                            {
                                var axis = (leftHand.position - leftElbow.position).normalized;
                                var angle = Vector3.SignedAngle(presentAcross, desiredAcross, axis);
                                leftHand.rotation = Quaternion.AngleAxis(Mathf.Clamp(angle, -45, 45) * reachWeight, axis) * leftHand.rotation;
                            }
                        }
                        var curlAxis = Vector3.Cross(middle.position - leftHand.position, index.position - little.position).normalized;
                        foreach (var finger in fingers)
                            finger.rotation = Quaternion.AngleAxis((18 + 20 * mark.Draw) *
                                reachWeight * (1 - mark.Loose), curlAxis) * finger.rotation;
                        if (mark.Draw > .02f && mark.Loose < .02f)
                        {
                            var distance = Vector3.Distance((index.position + middle.position) * .5f, stringPoint);
                            facts.minimumNockDistanceMeters = facts.minimumNockDistanceMeters < 0
                                ? distance : Mathf.Min(facts.minimumNockDistanceMeters, distance);
                        }
                    }

                    if (cue == Cue.Intro && t < IcarusFirstPlayableActor.SummonSeconds + .14f)
                    {
                        float equipped = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(
                            IcarusFirstPlayableActor.SummonSeconds, IcarusFirstPlayableActor.SummonSeconds + .14f, t));
                        foreach (var (joint, relaxed) in unarmedHand)
                            joint.localRotation = Quaternion.Slerp(relaxed, joint.localRotation, equipped);
                    }
                    foreach (var (joint, keys) in rotations)
                    {
                        keys.Add((t, joint.localRotation));
                        var degrees = Quaternion.Angle(joint.localRotation, restRotation[joint]);
                        facts.maximumJointDegrees = Mathf.Max(facts.maximumJointDegrees, degrees);
                        if (frame == frames) facts.recoveryJointDegrees = Mathf.Max(facts.recoveryJointDegrees, degrees);
                    }
                    bowstring.AddKey(t, mark.Draw * drawFrame);
                    facts.maximumDrawWeight = Mathf.Max(facts.maximumDrawWeight, mark.Draw * drawFrame);
                    if (frame == frames) facts.recoveryDrawWeight = mark.Draw * drawFrame;
                }

                foreach (var (joint, keys) in rotations)
                {
                    string path = AnimationUtility.CalculateTransformPath(joint, model);
                    for (int axis = 0; axis < 4; axis++)
                        clip.SetCurve(path, typeof(Transform), "m_LocalRotation." + "xyzw"[axis],
                            new AnimationCurve(keys.Select(key => new Keyframe(key.time, key.value[axis])).ToArray()));
                }
                for (int axis = 0; axis < 3; axis++)
                    clip.SetCurve(AnimationUtility.CalculateTransformPath(hips, model), typeof(Transform),
                        "m_LocalPosition." + "xyz"[axis], AnimationCurve.Constant(0, length, restHips[axis]));
                clip.SetCurve(stringPath, typeof(SkinnedMeshRenderer), stringProperty, bowstring);
                clip.EnsureQuaternionContinuity();
                if (facts.maximumJointDegrees < 3f || facts.recoveryJointDegrees > .05f ||
                    isShot && (facts.maximumDrawWeight <= 0 || facts.minimumNockDistanceMeters < 0))
                    throw new InvalidDataException("Incomplete authored Icarus action " + cue);
                if (cue == Cue.Guard && (facts.leftForearmDegrees < 10 || facts.rightForearmDegrees < 10 ||
                    facts.maximumDrawWeight != 0 || facts.recoveryDrawWeight != 0))
                    throw new InvalidDataException("Guard must brace both forearms and leave the native bowstring at rest.");
                if (isShot)
                {
                    clip.SampleAnimation(animator.gameObject, marks[3].Time - .025f);
                    if (stringRenderer.GetBlendShapeWeight(0) <= 0)
                        throw new InvalidDataException("Unity did not bind the native bowstring curve for " + cue);
                    clip.SampleAnimation(animator.gameObject, clip.length);
                    if (Mathf.Abs(stringRenderer.GetBlendShapeWeight(0)) > .01f)
                        throw new InvalidDataException("Unity did not restore the native bowstring after " + cue);
                }
                output.Add(cue, clip);
                evidenceList.Add(facts);
            }
            idle.SampleAnimation(animator.gameObject, 0);
            evidence = evidenceList.ToArray();
            return output;
        }

        static float strengthFor(Cue cue) => cue switch { Cue.Normal => .7f, Cue.Rage => .85f, Cue.Signature => .95f, _ => 1f };

        static Mark[] Shot(float length, float drawTime, float release, float strength, float turn) =>
            new[] { new Mark(0, 0, 0), new Mark(drawTime * .53f, .88f, 0, torso: turn * .68f),
                new Mark(drawTime, 1, strength, torso: turn), new Mark(release, 1, strength, torso: turn),
                new Mark(release + .055f, .98f, 0, 1, turn * .56f),
                new Mark(release + .21f, .67f, 0, .51f, turn * .24f), new Mark(length, 0, 0) };

        static Mark Interpolate(Mark[] marks, float time)
        {
            int index = Array.FindIndex(marks, 1, mark => mark.Time >= time);
            if (index < 0) return marks.Last();
            var first = marks[index - 1];
            var second = marks[index];
            float weight = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(first.Time, second.Time, time));
            return new Mark(time, Mathf.Lerp(first.Raise, second.Raise, weight),
                Mathf.Lerp(first.Draw, second.Draw, weight), Mathf.Lerp(first.Loose, second.Loose, weight),
                Mathf.Lerp(first.Torso, second.Torso, weight));
        }

        static float LimbLength(Transform upper, Transform lower, Transform tip) =>
            Vector3.Distance(upper.position, lower.position) + Vector3.Distance(lower.position, tip.position);

        static void RotateLimb(Transform upper, Transform lower, Transform tip, Vector3 target, Vector3 pole)
        {
            var root = upper.position;
            float firstLength = Vector3.Distance(root, lower.position);
            float secondLength = Vector3.Distance(lower.position, tip.position);
            var aim = target - root;
            if (aim.sqrMagnitude < .000001f) return;
            var forward = aim.normalized;
            var bend = Vector3.ProjectOnPlane(pole, forward).normalized;
            if (bend.sqrMagnitude < .001f) bend = Vector3.ProjectOnPlane(lower.position - root, forward).normalized;
            float distance = Mathf.Clamp(aim.magnitude, Mathf.Abs(firstLength - secondLength) + .0001f,
                firstLength + secondLength - .0001f);
            float along = (distance * distance + firstLength * firstLength - secondLength * secondLength) / (2 * distance);
            float height = Mathf.Sqrt(Mathf.Max(0, firstLength * firstLength - along * along));
            var elbow = root + forward * along + bend * height;
            upper.rotation = Quaternion.FromToRotation(lower.position - root, elbow - root) * upper.rotation;
            lower.rotation = Quaternion.FromToRotation(tip.position - lower.position,
                root + forward * distance - lower.position) * lower.rotation;
        }
    }
}
