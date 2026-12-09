using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using Aetheria.Icarus;
using Aetheria.PetArena.Presentation;
using Aetheria.PetArena.Vfx;
using UniVRM10;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;
using Cue = Aetheria.Icarus.IcarusFirstPlayableActor.ActionCue;

namespace Aetheria.Editor
{
    // This build uses the maintained arena scene and only substitutes the Icarus
    // presentation. Its provider files and scene are staged temporarily for BuildPipeline.
    public static class IcarusFirstPlayableBuild
    {
        const string Body = "Assets/Aetheria/ArtStudies/Icarus/Source/Icarus.vrm";
        const string BodyHash = "f1d2b65daca064e5e04af5c12235b5ea2bc6cb6a246399ec621723c575e0286a";
        const string WingsHash = "aecab581674c6ff7f788e1abebbba4e4bc3b3d570e5f41c0f4064634b4c0bbb1";
        const string BowHash = "663f63a3dc4948ae94f1a4e12e37db2339468c817ffbe7339ac433b695c01572";
        const string ExpandedWings = "633440588129f67dac15147b7dfdde9bc29506d11ee1f1f5c456486a7f84812e";
        const string ExpandedBow = "c0649c387d03e862149f702c7f6d3f8018cd234bf05be5f283084e942dc76823";
        const string WardenHash = "c09a5ca0ea986d306fec987387dc5f84ea83d08f6de281d640dc37ed872dc347";
        const string WalkHash = "50b27c7363ff844ccb0b71373794326583a601128e90f14de0c3df7bfefe9161";

        [Serializable]
        sealed class AssemblyRecord
        {
            public string revision, bodySha256 = BodyHash, wingNativeSha256 = WingsHash, bowNativeSha256 = BowHash;
            public string wingImportedSha256 = ExpandedWings, bowImportedSha256 = ExpandedBow, motionSha256 = WalkHash;
            public string executableSha256, dataPackageSha256, unity, wingAnchor, bowAnchor;
            public string privateBowProfileSha256;
            public IcarusBowGripFit.Evidence gripFit;
            public IcarusRigidWingPose.Evidence wingArticulation;
            public string privateCinderWardenSha256 = WardenHash;
            public string privateCinderScoreSha256, privateSolarArrowSha256, privateUltimatePhoenixSha256;
            public bool privatePlazaCompanion;
            public IcarusFirstPlayablePerformance.ClipEvidence[] actionClipEvidence;
            public string[] bodyClips, outstandingCombatClips, limitations;
            public double buildSeconds;
        }

