using System.Collections.Generic;
using Aetheria.Networking;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class PrivateDuelStage
    {
        // Human and automated opponent actions are recorded in authority order
        // within the same version. The transport adapter invokes this on a fresh receipt.
        public void PlayDuelReceipt(CoopNativeView before, CoopNativeView after)
        {
            if (before?.IsPrivateDuel != true || after?.IsPrivateDuel != true) return;
            var sequence = new List<PrivateDuelBeat>(after.DuelActions.Count + 1);
            foreach (var action in after.DuelActions)
            {
                var side = action.Seat == after.You ? PrivateDuelSide.Left : PrivateDuelSide.Right;
                PrivateDuelPose? pose = action.NormalAttack ? PrivateDuelPose.Normal :
                    !string.IsNullOrEmpty(action.SkillId) ? PrivateDuelPose.Skill : null;
                sequence.Add(new PrivateDuelBeat(side, pose, action.SkillId,
                    action.Damage > 0 || action.ShieldDamage > 0, action.BoardBefore,
                    action.BoardMotion, action.JewelFeedback, action.BoardAfter,
                    statusCue: action.Action is "guard" or "signature", action: action));
            }

            if (!before.Terminal && after.Terminal)
            {
                var pose = after.Phase == "won" ? PrivateDuelPose.Victory : PrivateDuelPose.Defeat;
                sequence.Add(new PrivateDuelBeat(PrivateDuelSide.Left, pose));
            }
            PlayReceipt(before, after, sequence);
        }
    }
}
