#if UNITY_EDITOR || DEVELOPMENT_BUILD
using System.Collections.Generic;
using Aetheria.Networking;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class PrivateDuelStage
    {
        internal void ShowLayoutReview(IReadOnlyList<CoopNativeView.Tile> before, CoopNativeView.BoardTransition motion)
        {
            var review = BattleScreenLayout.Stage();
            var boardCenter = BattleScreenLayout.Center("coop-board");
            var board = boardCenter[0];
            board.AddToClassList("functional-gem-board");
            for (var index = 0; index < CoopNativeView.Cells; index++)
            {
                var tile = new Button { name = CoopNativePresentation.CellPrefix + index, focusable = false };
                tile.pickingMode = PickingMode.Ignore;
                tile.AddToClassList("coop-functional-tile");
                tile.AddToClassList("functional-gem-cell");
                tile.EnableInClassList("private-duel-replay-origin", index == motion.First || index == motion.Second);
                var icon = new VisualElement { name = "coop-functional-icon", pickingMode = PickingMode.Ignore };
                icon.AddToClassList("functional-gem-art");
                tile.Add(icon);
                BattleScreenLayout.AddCell(board, tile, index);
            }
            review.Add(boardCenter);
            Mount(review);
            left.ShowStats(null, null);
            right.ShowStats(null, null);
            DisplayBoard(before);
        }

        internal bool StartLayoutReplay(IReadOnlyList<CoopNativeView.Tile> before, CoopNativeView.BoardTransition motion)
        {
            DisplayBoard(before);
            int clears = 0;
            var started = boardMotion.Play(host, before, motion,
                () => playSound?.Invoke(clears++ == 0 ? PrivateDuelSound.Match : PrivateDuelSound.Cascade));
            if (started) playSound?.Invoke(PrivateDuelSound.Swap);
            return started;
        }

        internal bool AdvanceLayoutReplay(float seconds, bool reducedMotion, IReadOnlyList<CoopNativeView.Tile> after)
        {
            if (reducedMotion) boardMotion.Clear();
            else boardMotion.Update(seconds, 1);
            if (boardMotion.IsPlaying) return false;
            DisplayBoard(after);
            return true;
        }

        internal void ApplyReducedLayoutReplay(IReadOnlyList<CoopNativeView.Tile> after)
        {
            DisplayBoard(after);
            playSound?.Invoke(PrivateDuelSound.Match);
        }
    }
}
#endif