        public static void Linux()
        {
            if (!Application.isBatchMode) throw new InvalidOperationException("Use a dedicated batch Editor.");
            string target = RequireAbsolute("AETHERIA_ICARUS_PLAYER_OUTPUT");
            string intake = RequireAbsolute("AETHERIA_ICARUS_ACCESSORY_INTAKE");
            string walk = RequireAbsolute("AETHERIA_ICARUS_REVIEW_MOTION");
            string warden = RequireAbsolute("AETHERIA_ICARUS_CINDER_WARDEN");
            const string scorePathVariable = "AETHERIA_ICARUS_CINDER_SCORE";
            const string scoreHashVariable = "AETHERIA_ICARUS_CINDER_SCORE_SHA256";
            string score = Environment.GetEnvironmentVariable(scorePathVariable);
            string scoreHash = Environment.GetEnvironmentVariable(scoreHashVariable);
            if (!string.IsNullOrEmpty(score) || !string.IsNullOrEmpty(scoreHash))
            {
                score = RequireAbsolute(scorePathVariable);
                if (!System.Text.RegularExpressions.Regex.IsMatch(scoreHash ?? "", "^[0-9a-f]{64}$"))
                    throw new ArgumentException("Provide the verified SHA-256 in " + scoreHashVariable);
                RequireHash(score, scoreHash);
            }
            var arrowArtwork = OptionalShotPng("AETHERIA_ICARUS_SOLAR_ARROW", out var arrowHash);
            var phoenixArtwork = OptionalShotPng("AETHERIA_ICARUS_ULTIMATE_PHOENIX", out var phoenixHash);
            if (phoenixArtwork != null && arrowArtwork == null)
                throw new ArgumentException("The Ultimate phoenix also requires the solar arrow PNG for its nock.");
            string revision = Environment.GetEnvironmentVariable("AETHERIA_ICARUS_BUILD_REVISION");
            if (!System.Text.RegularExpressions.Regex.IsMatch(revision ?? "", "^[0-9a-f]{40}$"))
                throw new ArgumentException("Provide the full source revision.");
            if (Directory.Exists(target) || File.Exists(target))
                throw new IOException("Choose a new output directory for the private player.");
            var presentation = Asset<GameObject>(ArenaAudioAssetBuilder.PrefabPath);
            var arenaAudio = presentation.GetComponent<ArenaAudioDirector>();
            if (arenaAudio == null || arenaAudio.Mixer == null || arenaAudio.Library == null ||
                presentation.GetComponent<ArenaVfxDirector>() == null ||
                presentation.GetComponent<ArenaPresentationBridge>() == null)
                throw new InvalidDataException("Reimport the arena presentation prefab, scripts, mixer and library before building.");
            foreach (var cue in new[] { ArenaAudioCue.TileMatch, ArenaAudioCue.Impact, ArenaAudioCue.BossWarning })
                if (!arenaAudio.Library.TryGetCue(cue, out var assignedCue, out _, out _) || assignedCue == null)
                    throw new InvalidDataException("The private arena is missing its assigned sound for " + cue);
            RequireHash(AbsoluteAsset(Body), BodyHash);
            RequireHash(Path.Combine(intake, "wings-tripo-surface.glb"), WingsHash);
            RequireHash(Path.Combine(intake, "bow-tripo-surface.glb"), BowHash);
            RequireHash(walk, WalkHash);
            RequireHash(warden, WardenHash);
            ProjectBuild.Prepare();

            string leaf = "PrivateIcarusBuild-" + Guid.NewGuid().ToString("N");
            string staging = "Assets/" + leaf;
            string privateScene = staging + "/PetArenaPve.unity";
            AssetDatabase.CreateFolder("Assets", leaf);
            try
            {
                if (!AssetDatabase.CopyAsset(PetArenaMvpSceneBuilder.ScenePath, privateScene))
                    throw new IOException("Could not stage the maintained arena scene.");
                var scene = EditorSceneManager.OpenScene(privateScene);
                var controller = scene.GetRootGameObjects().SelectMany(root =>
                    root.GetComponentsInChildren<PetArenaMvpController>(true)).Single();
                if (controller == null) throw new InvalidDataException("The maintained arena scene has no arena controller.");
                // Resolve the project MonoScript before AddComponent can create a transient script.
                const string actorPath = "Assets/Aetheria/ArtStudies/Icarus/Presentation/IcarusFirstPlayableActor.cs";
                var actorScript = Asset<MonoScript>(actorPath);
                if (actorScript.GetClass() != typeof(IcarusFirstPlayableActor))
                {
                    AssetDatabase.ImportAsset(actorPath, ImportAssetOptions.ForceSynchronousImport | ImportAssetOptions.ForceUpdate);
                    actorScript = Asset<MonoScript>(actorPath);
                }
                if (actorScript.GetClass() != typeof(IcarusFirstPlayableActor))
                    throw new InvalidDataException("Unity could not resolve the project MonoScript for Icarus at " + actorPath);
                var actor = new GameObject("Icarus").AddComponent<IcarusFirstPlayableActor>();
                if (MonoScript.FromMonoBehaviour(actor) != actorScript)
                    throw new InvalidDataException("The private Icarus actor has a transient script reference.");
                actor.transform.SetParent(controller.transform, false);
                actor.transform.localPosition = new Vector3(2.8f, .05f, 2.95f);
                var body = Instantiate(Body, actor.transform);
                body.transform.localRotation = Quaternion.Euler(0, 180, 0);
                var vrm = body.GetComponentsInChildren<Vrm10Instance>(true).Single();
                var animator = body.GetComponentsInChildren<Animator>(true).Single();
                var human = animator.avatar;
                if (human == null || !human.isValid || !human.isHuman)
                    throw new InvalidDataException("The source VRM must retain its valid mapped avatar.");
                var generic = Asset<Avatar>("Assets/Aetheria/ArtStudies/Icarus/Modular/IcarusReviewAvatar.asset");
                vrm.UpdateType = Vrm10Instance.UpdateTypes.None;
                animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
                animator.applyRootMotion = false;
                animator.avatar = generic;
                Transform Bone(HumanBodyBones kind) => vrm.TryGetBoneTransform(kind, out var joint) ? joint
                    : throw new InvalidDataException("Missing imported mapped joint " + kind);

                var wingPath = Stage(Path.Combine(intake, "wings-decoded.glb"), ExpandedWings, staging + "/Wings.glb");
                var bowPath = Stage(Path.Combine(intake, "bow-decoded.glb"), ExpandedBow, staging + "/Bow.glb");
                var walkPath = Stage(walk, WalkHash, staging + "/Walk.vrma");
                var wardenPath = Stage(warden, WardenHash, staging + "/CinderWarden.glb");
                controller.InstallPrivateCinderWarden(Asset<GameObject>(wardenPath),
                    AssetDatabase.LoadAllAssetsAtPath(wardenPath).OfType<AnimationClip>().ToArray());
                if (!string.IsNullOrEmpty(score))
                {
                    var extension = Path.GetExtension(score).ToLowerInvariant();
                    if (extension != ".wav" && extension != ".ogg" && extension != ".mp3")
                        throw new InvalidDataException("The private Cinder score must be a WAV, OGG, or MP3 audio file.");
                    var clip = Asset<AudioClip>(Stage(score, scoreHash, staging + "/CinderBossScore" + extension));
                    if (clip.samples <= 0) throw new InvalidDataException("The imported Cinder score is empty.");
                    controller.InstallPrivateCinderScore(clip);
                }
                var wing = Instantiate(wingPath, Bone(HumanBodyBones.UpperChest));
                wing.transform.rotation = body.transform.rotation * Quaternion.Euler(0, 180, 0);
                var wingMount = wing.GetComponentsInChildren<Transform>(true).Single(joint => joint.name == "tripo_part_56");
                var chest = Bone(HumanBodyBones.UpperChest);
                wing.transform.position += chest.position - body.transform.forward * .10f - wingMount.position;
                var hand = Bone(HumanBodyBones.RightHand);
                var bow = Instantiate(bowPath, hand);
                var nativeWingMaterial = MatchAccessoryColor(wing, "Material_WingSurface", staging, 1.09f);
                var nativeBowMaterial = MatchAccessoryColor(bow, "Material_BowBody", staging, 1.14f);
                var source = Instantiate(walkPath, actor.transform);
                AnimationClip walkClip;
                try
                {
                    var motion = source.GetComponentInChildren<Animation>(true)?.clip;
                    if (motion == null || motion.length <= 0) throw new InvalidDataException("The approved walk failed to import.");
                    var joints = Enumerable.Range(0, (int)HumanBodyBones.LastBone)
                        .Select(value => vrm.TryGetBoneTransform((HumanBodyBones)value, out var joint) ? joint : null)
                        .Where(joint => joint != null).ToArray();
                    walkClip = IcarusCharakuruMotionReview.BakeMotion(motion,
                        source.GetComponentInChildren<Animator>(true), animator, human, generic, joints, Bone(HumanBodyBones.Hips));
                }
                finally { Object.DestroyImmediate(source); }

                var idle = IcarusBodyPerformance.BakeIdle(animator, vrm);
                idle.SampleAnimation(animator.gameObject, 0f);
                var armJoints = Enumerable.Range((int)HumanBodyBones.RightThumbProximal, 15)
                    .Select(index => Bone((HumanBodyBones)index))
                    .Prepend(hand).Prepend(Bone(HumanBodyBones.RightLowerArm)).ToArray();
                var unarmedHand = armJoints.ToDictionary(joint => joint, joint => joint.localRotation);
                var heldIdle = Object.Instantiate(idle);
                var heldWalk = Object.Instantiate(walkClip);
                var nativeBowBody = bow.GetComponentsInChildren<Renderer>(true).Single(surface => surface.name == "BowBody");
                var originalBowMesh = nativeBowBody is SkinnedMeshRenderer bowSkin ? bowSkin.sharedMesh :
                    nativeBowBody.GetComponent<MeshFilter>().sharedMesh;
                var grip = IcarusBowGripFit.FitPlayable(bow, vrm, animator, heldIdle, heldWalk);
                // The decoded native GLB and Unity mesh share vertex order. Persist the
                // fitted X offsets to reproduce this exact copy with its original texture.
                var importedPoints = originalBowMesh.vertices;
                var stagedPoints = nativeBowBody.GetComponent<MeshFilter>().sharedMesh.vertices;
                byte[] profile;
                using (var stream = new MemoryStream())
                {
                    using (var writer = new BinaryWriter(stream, System.Text.Encoding.UTF8, true))
                        for (int i = 0; i < stagedPoints.Length; i++)
                        {
                            var delta = nativeBowBody.transform.TransformVector(stagedPoints[i] - importedPoints[i]);
                            writer.Write(bow.transform.InverseTransformVector(delta).x);
                        }
                    profile = stream.ToArray();
                }
                foreach (var clip in new[] { heldIdle, heldWalk })
                {
                    foreach (var joint in armJoints)
                    {
                        var path = AnimationUtility.CalculateTransformPath(joint, animator.transform);
                        var rotation = joint.localRotation;
                        for (var axis = 0; axis < 4; axis++)
                            clip.SetCurve(path, typeof(Transform), "m_LocalRotation." + "xyzw"[axis],
                                AnimationCurve.Constant(0, clip.length, rotation[axis]));
                    }
                    clip.EnsureQuaternionContinuity();
                }
                // Gallery retains the original fitted pose as a separate persisted asset.
                AssetDatabase.CreateAsset(heldIdle, staging + "/GalleryArmedIdle.anim");
                var battleIdle = IcarusBodyPerformance.BakeBattleIdle(animator, vrm, heldIdle);
                var actionClips = IcarusFirstPlayablePerformance.Bake(animator, vrm, battleIdle, heldWalk, bow, unarmedHand, out var actionFacts);
                animator.runtimeAnimatorController = CreateAnimator(staging, idle, walkClip, battleIdle, heldWalk, actionClips);
                idle.SampleAnimation(animator.gameObject, 0);
                var audio = actor.gameObject.AddComponent<AudioSource>();
                audio.playOnAwake = false;
                audio.volume = .78f;
                var bindings = new[] {
                    Binding("body", BodyHash, BodyHash, body),
                    Binding("wings", ExpandedWings, WingsHash, wing, nativeWingMaterial),
                    Binding("bow", ExpandedBow, BowHash, bow, nativeBowMaterial)
                };
                RequireImportedVisuals("body", Asset<GameObject>(Body), 101991);
                RequireImportedVisuals("wings", wing, 17782);
                var wingPose = new IcarusRigidWingPose(wing.GetComponentsInChildren<SkinnedMeshRenderer>(true).Single(),
                    out var wingFacts);
                RequireImportedVisuals("bow", bow, 4989);
                wing.SetActive(false);
                actor.Bind(animator, vrm, audio, bindings, revision, body.transform,
                    Enum.GetValues(typeof(Cue)).Cast<Cue>().Select(cue => actionClips[cue]).ToArray(), wingPose, idle, heldIdle, originalBowMesh);
                actor.SetBowEquipped(false);
                if (arrowArtwork != null)
                {
                    var arrowMaterial = StageShotMaterial(arrowArtwork, arrowHash, staging + "/SolarArrow");
                    var phoenixMaterial = phoenixArtwork == null ? null :
                        StageShotMaterial(phoenixArtwork, phoenixHash, staging + "/UltimatePhoenix");
                    BindSolarArrow(actor, bow, arrowMaterial, phoenixMaterial);
                }
                controller.InstallPrivateIcarus(actor);
                StagePlazaCompanion(staging, actor);
                if (actor.gameObject.scene != scene)
                    throw new InvalidDataException("Icarus was assembled outside the private arena scene.");
                EditorSceneManager.MarkSceneDirty(scene);
                if (!EditorSceneManager.SaveScene(scene))
                    throw new IOException("Could not save the private maintained arena assembly.");
                var reopened = EditorSceneManager.OpenScene(privateScene);
                var stagedActor = reopened.GetRootGameObjects().SelectMany(root =>
                    root.GetComponentsInChildren<IcarusFirstPlayableActor>(true)).SingleOrDefault();
                if (!stagedActor || !stagedActor.gameObject.activeInHierarchy)
                    throw new InvalidDataException($"Private scene {reopened.path} has no active native actor " +
                        $"(serialized actor: {stagedActor}, roots: {string.Join(", ", reopened.GetRootGameObjects().Select(root => root.name))}).");
                if (phoenixArtwork != null && !stagedActor.HasPrivateUltimatePhoenix)
                    throw new InvalidDataException("The saved private scene lost the authorized Ultimate phoenix.");
                var executable = Path.Combine(target, "Aetheria");
                var scenes = new[] { privateScene }.Concat(ProjectScenes.PlayerScenes.Where(
                    path => path != PetArenaMvpSceneBuilder.ScenePath)).ToArray();
                var report = ProjectBuild.Build(BuildTarget.StandaloneLinux64, executable, scenes);
                var profilePath = Path.Combine(target, "bow-rear-profile.f32");
                File.WriteAllBytes(profilePath, profile);
                var record = new AssemblyRecord {
                    privateBowProfileSha256 = Hash(profilePath),
                    privateCinderScoreSha256 = scoreHash, privateSolarArrowSha256 = arrowHash,
                    privateUltimatePhoenixSha256 = phoenixHash,
                    privatePlazaCompanion = true,
                    revision = revision, executableSha256 = Hash(executable), unity = Application.unityVersion,
                    dataPackageSha256 = IcarusFirstPlayableActor.DataPackageHash(Path.Combine(target, "Aetheria_Data")),
                    wingAnchor = "UpperChest / tripo_part_56 / unscaled provider mesh",
                    bowAnchor = "RightHand / opening behind central ruby / BowHandleContact",
                    gripFit = grip, wingArticulation = wingFacts,
                    bodyClips = new[] {"private idle/breathing", "Charakuru retargeted walk"},
                    actionClipEvidence = actionFacts,
                    outstandingCombatClips = new[] {"The remaining canonical action set and final owner qualification"},
                    limitations = new[] {"Attachment contact and visual owner review open",
                        "Private keyed candidate with native bowstring morph and rigid side-wing articulation",
                        "Extreme wing fold, individual feather control and facial geometry remain open",
                        "Offline practice uses the existing local training reducer",
                        "Functional solo uses the existing committed receipt path"},
                    buildSeconds = report.summary.totalTime.TotalSeconds
                };
                File.WriteAllText(Path.Combine(target, "assembly.json"), JsonUtility.ToJson(record, true));
            }
            finally
            {
                EditorSceneManager.OpenScene(PetArenaMvpSceneBuilder.ScenePath);
                AssetDatabase.DeleteAsset(staging);
            }
        }

