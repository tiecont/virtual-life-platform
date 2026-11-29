using System;
using System.IO;
using System.Linq;
using UnityEngine;

namespace Aetheria.Icarus
{
    // The native GLB binds a single surface to 104 sibling joints. The two
    // wing groups each receive one rigid transform around their native hinge.
    // Shared triangles inside a group retain their geometry, even when the
    // three vertices refer to different feather joints.
    [Serializable]
    public sealed class IcarusRigidWingPose
    {
        public const float FoldAngleDegrees = 50;
        public const float CueDurationSeconds = 1.58f;
        private const float FullySpreadSeconds = .53f;
        private const float DismissalSeconds = 1.18f;

        [Serializable]
        private struct Joint
        {
            public Transform bone;
            public int side;
            public Vector3 position;
            public Quaternion rotation;
        }

        [Serializable]
        public sealed class Evidence
        {
            public int wingJoints, leftJoints, rightJoints, fixedJoints, nativeSharedTriangles, crossSideTriangles;
            public string hingeA, hingeB, fixedMount;
            public float foldedDegrees, maximumIntermediateEdgeDelta, maximumFoldedEdgeDelta, recoveredVertexDelta;
            public float spreadWidth, intermediateWidth, foldedWidth, importedRearDirection, meanJointDepth;
        }

        [SerializeField] private Joint[] joints;
        [SerializeField] private Vector3 leftHinge, rightHinge;
        [SerializeField] private float rearDirection;

        public IcarusRigidWingPose(SkinnedMeshRenderer skin, out Evidence evidence)
        {
#if !UNITY_EDITOR
            throw new InvalidOperationException("Native wing articulation is prepared by the private assembly builder.");
#else
            var bones = skin.bones;
            var sideA = bones.Single(bone => bone.name == "tripo_part_19");
            var sideB = bones.Single(bone => bone.name == "tripo_part_37");
            var center = bones.Single(bone => bone.name == "tripo_part_56");
            if (bones.Length != 104 || bones.Any(bone => bone.parent != center.parent) ||
                Mathf.Sign(sideA.localPosition.x) == Mathf.Sign(sideB.localPosition.x))
                throw new InvalidDataException("The native wing no longer has its inspected sibling-joint topology.");
            leftHinge = (sideA.localPosition.x < 0 ? sideA : sideB).localPosition;
            rightHinge = (sideA.localPosition.x > 0 ? sideA : sideB).localPosition;
            joints = bones.Select(bone => new Joint {
                bone = bone, side = bone == center ? 0 : bone.localPosition.x < 0 ? -1 : 1,
                position = bone.localPosition, rotation = bone.localRotation
            }).ToArray();
            // UniGLTF can reflect either Z or X during import. Sample the
            // native hinge-to-feather direction in the imported rig space.
            float meanJointDepth = joints.Where(joint => joint.side != 0).Average(joint =>
                joint.position.z - (joint.side < 0 ? leftHinge.z : rightHinge.z));
            if (Mathf.Abs(meanJointDepth) < .005f)
                throw new InvalidDataException("The imported wing does not have a supported hinge-to-feather direction.");
            rearDirection = Mathf.Sign(meanJointDepth);
            evidence = new Evidence {
                wingJoints = joints.Length, leftJoints = joints.Count(joint => joint.side < 0),
                rightJoints = joints.Count(joint => joint.side > 0), fixedJoints = 1,
                hingeA = sideA.name, hingeB = sideB.name, fixedMount = center.name,
                foldedDegrees = FoldAngleDegrees, importedRearDirection = rearDirection, meanJointDepth = meanJointDepth
            };
            var mesh = skin.sharedMesh;
            var weights = mesh.boneWeights;
            var triangles = mesh.triangles;
            if (weights.Length != mesh.vertexCount || weights.Any(weight => Mathf.Abs(weight.weight0 - 1) > .0001f ||
                weight.weight1 > 0 || weight.weight2 > 0 || weight.weight3 > 0))
                throw new InvalidDataException("Rigid wing articulation requires one native joint per vertex.");
            for (int i = 0; i < triangles.Length; i += 3)
            {
                var a = weights[triangles[i]].boneIndex0;
                var b = weights[triangles[i + 1]].boneIndex0;
                var c = weights[triangles[i + 2]].boneIndex0;
                if (a == b && a == c) continue;
                evidence.nativeSharedTriangles++;
                if (joints[a].side != joints[b].side || joints[a].side != joints[c].side)
                    evidence.crossSideTriangles++;
            }
            if (evidence.crossSideTriangles != 0)
                throw new InvalidDataException("The proposed rigid hinges would stretch a native wing triangle.");

            Measure(skin, triangles, evidence);
#endif
        }

