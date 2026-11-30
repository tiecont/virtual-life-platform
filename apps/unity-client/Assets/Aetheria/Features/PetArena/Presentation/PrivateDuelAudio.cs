using System;
using UnityEngine;
using UnityEngine.Audio;
using Aetheria.PetArena.Vfx;

namespace Aetheria.PetArena.Presentation
{
    public enum PrivateDuelSound { Select, Swap, Match, Cascade, Attack, Skill, Impact, Status, Victory, Defeat, WaterSkill, GhostSkill }

    // Private duel one-shots only. All clips are explicit CC0 assets; absent clips
    // remain absent and are reported rather than replaced by synthesized sounds.
    public sealed class PrivateDuelAudio : MonoBehaviour
    {
        private const string VolumeKey = "aetheria.private-duel.audio.volume";
        private const string MuteKey = "aetheria.private-duel.audio.mute";
        private static readonly string[] Names = {
            "select", "swap", "match", "cascade", "attack", "skill", "impact", "status", "victory", "defeat", "water-skill", "ghost-skill"
        };
        private readonly AudioClip[] clips = new AudioClip[Names.Length];
        private readonly AudioSource[] voices = new AudioSource[4];
        private readonly float[] nextAt = new float[Names.Length];
        private float volume;
        private bool muted;
        private bool initialized;
        private AudioMixerGroup sfxGroup;
        public float Volume { get { EnsureInitialized(); return volume; } }
        public bool Muted { get { EnsureInitialized(); return muted; } }
        public bool IsReady { get { EnsureInitialized(); return sfxGroup != null && Array.TrueForAll(clips, clip => clip != null); } }

        private void Awake() => EnsureInitialized();

        private void EnsureInitialized()
        {
            if (initialized) return;
            initialized = true;
            volume = Mathf.Clamp01(PlayerPrefs.GetFloat(VolumeKey, 1f));
            muted = PlayerPrefs.GetInt(MuteKey, 0) != 0;
            if (CoopWorldEntry.IsAlphaBenchmark) { volume = 1; muted = false; }
            for (int i = 0; i < Names.Length; i++)
            {
                clips[i] = Resources.Load<AudioClip>("PrivateDuelAudio/" + Names[i]);
                if (clips[i] == null) Debug.LogError("Private duel audio missing required clip: " + Names[i], this);
            }
            var prefab = Resources.Load<GameObject>("ArenaPresentation");
            var director = prefab != null ? prefab.GetComponent<ArenaAudioDirector>() : null;
            var groups = director != null && director.Mixer != null ? director.Mixer.FindMatchingGroups("SFX") : Array.Empty<AudioMixerGroup>();
            foreach (var group in groups) if (group != null && group.name == "SFX") { sfxGroup = group; break; }
            if (sfxGroup == null) Debug.LogError("Private duel audio missing the SFX mixer group", this);
            for (int i = 0; i < voices.Length; i++)
            {
                voices[i] = gameObject.AddComponent<AudioSource>();
                voices[i].outputAudioMixerGroup = sfxGroup;
                voices[i].playOnAwake = false;
                voices[i].spatialBlend = 0f;
            }
        }

        public void SetVolume(float value)
        {
            EnsureInitialized();
            volume = float.IsNaN(value) ? 0f : Mathf.Clamp01(value);
            PlayerPrefs.SetFloat(VolumeKey, volume);
            ApplyGain();
        }
        public void SetMuted(bool value)
        {
            EnsureInitialized();
            muted = value;
            PlayerPrefs.SetInt(MuteKey, value ? 1 : 0);
            ApplyGain();
        }
        private void ApplyGain()
        {
            foreach (var source in voices) source.volume = muted ? 0f : volume * .16f;
        }
        private bool Play(int cue, float cooldown)
        {
            EnsureInitialized();
            if (muted || volume <= 0f || sfxGroup == null || clips[cue] == null || Time.unscaledTime < nextAt[cue]) return false;
            AudioSource available = null;
            foreach (var source in voices) if (!source.isPlaying) { available = source; break; }
            if (available == null) return false;
            nextAt[cue] = Time.unscaledTime + cooldown;
            available.clip = clips[cue];
            available.volume = volume * .16f;
            available.Play();
            return true;
        }
        public void Play(PrivateDuelSound cue)
        {
            switch (cue)
            {
                case PrivateDuelSound.Select: PlaySelect(); break;
                case PrivateDuelSound.Swap: PlaySwap(); break;
                case PrivateDuelSound.Match: PlayMatch(); break;
                case PrivateDuelSound.Cascade: PlayCascade(); break;
                case PrivateDuelSound.Attack: PlayAttack(); break;
                case PrivateDuelSound.Skill: PlaySkill(); break;
                case PrivateDuelSound.Impact: PlayImpact(); break;
                case PrivateDuelSound.Status: PlayStatus(); break;
                case PrivateDuelSound.Victory: PlayVictory(); break;
                case PrivateDuelSound.Defeat: PlayDefeat(); break;
                case PrivateDuelSound.WaterSkill: Play((int)cue, .20f); break;
                case PrivateDuelSound.GhostSkill: Play((int)cue, .20f); break;
                default: throw new ArgumentOutOfRangeException(nameof(cue));
            }
        }
        public bool PlaySelect() => Play(0, .09f);
        public bool PlaySwap() => Play(1, .10f);
        public bool PlayMatch() => Play(2, .15f);
        public bool PlayCascade() => Play(3, .20f);
        public bool PlayAttack() => Play(4, .12f);
        public bool PlaySkill() => Play(5, .20f);
        public bool PlayImpact() => Play(6, .12f);
        public bool PlayStatus() => Play(7, .18f);
        public bool PlayVictory() => Play(8, .50f);
        public bool PlayDefeat() => Play(9, .50f);
    }
}