        static void RequireImportedVisuals(string id, GameObject root, int expectedTriangles)
        {
            var renderers = root.GetComponentsInChildren<Renderer>(true);
            var meshes = root.GetComponentsInChildren<MeshFilter>(true).Select(filter => filter.sharedMesh)
                .Concat(root.GetComponentsInChildren<SkinnedMeshRenderer>(true).Select(skin => skin.sharedMesh)).ToArray();
            if (renderers.Length == 0 || meshes.Length == 0 || meshes.Any(mesh => mesh == null) ||
                renderers.SelectMany(renderer => renderer.sharedMaterials).Any(
                    material => material == null || material.shader == null || material.mainTexture == null))
                throw new InvalidDataException("Missing mesh, shader or base color during actual import: " + id);
            int triangles = meshes.Sum(mesh => Enumerable.Range(0, mesh.subMeshCount)
                .Where(index => mesh.GetTopology(index) == MeshTopology.Triangles)
                .Sum(index => (int)mesh.GetIndexCount(index) / 3));
            if (meshes.Any(mesh => !mesh.HasVertexAttribute(VertexAttribute.Normal) ||
                !mesh.HasVertexAttribute(VertexAttribute.TexCoord0)))
                throw new InvalidDataException("Import lost native normals or UV coordinates for " + id);
            if (id == "wings" && root.GetComponentsInChildren<SkinnedMeshRenderer>(true).Single().bones.Length != 104 ||
                id == "bow" && meshes.Sum(mesh => mesh.blendShapeCount) != 1)
                throw new InvalidDataException("Import lost native rig data for " + id);
            if (triangles != expectedTriangles)
                throw new InvalidDataException($"Import changed the approved topology for {id}: {triangles} triangles");
            var dimensions = renderers.SelectMany(renderer => renderer.sharedMaterials)
                .Select(material => material.mainTexture).Distinct()
                .Select(texture => (texture.width, texture.height)).OrderByDescending(size => size.width).ToArray();
            var expected = id switch {
                "body" => Enumerable.Repeat((4096, 4096), 5).ToArray(),
                "wings" => new[] {(4096, 4096)},
                "bow" => new[] {(4096, 4096), (512, 512)},
                _ => throw new InvalidDataException("Unexpected asset role " + id)
            };
            if (!dimensions.SequenceEqual(expected))
                throw new InvalidDataException("Imported texture dimensions differ from the native payload for " + id +
                    ": " + string.Join(", ", dimensions));
        }