        public void SampleCue(float elapsed)
        {
            float opening = Mathf.SmoothStep(1, 0, Mathf.InverseLerp(0, FullySpreadSeconds, elapsed));
            float dismissal = Mathf.SmoothStep(0, 1, Mathf.InverseLerp(DismissalSeconds, CueDurationSeconds, elapsed));
            float time = Mathf.InverseLerp(FullySpreadSeconds, DismissalSeconds, elapsed);
            float followThrough = 5f * Mathf.Sin(Mathf.PI * time) * Mathf.Sin(2 * Mathf.PI * time);
            Pose(Mathf.Max(opening, dismissal), followThrough);
        }

        public void Pose(float fold, float lift = 0)
        {
            float turn = rearDirection * FoldAngleDegrees * Mathf.Clamp01(fold);
            var left = Quaternion.AngleAxis(lift, Vector3.forward) * Quaternion.AngleAxis(turn, Vector3.up);
            var right = Quaternion.AngleAxis(-lift, Vector3.forward) * Quaternion.AngleAxis(-turn, Vector3.up);
            foreach (var joint in joints)
            {
                if (joint.side == 0) continue;
                var pivot = joint.side < 0 ? leftHinge : rightHinge;
                var rotation = joint.side < 0 ? left : right;
                joint.bone.SetLocalPositionAndRotation(pivot + rotation * (joint.position - pivot),
                    rotation * joint.rotation);
            }
        }

#if UNITY_EDITOR
        private void Measure(SkinnedMeshRenderer skin, int[] triangles, Evidence evidence)
        {
            var baked = new Mesh();
            try
            {
                Vector3[] Capture(float fold, out float width)
                {
                    Pose(fold);
                    skin.BakeMesh(baked, false);
                    var positions = baked.vertices;
                    if (positions.Length != skin.sharedMesh.vertexCount)
                        throw new InvalidDataException("Unable to sample the actual imported wing rig.");
                    width = positions.Max(vertex => vertex.x) - positions.Min(vertex => vertex.x);
                    return positions;
                }

                var spread = Capture(0, out evidence.spreadWidth);
                var half = Capture(.5f, out evidence.intermediateWidth);
                var folded = Capture(1, out evidence.foldedWidth);
                var rest = Capture(0, out _);
                for (int i = 0; i < rest.Length; i++)
                    evidence.recoveredVertexDelta = Mathf.Max(evidence.recoveredVertexDelta, (spread[i] - rest[i]).magnitude);
                for (int i = 0; i < triangles.Length; i += 3)
                for (int edge = 0; edge < 3; edge++)
                {
                    int a = triangles[i + edge], b = triangles[i + (edge + 1) % 3];
                    float length = (spread[a] - spread[b]).magnitude;
                    evidence.maximumIntermediateEdgeDelta = Mathf.Max(evidence.maximumIntermediateEdgeDelta,
                        Mathf.Abs(length - (half[a] - half[b]).magnitude));
                    evidence.maximumFoldedEdgeDelta = Mathf.Max(evidence.maximumFoldedEdgeDelta,
                        Mathf.Abs(length - (folded[a] - folded[b]).magnitude));
                }
                if (evidence.maximumIntermediateEdgeDelta > .0001f || evidence.maximumFoldedEdgeDelta > .0001f ||
                    evidence.recoveredVertexDelta > .0001f || evidence.foldedWidth > evidence.spreadWidth * .86f)
                    throw new InvalidDataException(FormattableString.Invariant(
                        $"The imported wing sample failed: widths spread={evidence.spreadWidth:R}, intermediate={evidence.intermediateWidth:R}, folded={evidence.foldedWidth:R}, rear={evidence.importedRearDirection:R}; edge deltas intermediate={evidence.maximumIntermediateEdgeDelta:R}, folded={evidence.maximumFoldedEdgeDelta:R}, recovery displacement={evidence.recoveredVertexDelta:R}."));
            }
            finally
            {
                Pose(0);
                UnityEngine.Object.DestroyImmediate(baked);
            }
        }
#endif
    }
}
