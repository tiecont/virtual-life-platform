using System;
using System.Collections.Generic;
using Aetheria.Networking;
using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    public enum PrivateDuelPose { Idle, Normal, Skill, Hit, Victory, Defeat }
    public enum PrivateDuelSide { Left, Right }

    public readonly struct PrivateDuelBeat
    {
        public readonly PrivateDuelSide Source;
        public readonly PrivateDuelPose? Pose;
        public readonly string SkillId;
        public readonly bool TargetReacts, StatusCue;
        public readonly CoopNativeView.DuelAction Action;
        public readonly IReadOnlyList<CoopNativeView.Tile> BoardBefore, BoardAfter;
        public readonly CoopNativeView.BoardTransition BoardMotion;
        public readonly IReadOnlyList<CoopNativeView.JewelEffect> JewelFeedback;

        public PrivateDuelBeat(PrivateDuelSide source, PrivateDuelPose? pose, string skillId = null,
            bool targetReacts = false, IReadOnlyList<CoopNativeView.Tile> boardBefore = null,
            CoopNativeView.BoardTransition boardMotion = null, IReadOnlyList<CoopNativeView.JewelEffect> jewelFeedback = null,
            IReadOnlyList<CoopNativeView.Tile> boardAfter = null, bool statusCue = false, CoopNativeView.DuelAction action = null)
        {
            Source = source;
            Pose = pose;
            SkillId = skillId;
            TargetReacts = targetReacts;
            StatusCue = statusCue;
            Action = action;
            BoardBefore = boardBefore;
            BoardAfter = boardAfter;
            BoardMotion = boardMotion;
            JewelFeedback = jewelFeedback;
            StatusCue = statusCue;
            Action = action;
        }
    }

    [CreateAssetMenu(menuName = "Aetheria/Private Duel/Actor Art")]
    public sealed class PrivateDuelActorArt : ScriptableObject
    {
        [Serializable]
        public sealed class Clip
        {
            [SerializeField] private PrivateDuelPose pose;
            [SerializeField] private string skillId;
            [SerializeField, Min(1)] private float framesPerSecond = 12;
            [SerializeField, Min(0)] private int contactFrame;
            [SerializeField] private Sprite[] frames;
            [SerializeField] private Sprite[] impactFrames;
            [SerializeField] private bool impactOnOpponent;
            public Clip(PrivateDuelPose pose, string skillId, float framesPerSecond, int contactFrame,
                Sprite[] frames, Sprite[] impactFrames = null, bool impactOnOpponent = false)
            {
                this.pose = pose;
                this.skillId = skillId;
                this.framesPerSecond = framesPerSecond;
                this.contactFrame = contactFrame;
                this.frames = frames;
                this.impactFrames = impactFrames;
                this.impactOnOpponent = impactOnOpponent;
            }

            internal PrivateDuelPose Pose => pose;
            internal string SkillId => skillId;
            internal float Duration => frames.Length / framesPerSecond;
            internal float Contact => contactFrame / framesPerSecond;
            internal bool ImpactOnOpponent => impactOnOpponent;
            internal Sprite Sample(float elapsed, bool loop) => frames[FrameIndex(frames, elapsed, loop)];

            internal Sprite SampleImpact(float elapsed)
            {
                if (impactFrames == null || elapsed < 0) return null;
                var index = Mathf.FloorToInt(elapsed * framesPerSecond);
                return impactFrames.Length == 0 ? null : impactFrames[Mathf.Min(index, impactFrames.Length - 1)];
            }

            private int FrameIndex(Sprite[] sprites, float elapsed, bool loop)
            {
                var index = Mathf.Max(0, Mathf.FloorToInt(elapsed * framesPerSecond));
                return loop ? index % sprites.Length : Mathf.Min(index, sprites.Length - 1);
            }

            internal bool HasMotion()
            {
                if (frames == null || frames.Length < 2 || !float.IsFinite(framesPerSecond) || framesPerSecond < 1 ||
                    contactFrame < 0 || contactFrame >= frames.Length || (pose == PrivateDuelPose.Skill) != !string.IsNullOrWhiteSpace(skillId))
                    return false;
                var distinct = new HashSet<Sprite>();
                foreach (var frame in frames)
                {
                    if (frame == null) return false;
                    distinct.Add(frame);
                }
                return distinct.Count >= 2;
            }
        }

        [SerializeField] private string petId, displayName;
        [SerializeField] private bool sourceFacesRight = true;
        [SerializeField] private Clip[] clips;

        public string PetId => petId;
        public string DisplayName => displayName;
        internal bool SourceFacesRight => sourceFacesRight;

        public void Configure(string petId, string displayName, bool sourceFacesRight, Clip[] poses)
        {
            this.petId = petId;
            this.displayName = displayName;
            this.sourceFacesRight = sourceFacesRight;
            clips = poses;
            RequireUsableBinding();
        }

        internal void RequireUsableBinding()
        {
            if (string.IsNullOrWhiteSpace(petId) || string.IsNullOrWhiteSpace(displayName) || clips == null)
                throw new InvalidOperationException("A duel actor requires its verified Pet identity and authored pose clips.");
            var keys = new HashSet<(PrivateDuelPose, string)>();
            foreach (var clip in clips)
                if (clip == null || !clip.HasMotion() || !keys.Add((clip.Pose, clip.SkillId ?? "")))
                    throw new InvalidOperationException("Invalid or duplicate duel pose binding for " + petId);
            foreach (var pose in new[] { PrivateDuelPose.Idle, PrivateDuelPose.Normal, PrivateDuelPose.Hit,
                PrivateDuelPose.Victory, PrivateDuelPose.Defeat })
                if (Find(pose) == null)
                    throw new InvalidOperationException("Missing duel pose " + pose + " for " + petId);
        }

        internal Clip Find(PrivateDuelPose pose, string skillId = null)
        {
            foreach (var clip in clips)
                if (clip.Pose == pose && (pose != PrivateDuelPose.Skill || string.Equals(clip.SkillId, skillId, StringComparison.Ordinal)))
                    return clip;
            return null;
        }
    }
}