        static IcarusFirstPlayableActor.AssetBinding Binding(string id, string digest, string native, GameObject root, Material nativeMaterial = null) =>
            new IcarusFirstPlayableActor.AssetBinding { id = id, sha256 = digest, nativeSha256 = native, root = root, nativeMaterial = nativeMaterial };

        static AnimatorController CreateAnimator(string staging, AnimationClip idle, AnimationClip walk,
            AnimationClip heldIdle, AnimationClip heldWalk, Dictionary<Cue, AnimationClip> actions)
        {
            foreach (var (clip, name) in new[] { (idle, "Idle"), (walk, "Walk"), (heldIdle, "ArmedIdle"), (heldWalk, "ArmedWalk") })
            {
                var settings = AnimationUtility.GetAnimationClipSettings(clip);
                settings.loopTime = true;
                AnimationUtility.SetAnimationClipSettings(clip, settings);
                AssetDatabase.CreateAsset(clip, staging + "/" + name + ".anim");
            }
            var controller = AnimatorController.CreateAnimatorControllerAtPath(staging + "/Locomotion.controller");
            controller.AddParameter("Walking", AnimatorControllerParameterType.Bool);
            controller.AddParameter(IcarusFirstPlayableActor.BowEquippedParameter, AnimatorControllerParameterType.Float);
            BlendTree EquipmentMotion(string label, Motion unarmed, Motion equipped)
            {
                var tree = new BlendTree { name = label, blendType = BlendTreeType.Simple1D,
                    blendParameter = IcarusFirstPlayableActor.BowEquippedParameter, useAutomaticThresholds = false };
                AssetDatabase.AddObjectToAsset(tree, controller);
                tree.AddChild(unarmed, 0f);
                tree.AddChild(equipped, 1f);
                return tree;
            }
            var machine = controller.layers[0].stateMachine;
            var idleState = machine.AddState("Idle");
            idleState.motion = EquipmentMotion("Idle equipment poses", idle, heldIdle);
            machine.defaultState = idleState;
            var walkState = machine.AddState("Walk");
            walkState.motion = EquipmentMotion("Walk equipment poses", walk, heldWalk);
            void Connect(AnimatorState from, AnimatorState to, AnimatorConditionMode condition)
            {
                var change = from.AddTransition(to);
                change.duration = .22f;
                change.hasFixedDuration = true;
                change.hasExitTime = false;
                change.AddCondition(condition, 0, "Walking");
            }
            Connect(idleState, walkState, AnimatorConditionMode.If);
            Connect(walkState, idleState, AnimatorConditionMode.IfNot);
            foreach (var (cue, clip) in actions)
            {
                AssetDatabase.CreateAsset(clip, staging + "/" + cue + ".anim");
                var action = machine.AddState(cue.ToString());
                action.motion = clip;
                var recover = action.AddTransition(idleState);
                recover.hasExitTime = true;
                recover.exitTime = .98f;
                recover.hasFixedDuration = true;
                recover.duration = .14f;
            }
            return controller;
        }

