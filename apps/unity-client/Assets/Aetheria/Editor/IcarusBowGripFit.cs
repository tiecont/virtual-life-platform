using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UniVRM10;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace Aetheria.Editor
{
    internal static class IcarusBowGripFit
    {
        const float ReviewRiserHeight = -.036f;
        // BowBody's narrow wrapped neck next to the jewel, measured in native mesh space.
        const float NativeHandleHeight = -.024f;
        // The red ornament peaks around this axial height on the pinned BowBody.
        const float RubyHeight = .046f;

        [Serializable] internal sealed class Contact
        {
            public int wristCrossings, palmCrossings, fingerCrossings, ornamentCrossings, stringCrossings;
            public int backOfHandCrossings;
            public int palmarSampleCount;
            public int[] digitCrossings = new int[5];
            public float[] digitHandlePenetrationMeters = new float[5];
            public float nearestPalmToRiserSampleMeters;
            public float nearestThumbWebToRiserSurfaceMeters;
            public float[] nearestDistalToRiserSamplesMeters;
            public float nearestPalmToRiserSurfaceMeters;
            public float[] nearestDistalToRiserSurfaceMeters;
        }

        [Serializable] internal sealed class Evidence
        {
            public Contact baseline, fitted;
            public Vector3 wrist, knuckleCenter, palmNormal, riserCenter, riserAxis, bowPlaneNormal, gripMarker;
            public Vector3 bowSocketLocalPosition;
            public Quaternion bowSocketLocalRotation;
            public Quaternion[] fingerLocalRotations;
            public bool usesFixedSocketPose;
            public int isolatedHandTriangles;
            public float metacarpalSpanMeters, handleOffsetAlongBowMeters, outwardAdjustmentMeters, fingerCurlDegrees, riserPlacementErrorMeters;
            public float bowLengthMeters, placementAlongGripMeters, placementAheadOfPalmMeters, bowTiltDegrees;
            public float bowRollDegrees;
            public int handleIslandTriangles, adjacentSectionTriangles;
            public Vector3 handleSectionCenterNative, handleSectionSizeNative, adjacentSectionCenterNative,
                adjacentSectionSizeNative, stringSideNative;
            public int exposedSleeveTriangles;
            public Vector3 handleOffsetFromPalmWorld;
            public string holdRegion;
            public Vector3 rubyCenterNative, rubyCenterWorld, behindRubyCenterNative, behindRubyCenterWorld;
            public Vector3 exteriorRubyAxisNative, exteriorRubyAxisWorld, holdContactShellCenterNative;
            public float exteriorHandOcclusion, maximumFingerDeviationDegrees, rubyToHandDepthMeters;
            public float knuckleRecessInsertion;
            public Vector3 knuckleCenterNative;
            public int occlusionSamples;
            public float exteriorPalmOcclusion;
            public float exteriorKnuckleOcclusion;
            public RearRecessEvidence privateRearRecess;
            public int occlusionSamples;
        }

        [Serializable] internal sealed class RearRecessEvidence
        {
            public string scope;
            public int sourceVertexCount, movedVertices, protectedRubyVertices, protectedCoreVertices;
            public int sourceTriangles, deliveredTriangles, unchangedExteriorFacingTriangles;
            public int protectedRubyOcclusionFaces;
            public float maximumNativeXDeltaMeters, maximumYZDeltaMeters, maximumProtectedVertexDeltaMeters;
            public float minimumCoreToRearShellGapMeters, maximumCoreToRearShellGapMeters;
            public int rearShellGapSamples;
            public bool originalMeshKept, originalUvAndIndicesKept;
        }

        enum HandRegion { Wrist, Palm, Finger }

        static readonly HumanBodyBones[,] Digits = {
            { HumanBodyBones.RightIndexProximal, HumanBodyBones.RightIndexIntermediate, HumanBodyBones.RightIndexDistal },
            { HumanBodyBones.RightMiddleProximal, HumanBodyBones.RightMiddleIntermediate, HumanBodyBones.RightMiddleDistal },
            { HumanBodyBones.RightRingProximal, HumanBodyBones.RightRingIntermediate, HumanBodyBones.RightRingDistal },
            { HumanBodyBones.RightLittleProximal, HumanBodyBones.RightLittleIntermediate, HumanBodyBones.RightLittleDistal },
            // UniVRM 1.0 maps its thumb metacarpal and proximal to these Animator slots.
            { HumanBodyBones.RightThumbProximal, HumanBodyBones.RightThumbIntermediate, HumanBodyBones.RightThumbDistal },
        };

        readonly struct Triangle
        {
            internal readonly Vector3 a, b, c;
            internal readonly Bounds box;
            internal readonly HandRegion region;
            internal readonly int digit;
            internal readonly float minY, maxY;

            internal Triangle(Vector3 a, Vector3 b, Vector3 c, HandRegion region = HandRegion.Palm, int digit = -1)
            {
                this.a = a;
                this.b = b;
                this.c = c;
                this.region = region;
                this.digit = digit;
                var bounds = new Bounds(a, Vector3.zero);
                bounds.Encapsulate(b);
                bounds.Encapsulate(c);
                box = bounds;
                minY = Mathf.Min(a.y, Mathf.Min(b.y, c.y));
                maxY = Mathf.Max(a.y, Mathf.Max(b.y, c.y));
            }

            internal float SqDistance(Vector3 point)
            {
                var ab = b - a;
                var ac = c - a;
                var normal = Vector3.Cross(ab, ac);
                var ap = point - a;
                float length = normal.sqrMagnitude;
                if (length > 1e-18f &&
                    Vector3.Dot(Vector3.Cross(ab, ap), normal) >= 0 &&
                    Vector3.Dot(Vector3.Cross(c - b, point - b), normal) >= 0 &&
                    Vector3.Dot(Vector3.Cross(-ac, point - c), normal) >= 0)
                {
                    float height = Vector3.Dot(ap, normal);
                    return height * height / length;
                }
                float Edge(Vector3 start, Vector3 delta)
                {
                    float span = delta.sqrMagnitude;
                    float position = span > 0 ? Mathf.Clamp01(Vector3.Dot(point - start, delta) / span) : 0;
                    return (point - start - delta * position).sqrMagnitude;
                }
                return Mathf.Min(Edge(a, ab), Mathf.Min(Edge(b, c - b), Edge(c, -ac)));
            }
        }

        sealed class Hand : IDisposable
        {
            internal readonly Transform wrist;
            internal readonly Transform[,] digits = new Transform[5, 3];
            internal readonly Vector3 across, distal, normal, knuckles, palmCenter;
            internal readonly float palmLength;
            readonly SkinnedMeshRenderer skin;
            readonly Mesh sample = new();
            readonly (int a, int b, int c, HandRegion region, int digit)[] handFaces;
            readonly int[] palmIndices;
            readonly int[] palmarCandidates;
            readonly bool usePalmarPatch;
            readonly int[] webIndices;
            readonly int[][] tipIndices;
            readonly int[][] digitIndices;
            readonly Quaternion[,] original = new Quaternion[5, 3];

            internal Hand(Vrm10Instance vrm, bool usePalmarPatch = false)
            {
                this.usePalmarPatch = usePalmarPatch;
                Transform Bone(HumanBodyBones bone) => vrm.TryGetBoneTransform(bone, out var found) && found
                    ? found : throw new InvalidDataException($"Original Icarus lacks mapped {bone}.");
                wrist = Bone(HumanBodyBones.RightHand);
                var forearm = Bone(HumanBodyBones.RightLowerArm);
                for (int finger = 0; finger < 5; finger++)
                {
                    for (int joint = 0; joint < 3; joint++)
                    {
                        digits[finger, joint] = Bone(Digits[finger, joint]);
                        original[finger, joint] = digits[finger, joint].localRotation;
                    }
                }
                knuckles = Enumerable.Range(0, 4).Aggregate(Vector3.zero, (sum, i) => sum + digits[i, 0].position) / 4;
                across = (digits[0, 0].position - digits[3, 0].position).normalized;
                distal = Vector3.ProjectOnPlane(knuckles - wrist.position, across).normalized;
                normal = Vector3.Cross(across, distal).normalized;
                if (Vector3.Dot(digits[4, 2].position - knuckles, normal) < 0) normal = -normal;
                palmLength = Vector3.Dot(knuckles - wrist.position, distal);
                if (palmLength < .04f || Vector3.Distance(digits[0, 0].position, digits[3, 0].position) < .025f)
                    throw new InvalidDataException("Cannot frame the actual right palm in this sample.");
                palmCenter = knuckles - distal * (.17f * palmLength);

                skin = vrm.GetComponentsInChildren<SkinnedMeshRenderer>().Single(r => r.name == "Body");
                var bind = skin.sharedMesh;
                var bones = skin.bones;
                var dominant = new Transform[bind.vertexCount];
                var counts = bind.GetBonesPerVertex();
                var weights = bind.GetAllBoneWeights();
                int cursor = 0;
                for (int i = 0; i < dominant.Length; i++)
                {
                    if (counts[i] > 0) dominant[i] = bones[weights[cursor].boneIndex];
                    cursor += counts[i];
                }
                var fingerBones = new HashSet<Transform>(digits.Cast<Transform>());
                var boneDigits = new Dictionary<Transform, int>();
                for (int finger = 0; finger < 5; finger++)
                    for (int joint = 0; joint < 3; joint++)
                        boneDigits.Add(digits[finger, joint], finger);
                var initial = Vertices();
                bool Local(int i) => fingerBones.Contains(dominant[i]) || dominant[i] == wrist ||
                    dominant[i] == forearm && Vector3.Distance(initial[i], wrist.position) <= palmLength * .75f;
                HandRegion Region(int a, int b, int c)
                {
                    if (fingerBones.Contains(dominant[a]) || fingerBones.Contains(dominant[b]) || fingerBones.Contains(dominant[c]))
                        return HandRegion.Finger;
                    var centroid = (initial[a] + initial[b] + initial[c]) / 3;
                    return Vector3.Dot(centroid - wrist.position, distal) < palmLength * .5f ? HandRegion.Wrist : HandRegion.Palm;
                }
                var faces = bind.triangles;
                int Digit(int a, int b, int c)
                {
                    if (dominant[a] != null && boneDigits.TryGetValue(dominant[a], out int finger)) return finger;
                    if (dominant[b] != null && boneDigits.TryGetValue(dominant[b], out finger)) return finger;
                    return dominant[c] != null && boneDigits.TryGetValue(dominant[c], out finger) ? finger : -1;
                }
                handFaces = Enumerable.Range(0, faces.Length / 3).Select(i => (a: faces[i * 3], b: faces[i * 3 + 1], c: faces[i * 3 + 2]))
                    .Where(t => Local(t.a) && Local(t.b) && Local(t.c))
                    .Select(t => (t.a, t.b, t.c, Region(t.a, t.b, t.c), Digit(t.a, t.b, t.c)))
                    .ToArray();
                palmIndices = Enumerable.Range(0, initial.Length).Where(i => dominant[i] == wrist &&
                    Mathf.Abs(Vector3.Dot(initial[i] - palmCenter, distal)) < .022f &&
                    Mathf.Abs(Vector3.Dot(initial[i] - palmCenter, across)) < .028f).ToArray();
                var proximalBones = Enumerable.Range(0, 4).Select(i => digits[i, 0]).ToHashSet();
                palmarCandidates = handFaces.SelectMany(face => new[] { face.a, face.b, face.c }).Distinct()
                    .Where(i => dominant[i] == wrist || proximalBones.Contains(dominant[i])).OrderBy(i => i).ToArray();
                var webCenter = Vector3.Lerp(digits[0, 0].position, digits[4, 1].position, .48f);
                webIndices = Enumerable.Range(0, initial.Length)
                    .Where(i => dominant[i] == wrist || dominant[i] == digits[0, 0] || dominant[i] == digits[4, 0] ||
                        dominant[i] == digits[4, 1])
                    .OrderBy(i => (initial[i] - webCenter).sqrMagnitude).Take(12).ToArray();
                tipIndices = Enumerable.Range(0, 5).Select(finger => Enumerable.Range(0, initial.Length)
                    .Where(i => dominant[i] == digits[finger, 2]).ToArray()).ToArray();
                digitIndices = Enumerable.Range(0, 5).Select(finger => Enumerable.Range(0, initial.Length)
                    .Where(i => dominant[i] != null && boneDigits.TryGetValue(dominant[i], out int owner) &&
                        owner == finger).ToArray()).ToArray();
                if (handFaces.Length == 0 || palmIndices.Length == 0 || tipIndices.Any(tip => tip.Length == 0))
                    throw new InvalidDataException("The skinned source lacks measurable right-hand surface regions.");
            }

            internal Vector3[] Vertices()
            {
                skin.BakeMesh(sample);
                return sample.vertices.Select(skin.transform.TransformPoint).ToArray();
            }

            internal float PalmDepth(Vector3[] points) => palmIndices.Max(i => Vector3.Dot(points[i] - palmCenter, normal));

            internal Triangle[] Surface(Vector3[] points) => handFaces.Select(t =>
                new Triangle(points[t.a], points[t.b], points[t.c], t.region, t.digit)).OrderBy(t => t.minY).ToArray();

            internal (GameObject surface, Mesh mesh, int triangles) Isolate()
            {
                skin.BakeMesh(sample);
                var mesh = Object.Instantiate(sample);
                var selected = handFaces.Select(t => (t.a, t.b, t.c)).ToHashSet();
                int count = 0;
                for (int submesh = 0; submesh < mesh.subMeshCount; submesh++)
                {
                    var indices = skin.sharedMesh.GetTriangles(submesh);
                    var handIndices = new List<int>();
                    for (int i = 0; i < indices.Length; i += 3)
                        if (selected.Contains((indices[i], indices[i + 1], indices[i + 2])))
                        {
                            handIndices.Add(indices[i]);
                            handIndices.Add(indices[i + 1]);
                            handIndices.Add(indices[i + 2]);
                        }
                    mesh.SetTriangles(handIndices, submesh);
                    count += handIndices.Count / 3;
                }
                if (count != handFaces.Length)
                {
                    Object.DestroyImmediate(mesh);
                    throw new InvalidDataException("The sampled hand lost source triangles.");
                }
                var view = new GameObject("Sampled right hand");
                view.transform.SetParent(skin.transform, false);
                view.AddComponent<MeshFilter>().sharedMesh = mesh;
                view.AddComponent<MeshRenderer>().sharedMaterials = skin.sharedMaterials;
                return (view, mesh, count);
            }

            static float NearestSample(int[] selected, Vector3[] points, Vector3[] riser) =>
                selected.Min(i => riser.Min(point => Vector3.Distance(points[i], point)));

            int[] PalmarPatch(Vector3[] points)
            {
                if (!usePalmarPatch) return palmIndices;
                float span = Vector3.Distance(digits[0, 0].position, digits[3, 0].position);
                var selected = palmarCandidates.Where(i =>
                {
                    var fromWrist = points[i] - wrist.position;
                    float along = Vector3.Dot(fromWrist, distal);
                    return along >= .40f * palmLength && along <= .95f * palmLength &&
                        Mathf.Abs(Vector3.Dot(points[i] - knuckles, across)) <= .60f * span &&
                        Vector3.Dot(fromWrist, normal) > -.009f;
                }).ToArray();
                if (selected.Length == 0) throw new InvalidDataException("Cannot measure the palmar surface separately from digits.");
                return selected;
            }

            internal float PalmGap(Vector3[] points, Vector3[] riser) => NearestSample(PalmarPatch(points), points, riser);
            internal float[] TipGaps(Vector3[] points, Vector3[] riser) =>
                tipIndices.Select(indices => NearestSample(indices, points, riser)).ToArray();

            static float SurfaceGap(int[] selected, Vector3[] points, Triangle[] riser)
            {
                float best = float.PositiveInfinity;
                foreach (int index in selected)
                {
                    var point = points[index];
                    foreach (var face in riser)
                        if (face.box.SqrDistance(point) < best)
                            best = Mathf.Min(best, face.SqDistance(point));
                }
                return Mathf.Sqrt(best);
            }

            internal void MeasureSurface(Contact contact, Vector3[] points, Triangle[] riser)
            {
                var palmar = PalmarPatch(points);
                contact.palmarSampleCount = palmar.Length;
                contact.nearestPalmToRiserSurfaceMeters = SurfaceGap(palmar, points, riser);
                contact.nearestThumbWebToRiserSurfaceMeters = SurfaceGap(webIndices, points, riser);
                contact.nearestDistalToRiserSurfaceMeters = tipIndices.Select(indices => SurfaceGap(indices, points, riser)).ToArray();
            }

            internal void MeasureHandlePenetration(Contact contact, Vector3[] points, Func<Vector3, float> penetration)
            {
                for (int finger = 0; finger < 5; finger++)
                    contact.digitHandlePenetrationMeters[finger] = digitIndices[finger].Max(i => penetration(points[i]));
            }

            internal Vector3[] OcclusionSamples(Vector3[] points) => palmarCandidates
                .Concat(digitIndices.SelectMany(indices => indices)).Distinct().OrderBy(i => i)
                .Where((_, i) => i % 4 == 0).Select(i => points[i]).ToArray();

            internal Vector3[] PalmOcclusionSamples(Vector3[] points) => PalmarPatch(points).Select(i => points[i]).ToArray();

            // Use a real skinned thumb-pad vertex and a point on the exposed handle.
            internal (Vector3 pad, Vector3 surface) ThumbContact(Vector3[] points, Vector3[] handle)
            {
                float nearest = float.PositiveInfinity;
                var contact = (Vector3.zero, Vector3.zero);
                foreach (int index in tipIndices[4])
                foreach (var surface in handle)
                {
                    float distance = (points[index] - surface).sqrMagnitude;
                    if (distance >= nearest) continue;
                    nearest = distance;
                    contact = (points[index], surface);
                }
                return contact;
            }

            internal void Restore()
            {
                for (int finger = 0; finger < 5; finger++)
                    for (int joint = 0; joint < 3; joint++)
                        digits[finger, joint].localRotation = original[finger, joint];
            }

            internal Quaternion[] LocalPose() => digits.Cast<Transform>().Select(t => t.localRotation).ToArray();

            internal void ApplyLocalPose(Quaternion[] rotations)
            {
                if (rotations == null || rotations.Length != digits.Length)
                    throw new InvalidDataException("Missing authored grip finger rotations.");
                int index = 0;
                foreach (var joint in digits) joint.localRotation = rotations[index++];
            }

            internal void Curl(float amount, bool wrapped)
            {
                Restore();
                for (int finger = 0; finger < 4; finger++)
                {
                    var proximal = digits[finger, 0];
                    var proximalAxis = (digits[finger, 1].position - proximal.position).normalized;
                    var hinge = Vector3.Cross(proximalAxis, normal).normalized;
                    float flexion = amount * (wrapped ? .94f + finger * .05f : 1);
                    digits[finger, 0].rotation = Quaternion.AngleAxis(flexion, hinge) * digits[finger, 0].rotation;
                    digits[finger, 1].rotation = Quaternion.AngleAxis(flexion * 1.1f, hinge) * digits[finger, 1].rotation;
                    digits[finger, 2].rotation = Quaternion.AngleAxis(flexion * (wrapped ? .95f : .65f), hinge) * digits[finger, 2].rotation;
                }
                var thumb = digits[4, 0];
                var thumbDirection = (digits[4, 1].position - thumb.position).normalized;
                var thumbHinge = Vector3.Cross(thumbDirection, normal - across * (wrapped ? .95f : .6f)).normalized;
                thumb.rotation = Quaternion.AngleAxis(amount * .53f, thumbHinge) * thumb.rotation;
                digits[4, 1].rotation = Quaternion.AngleAxis(amount * (wrapped ? .63f : .42f), thumbHinge) * digits[4, 1].rotation;
                if (wrapped)
                    digits[4, 2].rotation = Quaternion.AngleAxis(amount * .48f, thumbHinge) * digits[4, 2].rotation;
            }

            internal void FlexForRubyGrip(float closure)
            {
                Restore();
                // A single relaxed grip shape for the long digits. Axes come
                // from the native bone chains and the inner palm direction.
                float[] bend = { 16f, 22f, 12f };
                for (int digit = 0; digit < 4; digit++)
                {
                    var direction = digits[digit, 1].position - digits[digit, 0].position;
                    var flexion = Vector3.Cross(direction, normal).normalized;
                    for (int joint = 0; joint < 3; joint++)
                        digits[digit, joint].rotation = Quaternion.AngleAxis(bend[joint] * closure, flexion) *
                            digits[digit, joint].rotation;
                }

                // The thumb folds toward the opposing pad using its own knuckle
                // axis. No joint translation, scale, or arbitrary axial roll.
                var thumbDirection = digits[4, 1].position - digits[4, 0].position;
                var opposition = Vector3.Cross(thumbDirection, normal - across * .32f).normalized;
                float[] thumbBend = { 7f, 11f, 6f };
                for (int joint = 0; joint < 3; joint++)
                    digits[4, joint].rotation = Quaternion.AngleAxis(thumbBend[joint] * closure, opposition) *
                        digits[4, joint].rotation;
            }

            public void Dispose() => Object.DestroyImmediate(sample);
        }

        static bool SegmentHits(Vector3 start, Vector3 end, Triangle triangle, out Vector3 point)
        {
            point = default;
            var direction = end - start;
            var ab = triangle.b - triangle.a;
            var ac = triangle.c - triangle.a;
            var axis = Vector3.Cross(direction, ac);
            float denominator = Vector3.Dot(ab, axis);
            if (Mathf.Abs(denominator) < 1e-11f) return false;
            var fromA = start - triangle.a;
            float u = Vector3.Dot(fromA, axis) / denominator;
            if (u < 0 || u > 1) return false;
            var cross = Vector3.Cross(fromA, ab);
            float v = Vector3.Dot(direction, cross) / denominator;
            float distance = Vector3.Dot(ac, cross) / denominator;
            if (v < 0 || u + v > 1 || distance <= 1e-4f || distance >= 1 - 1e-4f) return false;
            point = start + direction * distance;
            return true;
        }

        static bool Crosses(Triangle a, Triangle b, Func<Vector3, bool> inContactBand, out bool outside)
        {
            outside = false;
            if (!a.box.Intersects(b.box)) return false;
            bool hit = false, missedBand = false;
            bool Check(Vector3 start, Vector3 end, Triangle triangle)
            {
                if (!SegmentHits(start, end, triangle, out var point)) return false;
                hit = true;
                if (inContactBand == null) return true;
                missedBand |= !inContactBand(point);
                return missedBand;
            }
            _ = Check(a.a, a.b, b) || Check(a.b, a.c, b) || Check(a.c, a.a, b) ||
                Check(b.a, b.b, a) || Check(b.b, b.c, a) || Check(b.c, b.a, a);
            outside = missedBand;
            return hit;
        }

        internal static (GameObject surface, Mesh mesh, int triangles) Isolate(Vrm10Instance vrm)
        {
            using var hand = new Hand(vrm);
            return hand.Isolate();
        }

        internal static Evidence FitPlayable(GameObject bow, Vrm10Instance vrm, Animator animator,
            AnimationClip idle, AnimationClip walk)
        {
            Transform Bone(HumanBodyBones bone) => vrm.TryGetBoneTransform(bone, out var found) && found
                ? found : throw new InvalidDataException($"Original Icarus lacks mapped {bone}.");
            var wrist = Bone(HumanBodyBones.RightHand);
            var elbow = Bone(HumanBodyBones.RightLowerArm);
            var index = Bone(HumanBodyBones.RightIndexProximal);
            var middle = Bone(HumanBodyBones.RightMiddleProximal);
            var little = Bone(HumanBodyBones.RightLittleProximal);
            var forward = animator.transform.forward;
            var up = animator.transform.up;
            var lateral = animator.transform.right;
            var outside = lateral * Mathf.Sign(Vector3.Dot(elbow.position - animator.transform.position, lateral));
            var forearmDirection = (forward * .78f - up * .55f + outside * .28f).normalized;
            elbow.rotation = Quaternion.FromToRotation(wrist.position - elbow.position, forearmDirection) * elbow.rotation;
            var raisedKnuckles = Vector3.ProjectOnPlane(up, forearmDirection).normalized;
            var currentAcross = Vector3.ProjectOnPlane(index.position - little.position, forearmDirection);
            float roll = Vector3.SignedAngle(currentAcross, raisedKnuckles, forearmDirection);
            elbow.rotation = Quaternion.AngleAxis(Mathf.Clamp(roll, -65f, 65f), forearmDirection) * elbow.rotation;
            var across = (index.position - little.position).normalized;
            var distal = Vector3.ProjectOnPlane(middle.position - wrist.position, across).normalized;
            wrist.rotation = Quaternion.LookRotation(forearmDirection, raisedKnuckles) *
                Quaternion.Inverse(Quaternion.LookRotation(distal, across)) * wrist.rotation;

            return FitBehindRuby(bow, vrm, forward, up);
        }

        static RearRecessEvidence StagePrivateRearRecess(GameObject bow, Renderer body, Vector3[] native,
            int[] sourceIndices, int[] core)
        {
            var filter = body.GetComponent<MeshFilter>();
            if (filter == null) throw new InvalidDataException("The original BowBody requires a static MeshFilter.");
            var original = filter.sharedMesh;
            string path = AssetDatabase.GetAssetPath(original);
            if (!path.StartsWith("Assets/PrivateIcarusBuild-", StringComparison.Ordinal))
                throw new InvalidDataException("A rear grip recess may be staged only on the private bow import.");
            if (original.vertexCount != 4557 || sourceIndices.Length != 4653 * 3 || core.Length != 413 * 3)
                throw new InvalidDataException("The private recess requires the original pinned Phoenix Bow topology.");
            var privateVertices = original.vertices;
            var corrected = Object.Instantiate(original);
            corrected.name = "Phoenix Bow — private rear grip recess";
            var coreVertices = core.ToHashSet();
            var frontVertices = new HashSet<int>();
            int exteriorFacets = 0;
            // Preserve the outward ruby facet vertices verbatim. Leave rear-only
            // geometry free to taper inside the same Y/Z projected silhouette.
            for (int start = 0; start < sourceIndices.Length; start += 3)
            {
                int a = sourceIndices[start], b = sourceIndices[start + 1], c = sourceIndices[start + 2];
                var center = (native[a] + native[b] + native[c]) / 3;
                if (center.x < .029f || Mathf.Abs(center.y - RubyHeight) > .039f || Mathf.Abs(center.z) > .041f)
                    continue;
                frontVertices.Add(a);
                frontVertices.Add(b);
                frontVertices.Add(c);
                exteriorFacets++;
            }

            // A +X projection of the pinned import locates these rear faces
            // in front of unchanged ruby facets after compression. Keep them
            // at their source positions so they cannot cover the outward art.
            int[] rubyOcclusionFaces = {
                934, 937, 939, 940, 941, 947, 954, 963, 1006, 1428, 1429, 1477,
                4029, 4031, 4032, 4037, 4040, 4422, 4430, 4431
            };
            foreach (int face in rubyOcclusionFaces)
                for (int vertex = 0; vertex < 3; vertex++)
                    frontVertices.Add(sourceIndices[face * 3 + vertex]);
            var facts = new RearRecessEvidence {
                scope = "owner-approved-private-BowBody-rear-recess",
                sourceVertexCount = privateVertices.Length,
                sourceTriangles = sourceIndices.Length / 3,
                protectedCoreVertices = coreVertices.Count,
                protectedRubyVertices = frontVertices.Count,
                unchangedExteriorFacingTriangles = exteriorFacets,
                protectedRubyOcclusionFaces = rubyOcclusionFaces.Length,
                originalMeshKept = true
            };
            const float rearPlane = .028f;
            for (int i = 0; i < native.Length; i++)
            {
                var point = native[i];
                if (coreVertices.Contains(i) || frontVertices.Contains(i) || point.x >= rearPlane) continue;
                float blend = 1 - Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.038f, .082f, Mathf.Abs(point.y - RubyHeight)));
                if (blend <= 0) continue;
                // Positive, monotone X compression of the rear surface only.
                float x = Mathf.Lerp(point.x, rearPlane + (point.x - rearPlane) * .035f, blend);
                if (Mathf.Abs(x - point.x) <= 1e-6f) continue;
                native[i].x = x;
                privateVertices[i] = body.transform.InverseTransformPoint(bow.transform.TransformPoint(native[i]));
                facts.movedVertices++;
                facts.maximumNativeXDeltaMeters = Mathf.Max(facts.maximumNativeXDeltaMeters, Mathf.Abs(x - point.x));
            }
            if (facts.movedVertices == 0 || facts.unchangedExteriorFacingTriangles == 0)
                throw new InvalidDataException("The staged rear recess lacks the expected native grip and ruby surfaces.");
            corrected.vertices = privateVertices;
            corrected.RecalculateBounds();
            facts.deliveredTriangles = corrected.triangles.Length / 3;
            facts.originalUvAndIndicesKept = corrected.triangles.SequenceEqual(sourceIndices) &&
                corrected.uv.SequenceEqual(original.uv) && corrected.normals.SequenceEqual(original.normals);
            if (!facts.originalUvAndIndicesKept || facts.deliveredTriangles != facts.sourceTriangles)
                throw new InvalidDataException("The private bow derivative changed its geometry binding or texture coordinates.");
            var imported = original.vertices;
            for (int i = 0; i < native.Length; i++)
            {
                if (coreVertices.Contains(i) || frontVertices.Contains(i))
                    facts.maximumProtectedVertexDeltaMeters = Mathf.Max(facts.maximumProtectedVertexDeltaMeters,
                        Vector3.Distance(imported[i], privateVertices[i]));
                var before = bow.transform.InverseTransformPoint(body.transform.TransformPoint(imported[i]));
                var after = bow.transform.InverseTransformPoint(body.transform.TransformPoint(privateVertices[i]));
                facts.maximumYZDeltaMeters = Mathf.Max(facts.maximumYZDeltaMeters,
                    Vector2.Distance(new Vector2(before.y, before.z), new Vector2(after.y, after.z)));
            }
            if (facts.maximumProtectedVertexDeltaMeters != 0 || facts.maximumYZDeltaMeters > .00001f)
                throw new InvalidDataException("The private rear recess moved the outward ruby, native shaft or broad profile.");
            var shaftSection = CrossSection(native, core, RubyHeight);
            var shellSection = CrossSection(native, sourceIndices, RubyHeight);
            float[] sectionSamples = { -.008f, -.005f, -.002f, .001f, .004f, .007f };
            var gaps = new List<float>();
            foreach (float z in sectionSamples)
            {
                var shaft = SectionIntersections(shaftSection, z);
                if (shaft.Length == 0) continue;
                float near = shaft.Max();
                var rearShell = SectionIntersections(shellSection, z).Where(x => x > near + .00001f).ToArray();
                if (rearShell.Length != 0) gaps.Add(rearShell.Min() - near);
            }
            if (gaps.Count == 0) throw new InvalidDataException("No central gap separates the native shaft and rear shell.");
            facts.rearShellGapSamples = gaps.Count;
            facts.minimumCoreToRearShellGapMeters = gaps.Min();
            facts.maximumCoreToRearShellGapMeters = gaps.Max();
            AssetDatabase.CreateAsset(corrected, Path.GetDirectoryName(path) + "/PhoenixBowRearRecess.asset");
            filter.sharedMesh = corrected;
            return facts;
        }

        static float[] SectionIntersections((Vector3 a, Vector3 b)[] segments, float z)
        {
            var result = new List<float>();
            foreach (var (a, b) in segments)
            {
                if ((a.z < z) == (b.z < z)) continue;
                result.Add(Mathf.LerpUnclamped(a.x, b.x, (z - a.z) / (b.z - a.z)));
            }
            return result.ToArray();
        }

        static Evidence FitBehindRuby(GameObject bow, Vrm10Instance vrm, Vector3 actorForward, Vector3 actorUp)
        {
            using var hand = new Hand(vrm, usePalmarPatch: true);
            var unaltered = hand.LocalPose();
            hand.FlexForRubyGrip(1f);
            var handVertices = hand.Vertices();
            var handMesh = hand.Surface(handVertices);
            var samples = hand.OcclusionSamples(handVertices);
            if (samples.Length == 0) throw new InvalidDataException("The native grip hand has no visible skin samples.");

            var parts = bow.GetComponentsInChildren<Renderer>(true);
            var body = parts.Single(part => part.name == "BowBody");
            var bowString = parts.Single(part => part.name == "BowString");
            Mesh MeshOf(Renderer part) => part is SkinnedMeshRenderer skin
                ? skin.sharedMesh : part.GetComponent<MeshFilter>().sharedMesh;
            Vector3[] BowSpace(Renderer part) => MeshOf(part).vertices.Select(vertex =>
                bow.transform.InverseTransformPoint(part.transform.TransformPoint(vertex))).ToArray();
            var bodyVertices = BowSpace(body);
            var stringVertices = BowSpace(bowString);
            var bodyIndices = MeshOf(body).triangles;
            var stringIndices = MeshOf(bowString).triangles;
            var nativeCore = SelectHandleComponent(bodyVertices, bodyIndices, RubyHeight);
            var coreKeys = Enumerable.Range(0, nativeCore.Length / 3)
                .Select(i => (nativeCore[i * 3], nativeCore[i * 3 + 1], nativeCore[i * 3 + 2])).ToHashSet();
            var derivative = StagePrivateRearRecess(bow, body, bodyVertices, bodyIndices, nativeCore);

            // In the original side elevation the string is visible next to the
            // ruby. The viewing direction is normal to the bow plane (native X).
            var rubyCenter = new Vector3(0, RubyHeight, 0);
            var centerOrnament = Enumerable.Range(0, bodyIndices.Length / 3).Where(i =>
            {
                var center = (bodyVertices[bodyIndices[i * 3]] + bodyVertices[bodyIndices[i * 3 + 1]] +
                    bodyVertices[bodyIndices[i * 3 + 2]]) / 3;
                return center.y >= .016f && center.y <= .088f && Mathf.Abs(center.z) <= .044f;
            }).ToArray();
            var centerString = stringVertices.Where(point => Mathf.Abs(point.y - RubyHeight) < .075f).ToArray();
            if (centerOrnament.Length == 0 || centerString.Length == 0)
                throw new InvalidDataException("The bow has no native ruby compartment or adjacent string.");
            float stringSide = Mathf.Sign(SectionBounds(centerString).center.z);
            var rubySection = CrossSection(bodyVertices, bodyIndices, RubyHeight);
            var germ = rubySection.SelectMany(segment => new[] { segment.a, segment.b })
                .Where(point => Mathf.Abs(point.z) <= .044f).ToArray();
            var rubyBounds = SectionBounds(germ);
            if (stringSide == 0 || germ.Length == 0 || rubyBounds.size.x < .06f)
                throw new InvalidDataException("Cannot identify the original ruby faces and string orientation.");

            var target = Vector3.Lerp(hand.palmCenter, hand.knuckles, .55f);
            var best = (score: float.PositiveInfinity, position: Vector3.zero, rotation: Quaternion.identity,
                slot: Vector3.zero, coverage: 0f, palmCoverage: 0f, knuckleCoverage: 0f, insertion: 0f,
                closure: 0f, contact: (Contact)null);
            var palmSamples = hand.PalmOcclusionSamples(handVertices);
            var knuckleSamples = Enumerable.Range(0, 4).Select(i => hand.digits[i, 0].position).ToArray();
            var worldScale = bow.transform.lossyScale;
            Vector3[] Pose(Vector3[] source) => source.Select(bow.transform.TransformPoint).ToArray();
            Triangle AtFace(Vector3[] vertices, int[] indices, int face) =>
                new Triangle(vertices[indices[face * 3]], vertices[indices[face * 3 + 1]], vertices[indices[face * 3 + 2]]);
            var projected = centerOrnament.Select(i => AtFace(bodyVertices, bodyIndices, i)).ToArray();
            float Coverage(Vector3[] sampleGroup)
            {
                int count = 0;
                foreach (var sample in sampleGroup)
                {
                    var point = bow.transform.InverseTransformPoint(sample);
                    var outside = point + Vector3.right * .30f;
                    if (projected.Any(face => point.z >= face.box.min.z && point.z <= face.box.max.z &&
                        point.y >= face.minY && point.y <= face.maxY && SegmentHits(outside, point, face, out _)))
                        count++;
                }
                return count / (float)sampleGroup.Length;
            }

            var window = new Bounds(hand.knuckles, Vector3.one * (hand.palmLength * 3f));
            Contact MeasureCrossings()
            {
                var contact = new Contact();
                void Measure(Vector3[] vertices, int[] indices, bool isString)
                {
                    for (int face = 0; face < indices.Length / 3; face++)
                    {
                        var surface = AtFace(vertices, indices, face);
                        if (!surface.box.Intersects(window)) continue;
                        bool isCore = !isString && coreKeys.Contains((indices[face * 3], indices[face * 3 + 1], indices[face * 3 + 2]));
                        foreach (var skin in handMesh)
                        {
                            if (skin.minY > surface.maxY) break;
                            if (skin.maxY < surface.minY || !Crosses(surface, skin, null, out _)) continue;
                            if (isString) contact.stringCrossings++;
                            if (skin.region == HandRegion.Wrist) contact.wristCrossings++;
                            else if (skin.region == HandRegion.Palm) contact.palmCrossings++;
                            else
                            {
                                contact.fingerCrossings++;
                                if (skin.digit >= 0) contact.digitCrossings[skin.digit]++;
                            }
                            if (!isString && !isCore) contact.ornamentCrossings++;
                            var fromPalm = (skin.a + skin.b + skin.c) / 3 - hand.palmCenter;
                            if (Vector3.Dot(fromPalm, hand.distal) < .018f && Vector3.Dot(fromPalm, hand.normal) < 0)
                                contact.backOfHandCrossings++;
                        }
                    }
                }
                Measure(Pose(bodyVertices), bodyIndices, false);
                Measure(Pose(stringVertices), stringIndices, true);
                return contact;
            }
            // Only the continuous native shaft supplies positive hand contact.
            // A grip along the gemstone and its frame remains a collision.
            var core = Enumerable.Range(0, nativeCore.Length / 3).Where(i =>
            {
                var center = (bodyVertices[nativeCore[i * 3]] + bodyVertices[nativeCore[i * 3 + 1]] +
                    bodyVertices[nativeCore[i * 3 + 2]]) / 3;
                return Mathf.Abs(center.y - RubyHeight) <= .036f && Mathf.Abs(center.z) <= .032f;
            }).ToArray();
            if (core.Length == 0)
                throw new InvalidDataException("No exposed native shaft connects the ruby grip center.");
            bool InsideRecess(Vector3 world)
            {
                var point = bow.transform.InverseTransformPoint(world);
                return point.x >= -.056f && point.x < -.002f && Mathf.Abs(point.y - RubyHeight) <= .041f &&
                    Mathf.Abs(point.z) <= .035f;
            }

            const float firstCoreSlice = .010f, coreSliceStep = .004f;
            var coreSlices = Enumerable.Range(0, 19).Select(i =>
                ClosedSection(bodyVertices, nativeCore, firstCoreSlice + i * coreSliceStep)).ToArray();
            float CorePenetration(Vector3 world)
            {
                var point = bow.transform.InverseTransformPoint(world);
                int slice = Mathf.RoundToInt((point.y - firstCoreSlice) / coreSliceStep);
                return slice < 0 || slice >= coreSlices.Length ? 0
                    : SectionInteriorDepth(point, coreSlices[slice]) * worldScale.x;
            }

            void ScorePose(Vector3 slot, float facing, float closure, float placementCost)
            {
                if (facing < .31f) return;
                float insertion = knuckleSamples.Count(InsideRecess) * .25f;
                var measured = MeasureCrossings();
                float score = measured.stringCrossings * 100000 + (measured.wristCrossings + measured.palmCrossings +
                    measured.backOfHandCrossings + measured.ornamentCrossings) * 6000 +
                    measured.fingerCrossings * 2100 + (1 - insertion) * 1900 + placementCost + (1 - facing) * 120;
                if (score >= best.score) return;
                var posed = Pose(bodyVertices);
                var surfaces = core.Select(i => AtFace(posed, nativeCore, i)).ToArray();
                hand.MeasureSurface(measured, handVertices, surfaces);
                hand.MeasureHandlePenetration(measured, handVertices, CorePenetration);
                float coverage = Coverage(samples);
                float palmCoverage = Coverage(palmSamples);
                float knuckleCoverage = Coverage(knuckleSamples);
                score += (1 - coverage) * 650 + (1 - palmCoverage) * 1800 + (1 - knuckleCoverage) * 1300 +
                    Mathf.Max(0, measured.nearestPalmToRiserSurfaceMeters - .005f) * 25000 +
                    Mathf.Max(0, measured.nearestThumbWebToRiserSurfaceMeters - .005f) * 29000 +
                    measured.nearestDistalToRiserSurfaceMeters.Sum(gap => Mathf.Max(0, gap - .005f)) * 18000 +
                    measured.digitHandlePenetrationMeters.Sum() * 260000 + Mathf.Abs(1.40f - closure) * 70;
                if (score < best.score)
                    best = (score, bow.transform.position, bow.transform.rotation, slot, coverage, palmCoverage, knuckleCoverage,
                        insertion, closure, measured);
            }
            void Consider(Quaternion rotation, float depth, float rise, float axial, float closure)
            {
                float facing = Vector3.Dot(rotation * Vector3.right, actorForward);
                if (facing < .31f) return;
                var slot = rubyCenter - Vector3.right * depth + Vector3.forward * axial;
                bow.transform.SetPositionAndRotation(target + actorUp * rise - rotation * Vector3.Scale(slot, worldScale), rotation);
                ScorePose(slot, facing, closure, (Mathf.Abs(rise) + Mathf.Abs(axial)) * 500);
            }

            // Independently solved rigid seed for this exact private recess and
            // the original mildly flexed native hand. Unity checks it anew.
            bow.transform.SetLocalPositionAndRotation(
                new Vector3(.010971558f, .097795825f, .066070697f),
                new Quaternion(.746966504f, .367430156f, -.082241159f, -.547971271f));
            ScorePose(bow.transform.InverseTransformPoint(target), Vector3.Dot(bow.transform.right, actorForward), 1f, 0);

            // Keep the ruby's actual +X ornament side facing the viewer while
            // the natural hand approaches its protected shaft from the rear.
            foreach (float closure in new[] { 1f, 1.40f, 1.65f })
            {
                hand.FlexForRubyGrip(closure);
                handVertices = hand.Vertices();
                handMesh = hand.Surface(handVertices);
                samples = hand.OcclusionSamples(handVertices);
                palmSamples = hand.PalmOcclusionSamples(handVertices);
                foreach (var inward in new[] { -hand.distal, hand.distal, hand.normal, -hand.normal })
                {
                    var reference = Quaternion.LookRotation(inward * stringSide, hand.across);
                    foreach (float yaw in new[] { -24f, 0f, 24f })
                    foreach (float depth in new[] { .011f, .023f, .035f, .047f })
                    foreach (float rise in new[] { -.011f, 0f, .011f })
                    foreach (float axial in new[] { -.016f, 0f, .016f })
                        Consider(Quaternion.AngleAxis(yaw, actorUp) * reference, depth, rise, axial, closure);
                }
            }
            if (best.contact == null)
                throw new InvalidDataException("No rear ruby attachment kept the original bow profile facing the actor camera.");
            bow.transform.SetPositionAndRotation(best.position, best.rotation);
            var backCenter = best.slot;
            hand.FlexForRubyGrip(best.closure);
            var liveHand = hand.Vertices();
            var finalBody = Pose(bodyVertices);
            var support = core.Select(i => AtFace(finalBody, nativeCore, i))
                .SelectMany(face => new[] { face.a, face.b, face.c }).ToArray();
            best.contact.nearestPalmToRiserSampleMeters = hand.PalmGap(liveHand, support);
            best.contact.nearestDistalToRiserSamplesMeters = hand.TipGaps(liveHand, support);
            var exteriorRuby = rubyCenter + Vector3.right * rubyBounds.max.x;
            var worldRuby = bow.transform.TransformPoint(exteriorRuby);
            var worldGrip = bow.transform.TransformPoint(backCenter);
            var marker = new GameObject("BowHandleContact").transform;
            marker.SetParent(bow.transform, false);
            marker.localPosition = backCenter;
            var gem = new GameObject("BowRubyCenter").transform;
            gem.SetParent(bow.transform, false);
            gem.localPosition = exteriorRuby;

            var fingers = hand.LocalPose();
            return new Evidence {
                fitted = best.contact, wrist = hand.wrist.position, knuckleCenter = hand.knuckles, palmNormal = hand.normal,
                riserCenter = worldGrip, riserAxis = bow.transform.up, bowPlaneNormal = bow.transform.right,
                gripMarker = marker.position, bowSocketLocalPosition = bow.transform.localPosition,
                bowSocketLocalRotation = bow.transform.localRotation, fingerLocalRotations = fingers,
                usesFixedSocketPose = false, metacarpalSpanMeters = Vector3.Distance(hand.digits[0, 0].position, hand.digits[3, 0].position),
                handleOffsetAlongBowMeters = RubyHeight, bowLengthMeters = (bodyVertices.Max(v => v.y) - bodyVertices.Min(v => v.y)) * worldScale.y,
                stringSideNative = Vector3.forward * stringSide, holdRegion = "ruby-center-private-rear-shaft",
                rubyCenterNative = exteriorRuby, behindRubyCenterNative = backCenter, rubyCenterWorld = worldRuby,
                exteriorRubyAxisNative = Vector3.right,
                exteriorRubyAxisWorld = bow.transform.right,
                holdContactShellCenterNative = rubyBounds.center,
                behindRubyCenterWorld = worldGrip, rubyToHandDepthMeters = Vector3.Distance(worldRuby, worldGrip),
                exteriorHandOcclusion = best.coverage, occlusionSamples = samples.Length,
                knuckleRecessInsertion = best.insertion, knuckleCenterNative = bow.transform.InverseTransformPoint(hand.knuckles),
                exteriorPalmOcclusion = best.palmCoverage, exteriorKnuckleOcclusion = best.knuckleCoverage,
                privateRearRecess = derivative, handleIslandTriangles = nativeCore.Length / 3,
                fingerCurlDegrees = 22f * best.closure,
                maximumFingerDeviationDegrees = Enumerable.Range(0, fingers.Length)
                    .Max(i => Quaternion.Angle(unaltered[i], fingers[i]))
            };
        }

        internal static Evidence Fit(GameObject model, Transform marker, Vrm10Instance vrm, Evidence fixedPose = null,
            bool wrapped = false)
        {
            using var hand = new Hand(vrm, usePalmarPatch: wrapped);
            var parts = model.GetComponentsInChildren<Renderer>();
            var body = parts.Single(r => r.name == "BowBody");
            var bowString = parts.Single(r => r.name == "BowString");
            Mesh RestMesh(Renderer renderer) => renderer is SkinnedMeshRenderer skin
                ? skin.sharedMesh : renderer.GetComponent<MeshFilter>().sharedMesh;
            var markerLocal = model.transform.InverseTransformPoint(marker.position);
            Vector3[] Source(Renderer part) => RestMesh(part).vertices.Select(p =>
                model.transform.InverseTransformPoint(part.transform.TransformPoint(p)) - markerLocal).ToArray();
            var source = Source(body);
            var faces = RestMesh(body).triangles;
            var stringSource = Source(bowString);
            var stringFaces = RestMesh(bowString).triangles;
            float handleHeight = wrapped ? NativeHandleHeight : ReviewRiserHeight;
            var handleFaces = wrapped ? SelectHandleComponent(source, faces, handleHeight) : faces;
            var handleTriangles = Enumerable.Range(0, handleFaces.Length / 3)
                .Select(i => (handleFaces[i * 3], handleFaces[i * 3 + 1], handleFaces[i * 3 + 2])).ToHashSet();
            var band = wrapped ? CrossSection(source, handleFaces, handleHeight).SelectMany(s => new[] { s.a, s.b }).ToArray() :
                source.Where(p => Mathf.Abs(p.y - handleHeight) < .012f).ToArray();
            if (band.Length < 8) throw new InvalidDataException("Missing the measured grip surface below the ornament.");
            float halfKnuckleSpan = Vector3.Distance(hand.digits[0, 0].position, hand.digits[3, 0].position) / 2;
            float sampleHalfSpan = (halfKnuckleSpan + .004f) / model.transform.lossyScale.y;
            var center = new Vector3((band.Max(v => v.x) + band.Min(v => v.x)) / 2, handleHeight,
                (band.Max(v => v.z) + band.Min(v => v.z)) / 2);
            var handleBounds = SectionBounds(band);
            var adjacent = wrapped ? Enumerable.Range(0, faces.Length / 3)
                .Select(i => (faces[i * 3], faces[i * 3 + 1], faces[i * 3 + 2]))
                .Where(face => !handleTriangles.Contains(face)).SelectMany(face => new[] { face.Item1, face.Item2, face.Item3 })
                .ToArray() : Array.Empty<int>();
            // The thin core is completely enclosed by the visible wrapping at the
            // intended grip. The core anchors placement, while the skin contacts
            // only the exterior sleeve and avoids the other adjacent surfaces.
            var sleeveFaces = wrapped ? SelectHandleComponent(source, adjacent, handleHeight) : faces;
            var sleeveTriangles = Enumerable.Range(0, sleeveFaces.Length / 3)
                .Select(i => (sleeveFaces[i * 3], sleeveFaces[i * 3 + 1], sleeveFaces[i * 3 + 2])).ToHashSet();
            var adjacentSection = wrapped ? ClosedSection(source, sleeveFaces, handleHeight) : Array.Empty<(Vector3 a, Vector3 b)>();
            var adjacentBounds = SectionBounds(adjacentSection.SelectMany(s => new[] { s.a, s.b }));
            var stringNearHandle = stringSource.Where(v => Mathf.Abs(v.y - handleHeight) <= .08f).ToArray();
            var stringSide = stringNearHandle.Length > 0
                ? Vector3.ProjectOnPlane(SectionBounds(stringNearHandle).center - center, Vector3.up).normalized
                : Vector3.zero;
            if (wrapped && (handleBounds.size.x < .01f || handleBounds.size.x > .025f || handleBounds.size.z < .01f ||
                handleBounds.size.z > .025f || adjacentSection.Length == 0 || stringNearHandle.Length == 0 ||
                Vector3.Distance(SectionBounds(stringNearHandle).center, center) < .10f))
                throw new InvalidDataException("The recovered mesh has no identifiable narrow handle opposite its original string.");
            const float sleeveBottom = -.049f, sleeveTop = -.012f;
            bool InSleeve(Vector3 p) => p.y >= sleeveBottom && p.y <= sleeveTop &&
                Mathf.Abs(p.x - center.x) < .030f && Mathf.Abs(p.z - center.z) < .039f;
            var riserFaces = Enumerable.Range(0, sleeveFaces.Length / 3)
                .Select(i => (a: sleeveFaces[i * 3], b: sleeveFaces[i * 3 + 1], c: sleeveFaces[i * 3 + 2]))
                .Where(t =>
                {
                    var centroid = (source[t.a] + source[t.b] + source[t.c]) / 3;
                    return wrapped ? InSleeve(centroid) : Mathf.Abs(centroid.y - handleHeight) < sampleHalfSpan && centroid.y < .010f;
                }).ToArray();
            if (riserFaces.Length == 0) throw new InvalidDataException("The measured grip has no contact triangles.");
            var exposedTriangles = riserFaces.ToHashSet();
            var contactBand = riserFaces.SelectMany(face => new[] { face.a, face.b, face.c }).Distinct().Select(i => source[i])
                .Where(p => wrapped ? InSleeve(p) : Mathf.Abs(p.y - handleHeight) < sampleHalfSpan && p.y < .010f).ToArray();
            if (contactBand.Length == 0) throw new InvalidDataException("The measured grip has no sampled contact surface.");
            var approachSection = wrapped ? adjacentSection.SelectMany(s => new[] { s.Item1, s.Item2 }).ToArray() : band;
            var initial = hand.Vertices();
            float palmDepth = hand.PalmDepth(initial);
            Vector3 World(Vector3 point) => model.transform.TransformPoint(point + markerLocal);
            Vector3 Native(Vector3 point) => model.transform.InverseTransformPoint(point) - markerLocal;
            bool WorldContactBand(Vector3 point) => InSleeve(Native(point));
            const float sliceStep = .003f;
            // Evaluate radial signed depth at the nearest closed sleeve section.
            // Triangle-crossing measurements still check the exact 3D surfaces.
            var signedSlices = wrapped ? Enumerable.Range(0, 13).Select(i =>
                ClosedSection(source, sleeveFaces, sleeveBottom + i * sliceStep)).ToArray() : null;
            float Penetration(Vector3 worldPoint)
            {
                var point = Native(worldPoint);
                int slice = Mathf.RoundToInt((point.y - sleeveBottom) / sliceStep);
                if (slice < 0 || slice >= signedSlices.Length) return 0;
                return SectionInteriorDepth(point, signedSlices[slice]) * model.transform.lossyScale.x;
            }
            var window = new Bounds(hand.knuckles, Vector3.one * (hand.palmLength * 3));
            void MeasureGaps(Contact metrics, Vector3[] points, Vector3[] posedBody, bool includeVertexSamples)
            {
                if (includeVertexSamples)
                {
                    var riser = contactBand.Select(World).ToArray();
                    metrics.nearestPalmToRiserSampleMeters = hand.PalmGap(points, riser);
                    metrics.nearestDistalToRiserSamplesMeters = hand.TipGaps(points, riser);
                }
                hand.MeasureSurface(metrics, points, riserFaces.Select(t => new Triangle(posedBody[t.a], posedBody[t.b], posedBody[t.c])).ToArray());
                if (includeVertexSamples && wrapped)
                    hand.MeasureHandlePenetration(metrics, points, Penetration);
            }
            Contact MeasureCrossings(Triangle[] handMesh, Vector3[] posedBody)
            {
                var metrics = new Contact();
                void Crossings(Vector3[] positions, int[] indices, bool isString)
                {
                    var posed = isString ? positions.Select(World).ToArray() : posedBody;
                    for (int i = 0; i < indices.Length; i += 3)
                    {
                        int a = indices[i], b = indices[i + 1], c = indices[i + 2];
                        var bowFace = new Triangle(posed[a], posed[b], posed[c]);
                        if (!bowFace.box.Intersects(window)) continue;
                        float y = (positions[a].y + positions[b].y + positions[c].y) / 3;
                        bool sleeveSurface = wrapped && !isString && sleeveTriangles.Contains((a, b, c));
                        Func<Vector3, bool> contactZone = sleeveSurface ? WorldContactBand : null;
                        foreach (var handFace in handMesh)
                        {
                            if (handFace.minY > bowFace.maxY) break;
                            if (handFace.maxY < bowFace.minY || !Crosses(bowFace, handFace, contactZone, out bool outside)) continue;
                            if (isString) metrics.stringCrossings++;
                            else if (wrapped ? !sleeveSurface || outside : y >= .010f && y <= .105f)
                                metrics.ornamentCrossings++;
                            if (wrapped)
                            {
                                var handCenter = (handFace.a + handFace.b + handFace.c) / 3f;
                                var relative = handCenter - hand.palmCenter;
                                // Protect the dorsal knuckles even when their surface carries finger weights.
                                if (Vector3.Dot(relative, hand.distal) < .018f &&
                                    Vector3.Dot(relative, hand.normal) < 0)
                                    metrics.backOfHandCrossings++;
                            }
                            switch (handFace.region)
                            {
                                case HandRegion.Wrist: metrics.wristCrossings++; break;
                                case HandRegion.Palm: metrics.palmCrossings++; break;
                                case HandRegion.Finger:
                                    metrics.fingerCrossings++;
                                    if (handFace.digit >= 0) metrics.digitCrossings[handFace.digit]++;
                                    break;
                            }
                        }
                    }
                }
                Crossings(source, faces, false);
                Crossings(stringSource, stringFaces, true);
                return metrics;
            }

            Vector3 Target(float outward, float along, float ahead)
            {
                var modeledCenter = World(center);
                float nearSide = approachSection.Min(p => Vector3.Dot(World(p) - modeledCenter, hand.normal));
                return hand.palmCenter + hand.normal * (palmDepth - nearSide + outward) + hand.across * along + hand.distal * ahead;
            }
            Evidence Report(Contact baseline, Contact chosen, float outward, float along, float ahead, float curl, float tilt,
                float roll, Vector3 target)
            {
                return new Evidence
                {
                    baseline = baseline, fitted = chosen, wrist = hand.wrist.position,
                    knuckleCenter = hand.knuckles, palmNormal = hand.normal, riserAxis = model.transform.up,
                    riserCenter = World(center), bowPlaneNormal = model.transform.right, gripMarker = marker.position,
                    bowSocketLocalPosition = model.transform.localPosition, bowSocketLocalRotation = model.transform.localRotation,
                    fingerLocalRotations = hand.LocalPose(), usesFixedSocketPose = fixedPose != null,
                    metacarpalSpanMeters = halfKnuckleSpan * 2,
                    handleOffsetAlongBowMeters = handleHeight, outwardAdjustmentMeters = outward, fingerCurlDegrees = curl,
                    placementAlongGripMeters = along, placementAheadOfPalmMeters = ahead, bowTiltDegrees = tilt,
                    bowRollDegrees = roll,
                    handleIslandTriangles = handleFaces.Length / 3,
                    adjacentSectionTriangles = adjacentSection.Length,
                    handleSectionCenterNative = handleBounds.center, handleSectionSizeNative = handleBounds.size,
                    adjacentSectionCenterNative = adjacentBounds.center, adjacentSectionSizeNative = adjacentBounds.size,
                    stringSideNative = stringSide,
                    exposedSleeveTriangles = wrapped ? riserFaces.Length : 0,
                    handleOffsetFromPalmWorld = World(center) - hand.palmCenter,
                    bowLengthMeters = (source.Max(p => p.y) - source.Min(p => p.y)) * model.transform.lossyScale.y,
                    riserPlacementErrorMeters = Vector3.Distance(target, World(center)),
                };
            }
            if (fixedPose != null)
            {
                model.transform.SetLocalPositionAndRotation(fixedPose.bowSocketLocalPosition, fixedPose.bowSocketLocalRotation);
                hand.ApplyLocalPose(fixedPose.fingerLocalRotations);
                var points = hand.Vertices();
                var posedBody = source.Select(World).ToArray();
                var contact = MeasureCrossings(hand.Surface(points), posedBody);
                MeasureGaps(contact, points, posedBody, true);
                if (wrapped)
                {
                    var observed = World(center) - hand.palmCenter;
                    float outward = Vector3.Dot(observed, hand.normal) - palmDepth +
                        approachSection.Min(p => Vector3.Dot(World(p) - World(center), hand.normal));
                    float along = Vector3.Dot(observed, hand.across);
                    float ahead = Vector3.Dot(observed, hand.distal);
                    float tilt = Vector3.SignedAngle(hand.across,
                        Vector3.ProjectOnPlane(model.transform.up, hand.normal), hand.normal);
                    var baseRotation = Quaternion.AngleAxis(tilt, hand.normal) * Quaternion.LookRotation(-hand.distal, hand.across);
                    float roll = Vector3.SignedAngle(baseRotation * Vector3.forward, model.transform.forward, model.transform.up);
                    var desiredInHand = fixedPose.bowSocketLocalPosition +
                        fixedPose.bowSocketLocalRotation * Vector3.Scale(center + markerLocal, model.transform.localScale);
                    // Fixed evidence reports the replay error of the native anchor,
                    // rather than reconstructing a target from an obsolete search.
                    return Report(null, contact, outward, along, ahead, 0, tilt, roll,
                        model.transform.parent.TransformPoint(desiredInHand));
                }
                return Report(null, contact, fixedPose.outwardAdjustmentMeters, fixedPose.placementAlongGripMeters,
                    fixedPose.placementAheadOfPalmMeters, fixedPose.fingerCurlDegrees, fixedPose.bowTiltDegrees, fixedPose.bowRollDegrees,
                    Target(fixedPose.outwardAdjustmentMeters, fixedPose.placementAlongGripMeters, fixedPose.placementAheadOfPalmMeters));
            }

            var initialBody = source.Select(World).ToArray();
            var baseline = MeasureCrossings(hand.Surface(initial), initialBody);
            MeasureGaps(baseline, initial, initialBody, true);
            var gripRotation = Quaternion.LookRotation(-hand.distal, hand.across);
            (float score, float outward, float along, float ahead, float curl, float tilt, float roll, Vector3 center, Contact result) best =
                (float.PositiveInfinity, 0, 0, 0, 0, 0, 0, Vector3.zero, null);
            Quaternion Rotation(float tilt, float roll) => Quaternion.AngleAxis(tilt, hand.normal) * gripRotation *
                Quaternion.AngleAxis(roll, Vector3.up);
            int BlockedContacts(Contact contact) => contact.wristCrossings + contact.palmCrossings +
                contact.backOfHandCrossings + contact.ornamentCrossings + contact.stringCrossings;
            void Consider(Vector3[] points, Triangle[] handMesh, float curl, float along, float outward, float ahead, float tilt,
                float roll = 0)
            {
                model.transform.rotation = Rotation(tilt, roll);
                var target = Target(outward, along, ahead);
                model.transform.position += target - World(center);
                var posedBody = source.Select(World).ToArray();
                var measure = MeasureCrossings(handMesh, posedBody);
                float crossingScore = (measure.ornamentCrossings + measure.stringCrossings) * 10000 + measure.wristCrossings * 9 +
                    measure.palmCrossings * 1.25f + measure.fingerCrossings * .65f;
                if (wrapped)
                    crossingScore = BlockedContacts(measure) * 100000;
                if (crossingScore >= best.score) return;
                MeasureGaps(measure, points, posedBody, false);
                // Keep contact in the palm and at every fingertip while favoring fewer surface crossings.
                float palmGap = measure.nearestPalmToRiserSurfaceMeters;
                float[] tipGaps = measure.nearestDistalToRiserSurfaceMeters;
                float contactScore = wrapped
                    ? tipGaps.Sum() * 30000 + tipGaps.Take(4).Sum(gap => Mathf.Max(0, gap - .005f)) * 95000
                    : tipGaps.Sum() * 9000 + Mathf.Max(0, tipGaps.Max() - .008f) * 250000;
                float score = crossingScore + contactScore + palmGap * 36000 +
                    Mathf.Max(0, palmGap - .004f) * 400000;
                if (wrapped)
                {
                    float webGap = measure.nearestThumbWebToRiserSurfaceMeters;
                    score = crossingScore + Mathf.Abs(along) * 46000 + Mathf.Abs(roll) * 4 +
                        Mathf.Max(0, palmGap - .005f) * 1600000 + Mathf.Max(0, webGap - .004f) * 480000 +
                        (palmGap + webGap) * 40000;
                }
                if (score < best.score) best = (score, outward, along, ahead, curl, tilt, roll, target, measure);
            }
            // Seat the rigid handle against the unclosed hand first. Finger flexion
            // follows separately, so a provisional finger pose cannot steer the socket.
            var curlSamples = wrapped ? new[] { 28f } : new[] { 30f, 37f, 44f, 51f, 58f };
            var alongSamples = wrapped ? new[] { -.008f, 0f, .008f, .016f } : new[] { -.007f, 0f, .007f, .012f, .017f, .022f };
            var outwardSamples = wrapped ? new[] { -.008f, -.003f, .002f, .007f, .014f, .021f } : new[] { 0f, .004f, .008f, .012f, .016f };
            var forwardSamples = wrapped ? new[] { -.012f, -.004f, .004f, .012f, .020f } : new[] { 0f };
            var rolls = wrapped ? new[] { -44f, -24f, -8f, 8f, 24f, 44f } : new[] { 0f };
            foreach (float curl in curlSamples)
            {
                hand.Curl(curl, wrapped);
                var points = hand.Vertices();
                var handMesh = hand.Surface(points);
                foreach (float along in alongSamples)
                foreach (float outward in outwardSamples)
                foreach (float tilt in new[] { -8f, 0f, 8f })
                foreach (float ahead in forwardSamples)
                foreach (float roll in rolls)
                    Consider(points, handMesh, curl, along, outward, ahead, tilt, roll);
            }
            var coarse = best;
            var fineCurlSamples = wrapped ? curlSamples : new[] { coarse.curl - 3f, coarse.curl, coarse.curl + 3f };
            foreach (float curl in fineCurlSamples)
            {
                hand.Curl(curl, wrapped);
                var points = hand.Vertices();
                var handMesh = hand.Surface(points);
                foreach (float along in new[] { coarse.along - .0025f, coarse.along, coarse.along + .0025f })
                foreach (float outward in new[] { coarse.outward - .002f, coarse.outward, coarse.outward + .002f })
                foreach (float ahead in wrapped
                    ? new[] { coarse.ahead - .006f, coarse.ahead, coarse.ahead + .006f }
                    : new[] { -.004f, 0f, .004f, .008f })
                foreach (float tilt in new[] { coarse.tilt - 3f, coarse.tilt, coarse.tilt + 3f })
                foreach (float roll in wrapped ? new[] { coarse.roll - 5f, coarse.roll, coarse.roll + 5f } : new[] { 0f })
                    Consider(points, handMesh, curl, along, outward, ahead, tilt, roll);
            }
            hand.Curl(best.curl, wrapped);
            model.transform.rotation = Rotation(best.tilt, best.roll);
            model.transform.position += best.center - World(center);
            var fittedBody = source.Select(World).ToArray();
            if (wrapped)
            {
                var handle = contactBand.Select(World).ToArray();
                var offsets = new[,] {
                    { -12f, 0, 16f, 32f }, { -12f, 0, 20f, 40f }, { -12f, 0, 20f, 40f }
                };
                Contact ReadContact()
                {
                    var sampled = hand.Vertices();
                    var contact = MeasureCrossings(hand.Surface(sampled), fittedBody);
                    MeasureGaps(contact, sampled, fittedBody, false);
                    hand.MeasureHandlePenetration(contact, sampled, Penetration);
                    return contact;
                }
                float DigitScore(Contact contact, int digit) =>
                    contact.digitCrossings[digit] * 4f +
                    Mathf.Abs(contact.nearestDistalToRiserSurfaceMeters[digit] - .0025f) * 93000 +
                    contact.digitHandlePenetrationMeters[digit] * 380000;
                best.result = ReadContact();
                void SelectRotation(Transform joint, int digit, IEnumerable<Quaternion> candidates)
                {
                    var selected = joint.rotation;
                    foreach (var rotation in candidates)
                    {
                        joint.rotation = rotation;
                        var contact = ReadContact();
                        if (BlockedContacts(contact) <= BlockedContacts(best.result) &&
                            (BlockedContacts(contact) < BlockedContacts(best.result) || DigitScore(contact, digit) < DigitScore(best.result, digit)))
                        {
                            selected = rotation;
                            best.result = contact;
                        }
                    }
                    joint.rotation = selected;
                }
                for (int sweep = 0; sweep < 2; sweep++)
                {
                    for (int digit = 0; digit < 4; digit++)
                    {
                        for (int joint = 0; joint < 3; joint++)
                        {
                            var bone = hand.digits[digit, joint];
                            var start = bone.rotation;
                            var direction = hand.digits[digit, 1].position - hand.digits[digit, 0].position;
                            var hinge = Vector3.Cross(direction, hand.normal).normalized;
                            int jointIndex = joint;
                            SelectRotation(bone, digit, Enumerable.Range(0, offsets.GetLength(1))
                                .Select(i => Quaternion.AngleAxis(offsets[jointIndex, i] / (sweep + 1), hinge) * start));
                        }
                    }
                    // Oppose the thumb separately, using its pad and the exposed neck.
                    for (int joint = 0; joint < 3; joint++)
                    {
                        var (pad, surface) = hand.ThumbContact(hand.Vertices(), handle);
                        var bone = hand.digits[4, joint];
                        var start = bone.rotation;
                        var target = Vector3.MoveTowards(surface, pad, .0015f);
                        var goal = Quaternion.FromToRotation(pad - bone.position, target - bone.position) * start;
                        SelectRotation(bone, 4, Enumerable.Range(1, 7).Select(i => Quaternion.RotateTowards(start, goal, i * 4)));
                    }
                }
            }
            MeasureGaps(best.result, hand.Vertices(), fittedBody, true);
            return Report(baseline, best.result, best.outward, best.along, best.ahead, best.curl, best.tilt, best.roll, best.center);
        }

        static int[] SelectHandleComponent(Vector3[] vertices, int[] indices, float height)
        {
            // Weld exact position duplicates only for inspection, so UV seams do not
            // split a continuous component. The imported mesh is never rewritten.
            var incident = new Dictionary<Vector3, List<int>>();
            int seed = -1;
            float best = float.PositiveInfinity;
            for (int start = 0; start < indices.Length; start += 3)
            {
                for (int offset = 0; offset < 3; offset++)
                {
                    var a = vertices[indices[start + offset]];
                    var b = vertices[indices[start + (offset + 1) % 3]];
                    if (!incident.TryGetValue(a, out var faces))
                        incident.Add(a, faces = new List<int>());
                    faces.Add(start);
                    if (!TrySlice(a, b, height, out var point)) continue;
                    float radial = point.x * point.x + point.z * point.z;
                    if (radial >= best) continue;
                    best = radial;
                    seed = start;
                }
            }
            if (seed < 0) throw new InvalidDataException("The native bow has no central handle section.");
            var starts = new HashSet<int>();
            var pending = new Stack<int>();
            pending.Push(seed);
            while (pending.Count != 0)
            {
                int start = pending.Pop();
                if (!starts.Add(start)) continue;
                for (int offset = 0; offset < 3; offset++)
                    foreach (int neighbor in incident[vertices[indices[start + offset]]])
                        if (!starts.Contains(neighbor)) pending.Push(neighbor);
            }
            return starts.OrderBy(i => i).SelectMany(i => new[] { indices[i], indices[i + 1], indices[i + 2] }).ToArray();
        }

        static bool TrySlice(Vector3 a, Vector3 b, float height, out Vector3 point)
        {
            point = default;
            if ((a.y < height) == (b.y < height)) return false;
            point = Vector3.LerpUnclamped(a, b, (height - a.y) / (b.y - a.y));
            return true;
        }

        static (Vector3 a, Vector3 b)[] CrossSection(Vector3[] vertices, int[] indices, float height)
        {
            var segments = new List<(Vector3 a, Vector3 b)>();
            var hits = new Vector3[2];
            for (int start = 0; start < indices.Length; start += 3)
            {
                int count = 0;
                for (int edge = 0; edge < 3; edge++)
                    if (TrySlice(vertices[indices[start + edge]], vertices[indices[start + (edge + 1) % 3]], height, out var hit))
                        hits[count++] = hit;
                if (count == 2) segments.Add((hits[0], hits[1]));
            }
            return segments.ToArray();
        }

        static (Vector3 a, Vector3 b)[] ClosedSection(Vector3[] vertices, int[] indices, float height)
        {
            var segments = CrossSection(vertices, indices, height);
            var ends = segments.SelectMany(s => new[] { s.a, s.b }).GroupBy(v =>
                new Vector2Int(Mathf.RoundToInt(v.x * 100000), Mathf.RoundToInt(v.z * 100000)));
            return ends.All(group => group.Count() == 2) ? segments : Array.Empty<(Vector3 a, Vector3 b)>();
        }

        static Bounds SectionBounds(IEnumerable<Vector3> points)
        {
            using var iterator = points.GetEnumerator();
            if (!iterator.MoveNext()) return new Bounds();
            var bounds = new Bounds(iterator.Current, Vector3.zero);
            while (iterator.MoveNext()) bounds.Encapsulate(iterator.Current);
            return bounds;
        }

        static float SectionInteriorDepth(Vector3 point, (Vector3 a, Vector3 b)[] segments)
        {
            bool inside = false;
            float nearest = float.PositiveInfinity;
            var sample = new Vector2(point.x, point.z);
            foreach (var (a, b) in segments)
            {
                var start = new Vector2(a.x, a.z);
                var edge = new Vector2(b.x - a.x, b.z - a.z);
                if (edge.sqrMagnitude < 1e-12f) continue;
                float t = Mathf.Clamp01(Vector2.Dot(sample - start, edge) / edge.sqrMagnitude);
                nearest = Mathf.Min(nearest, Vector2.Distance(sample, start + edge * t));
                if ((a.z > point.z) != (b.z > point.z) && point.x < a.x + (point.z - a.z) * edge.x / edge.y)
                    inside = !inside;
            }
            return inside ? nearest : 0;
        }
    }
}
