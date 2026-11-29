using System;
using System.Collections.Generic;
using System.IO;
using Aetheria.PetArena.Infrastructure;
using Aetheria.World.Presentation;
using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    // Only display preferences and the public Plaza identity cross the two private profiles.
    [Serializable]
    internal sealed class AlphaPlayerPresentation
    {
        internal const string SpeedPreference = "aetheria.campaign.jewel_feedback_speed";
        private static readonly string[] Palettes = { "fern", "amber", "indigo", "rose", "cloud", "cocoa", "mint", "plum" };
        internal static IReadOnlyList<string> AvatarPalettes { get; } = Array.AsReadOnly(Palettes);
        private static readonly Sprite[] Faces = new Sprite[8];
        private static AlphaPlayerPresentation current;
        internal static AlphaPlayerPresentation Current => current ??= Load();
        private static string FilePath => Environment.GetEnvironmentVariable("AETHERIA_ALPHA_PRESENTATION_FILE");

        public int version = 1;
        public float volume = 1;
        public bool muted, reducedMotion;
        public bool effects = true;
        public int speed = 1;
        public string displayName, avatarKey, language;

        private static AlphaPlayerPresentation Load()
        {
            var path = FilePath;
            if (!string.IsNullOrEmpty(path) && Path.IsPathFullyQualified(path) && File.Exists(path))
            {
                try
                {
                    var saved = JsonUtility.FromJson<AlphaPlayerPresentation>(File.ReadAllText(path));
                    if (saved?.version == 1) return saved;
                }
                catch (Exception e) when (e is IOException || e is ArgumentException || e is UnauthorizedAccessException)
                { Debug.LogWarning("Could not read local presentation preferences."); }
            }
            return new AlphaPlayerPresentation {
                volume = PlayerPrefs.GetFloat("aetheria.alpha.volume", PlayerPrefs.GetFloat("aetheria.private-duel.audio.volume", 1)),
                muted = PlayerPrefs.GetInt("aetheria.private-duel.audio.mute", 0) != 0,
                reducedMotion = PlayerPrefs.GetInt("aetheria.alpha.reduced-motion", 0) != 0,
                speed = PlayerPrefs.GetInt(SpeedPreference, 1),
                language = PlayerPrefs.GetString("aetheria.campaign.language", "en")
            };
        }

        internal void Apply()
        {
            AudioListener.volume = muted ? 0 : Mathf.Clamp01(volume);
            WorldPresentationSettings.ReducedMotion = reducedMotion;
        }

        internal void Remember(Wave1PlayerProfile profile)
        {
            if (profile == null || string.IsNullOrWhiteSpace(profile.displayName)) return;
            if (displayName == profile.displayName && avatarKey == profile.avatarKey) return;
            displayName = profile.displayName;
            avatarKey = profile.avatarKey;
            Save();
        }

        internal void Save()
        {
            Apply();
            var path = FilePath;
            if (string.IsNullOrEmpty(path) || !Path.IsPathFullyQualified(path)) return;
            var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.WriteAllText(temp, JsonUtility.ToJson(this));
                if (File.Exists(path)) File.Replace(temp, path, null);
                else File.Move(temp, path);
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException)
            { Debug.LogWarning("Could not save local presentation preferences."); }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }

        // Idle head frames from the existing project-owned starter-v1 casual avatar atlas.
        internal Sprite Portrait() => Portrait(avatarKey);

        internal static Sprite Portrait(string palette)
        {
            var index = Array.IndexOf(Palettes, palette);
            if (index < 0) return null;
            if (Faces[index] == null)
            {
                var atlas = Resources.Load<Texture2D>("TamerPalettes");
                if (atlas == null) return null;
                Faces[index] = Sprite.Create(atlas, new Rect(index * 32, 0, 32, 32), new Vector2(.5f, .5f),
                    32, 0, SpriteMeshType.FullRect);
            }
            return Faces[index];
        }
    }
}
