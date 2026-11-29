using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Aetheria.PetArena.Presentation;
using UnityEditor;
using UnityEngine;

namespace Aetheria.Editor
{
    public static class PrivateDuelBuild
    {
        [Serializable] private sealed class Intake { public Actor[] actors; public ImageSource[] images; }
        [Serializable] private sealed class ImageSource { public string file, sha256; }
        [Serializable] private sealed class Actor { public string petId, displayName; public bool sourceFacesRight; public Pose[] clips; }
        [Serializable] private sealed class Pose { public string pose, skillId; public float fps; public int contactFrame; public bool impactOnOpponent; public string[] frames, impacts; }

        private const string Parent = "Assets/Aetheria/Resources";
        private const string Folder = Parent + "/PrivateDuelActors";

        public static void Linux()
        {
            string dir = Environment.GetEnvironmentVariable("AETHERIA_DUEL_ART");
            if (string.IsNullOrWhiteSpace(dir) || !Path.IsPathRooted(dir))
                throw new InvalidDataException("AETHERIA_DUEL_ART must identify the absolute private frame intake.");
            var intake = JsonUtility.FromJson<Intake>(File.ReadAllText(Path.Combine(dir, "duel-art.json")));
            if (intake?.actors?.Length != 2 || intake.actors.Select(a => a.petId).Distinct().Count() != 2)
                throw new InvalidDataException("Two distinct actor bindings are required.");
            if (Directory.Exists(Folder) || File.Exists(Folder + ".meta"))
                throw new IOException("The private staging directory is already in use.");
            AssetDatabase.CreateFolder(Parent, "PrivateDuelActors");
            try
            {
                var sprites = new Dictionary<string, Sprite>();
                foreach (var item in intake.images) sprites.Add(item.sha256, Import(dir, item));
                foreach (var actor in intake.actors)
                {
                    if (!Regex.IsMatch(actor.petId, @"^[a-z0-9][a-z0-9-]{1,79}$"))
                        throw new InvalidDataException("Invalid actor ID.");
                    foreach (var pose in actor.clips)
                        if ((pose.pose == "Normal" || pose.pose == "Skill") &&
                            (pose.impacts == null || pose.impacts.Length == 0 || (pose.pose == "Normal" && !pose.impactOnOpponent)))
                            throw new InvalidDataException("Missing authored attack effect for " + actor.petId + " " + (pose.skillId ?? pose.pose));
                    var clips = actor.clips.Select(p => new PrivateDuelActorArt.Clip(
                        (PrivateDuelPose)Enum.Parse(typeof(PrivateDuelPose), p.pose), p.skillId,
                        p.fps, p.contactFrame, p.frames.Select(f => sprites[f]).ToArray(),
                        p.impacts?.Select(f => sprites[f]).ToArray(), p.impactOnOpponent)).ToArray();
                    var binding = ScriptableObject.CreateInstance<PrivateDuelActorArt>();
                    binding.Configure(actor.petId, actor.displayName, actor.sourceFacesRight, clips);
                    AssetDatabase.CreateAsset(binding, Folder + "/" + actor.petId + ".asset");
                }
                AssetDatabase.SaveAssets();
                ProjectBuild.PrivateDuelLinux();
            }
            finally { AssetDatabase.DeleteAsset(Folder); }
        }

        private static Sprite Import(string dir, ImageSource entry)
        {
            var src = Path.GetFullPath(Path.Combine(dir, entry.file));
            var prefix = Path.GetFullPath(dir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            if (!src.StartsWith(prefix, StringComparison.Ordinal) || !Regex.IsMatch(entry.sha256, "^[a-f0-9]{64}$"))
                throw new InvalidDataException("Invalid source frame reference.");
            var path = Folder + "/" + entry.sha256 + ".png";
            var bytes = File.ReadAllBytes(src);
            using var sha = SHA256.Create();
            if (BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant() != entry.sha256)
                throw new InvalidDataException("Source frame hash changed: " + entry.file);
            File.WriteAllBytes(path, bytes);
            AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
            var texture = AssetImporter.GetAtPath(path) as TextureImporter ?? throw new IOException("Invalid sprite input.");
            texture.textureType = TextureImporterType.Sprite;
            texture.spriteImportMode = SpriteImportMode.Single;
            texture.alphaIsTransparency = true;
            texture.mipmapEnabled = false;
            texture.textureCompression = TextureImporterCompression.CompressedHQ;
            texture.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Sprite>(path) ?? throw new IOException("Sprite import failed.");
        }
    }
}