        // The provider atlas already contains painted shading. Keep its local color readable
        // in shadow while retaining directional highlights from the scene's URP lighting.
        static Material MatchAccessoryColor(GameObject root, string materialName, string staging, float midtoneLift)
        {
            var renderers = root.GetComponentsInChildren<Renderer>(true);
            var source = renderers.SelectMany(renderer => renderer.sharedMaterials)
                .Distinct().Single(material => material.name == materialName);
            var texture = source.GetTexture("_BaseMap");
            if (!texture) throw new InvalidDataException("Missing native URP color map on " + materialName);
            var material = new Material(Asset<Shader>(
                "Assets/Aetheria/ArtStudies/Icarus/NativeAccessoryColor.shader")) { name = source.name };
            material.mainTexture = texture;
            material.mainTextureScale = source.GetTextureScale("_BaseMap");
            material.mainTextureOffset = source.GetTextureOffset("_BaseMap");
            material.SetFloat("_MidtoneLift", midtoneLift);
            AssetDatabase.CreateAsset(material, staging + "/" + materialName + ".mat");
            foreach (var renderer in renderers)
                renderer.sharedMaterials = renderer.sharedMaterials.Select(slot => slot == source ? material : slot).ToArray();
            return source;
        }

        static void StagePlazaCompanion(string staging, IcarusFirstPlayableActor actor)
        {
            AssetDatabase.CreateFolder(staging, "Resources");
            var resources = staging + "/Resources";
            AssetDatabase.CreateFolder(resources, "PrivateIcarus");
            var source = Object.Instantiate(actor.gameObject);
            try
            {
                source.name = "Icarus Plaza Companion";
                source.SetActive(false);
                source.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
                source.GetComponent<IcarusFirstPlayableActor>().MarkPrivatePlazaCompanion();
                var path = resources + "/PrivateIcarus/PlazaCompanion.prefab";
                var prefab = PrefabUtility.SaveAsPrefabAsset(source, path);
                if (prefab == null || prefab.activeSelf)
                    throw new InvalidDataException("Could not serialize the dormant private Plaza companion.");
            }
            finally { Object.DestroyImmediate(source); }
        }

        static string OptionalShotPng(string variable, out string digest)
        {
            var source = Environment.GetEnvironmentVariable(variable);
            digest = Environment.GetEnvironmentVariable(variable + "_SHA256");
            if (string.IsNullOrEmpty(source) && string.IsNullOrEmpty(digest)) return null;
            source = RequireAbsolute(variable);
            if (!System.Text.RegularExpressions.Regex.IsMatch(digest ?? "", "^[0-9a-f]{64}$") ||
                !string.Equals(Path.GetExtension(source), ".png", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Provide the PNG and its verified SHA-256 in " + variable);
            RequireHash(source, digest);
            using var png = new BinaryReader(File.OpenRead(source));
            if (!png.ReadBytes(8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }))
                throw new InvalidDataException("Invalid PNG signature for " + variable);
            return source;
        }

        static Material StageShotMaterial(string source, string digest, string asset)
        {
            var path = Stage(source, digest, asset + ".png");
            if (AssetImporter.GetAtPath(path) is not TextureImporter importer)
                throw new InvalidDataException("Could not import projectile artwork as a texture: " + path);
            importer.isReadable = true;
            importer.npotScale = TextureImporterNPOTScale.None;
            importer.maxTextureSize = 8192;
            importer.wrapMode = TextureWrapMode.Clamp;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.SaveAndReimport();
            var texture = Asset<Texture2D>(path);
            importer.GetSourceTextureWidthAndHeight(out var sourceWidth, out var sourceHeight);
            if (texture.width != sourceWidth || texture.height != sourceHeight)
                throw new InvalidDataException("Projectile import changed the artwork resolution: " + path);
            var pixels = texture.GetPixels32();
            var transparent = pixels.Any(pixel => pixel.a < 16);
            int minX = texture.width, minY = texture.height, maxX = -1, maxY = -1;
            for (var index = 0; index < pixels.Length; index++)
            {
                var color = pixels[index];
                if (transparent ? color.a < 16 : Mathf.Max(color.r, Mathf.Max(color.g, color.b)) < 32) continue;
                var x = index % texture.width;
                var y = index / texture.width;
                minX = Mathf.Min(minX, x);
                minY = Mathf.Min(minY, y);
                maxX = Mathf.Max(maxX, x);
                maxY = Mathf.Max(maxY, y);
            }
            int width = maxX - minX + 1, height = maxY - minY + 1;
            if (width <= 0 || height <= 0 || width <= height)
                throw new InvalidDataException("Projectile artwork needs a visible horizontal shot on transparency or black: " + path);
            var textureWidth = texture.width;
            var textureHeight = texture.height;
            importer.isReadable = false;
            importer.SaveAndReimport();
            var shader = Asset<Shader>("Assets/Aetheria/ArtStudies/Icarus/PrivateSolarArrow.shader");
            var material = new Material(shader) { name = Path.GetFileName(asset) };
            material.SetTexture("_BaseMap", Asset<Texture2D>(path));
            material.SetVector("_Crop", new Vector4((float)minX / textureWidth, (float)minY / textureHeight,
                (float)width / textureWidth, (float)height / textureHeight));
            material.SetFloat("_MaskBlack", transparent ? 0 : 1);
            material.SetFloat("_Aspect", (float)height / width);
            AssetDatabase.CreateAsset(material, asset + ".mat");
            return material;
        }

        static void BindSolarArrow(IcarusFirstPlayableActor actor, GameObject bow, Material arrow, Material phoenix)
        {
            var stringRenderer = bow.GetComponentsInChildren<SkinnedMeshRenderer>(true)
                .Single(renderer => renderer.name == "BowString" && renderer.sharedMesh.blendShapeCount == 1);
            var rest = stringRenderer.sharedMesh.vertices;
            var deltas = new Vector3[rest.Length];
            stringRenderer.sharedMesh.GetBlendShapeFrameVertices(0, 0, deltas, null, null);
            var peak = deltas.Max(delta => delta.magnitude);
            var nock = Enumerable.Range(0, rest.Length).Where(index => deltas[index].magnitude >= peak * .97f).ToArray();
            var drawWeight = stringRenderer.sharedMesh.GetBlendShapeFrameWeight(0, 0);
            if (peak <= .0001f || nock.Length == 0 || drawWeight <= 0)
                throw new InvalidDataException("The native bowstring has no measured nock.");
            var effect = actor.gameObject.AddComponent<IcarusPrivateArrow>();
            effect.Bind(arrow, stringRenderer, nock.Aggregate(Vector3.zero, (sum, index) => sum + rest[index]) / nock.Length,
                nock.Aggregate(Vector3.zero, (sum, index) => sum + deltas[index]) / nock.Length, drawWeight, phoenix);
            actor.BindPrivateArrow(effect);
        }

        static string RequireAbsolute(string variable)
        {
            var value = Environment.GetEnvironmentVariable(variable);
            return Path.IsPathFullyQualified(value ?? "") ? value
                : throw new ArgumentException("Provide an absolute " + variable + " path.");
        }

        static string Stage(string input, string digest, string asset)
        {
            RequireHash(input, digest);
            File.Copy(input, AbsoluteAsset(asset));
            if (asset.EndsWith(".glb", StringComparison.Ordinal))
            {
                var meta = File.ReadAllText(AbsoluteAsset(
                    "Assets/Aetheria/ArtStudies/Icarus/Modular/Accessories/Icarus_Wings.glb.meta"));
                File.WriteAllText(AbsoluteAsset(asset) + ".meta", meta.Replace("807cc93ca14cb4bbd99c4647451586f1",
                    Guid.NewGuid().ToString("N")));
            }
            AssetDatabase.ImportAsset(asset, ImportAssetOptions.ForceSynchronousImport | ImportAssetOptions.ForceUpdate);
            RequireHash(AbsoluteAsset(asset), digest);
            return asset;
        }

        static T Asset<T>(string path) where T : Object
        {
            var asset = AssetDatabase.LoadAssetAtPath<T>(path);
            if (asset == null) throw new InvalidDataException("Asset import failed for " + path);
            return asset;
        }

        static GameObject Instantiate(string path, Transform parent) =>
            (GameObject)PrefabUtility.InstantiatePrefab(Asset<GameObject>(path), parent);

        static string AbsoluteAsset(string asset) => Path.Combine(Application.dataPath, asset.Substring("Assets/".Length));

        static void RequireHash(string path, string expected)
        {
            if (!File.Exists(path) || Hash(path) != expected) throw new InvalidDataException("Missing or changed source " + path);
        }

        static string Hash(string path)
        {
            using var sha = SHA256.Create();
            using var file = File.OpenRead(path);
            return BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
        }
    }
}
