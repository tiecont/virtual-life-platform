using System;
using System.Collections.Generic;
using System.Linq;
using Aetheria.Networking;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // Plays the receipt's ordered board transformations. The normal HUD is
    // already rendering the committed result and remains the source of input.
    internal sealed class CoopBoardMotion
    {
        private const int Side = 8;
        private readonly VisualElement overlay = new() { name = "coop-board-motion", pickingMode = PickingMode.Ignore };
        private readonly VisualElement[] tokens = new VisualElement[CoopNativeView.Cells];
        private readonly VisualElement[] icons = new VisualElement[CoopNativeView.Cells];
        private readonly Label[] badges = new Label[CoopNativeView.Cells];
        private readonly List<Stage> stages = new();
        private Button[] cells;
        private int stageIndex;
        private float elapsed;
        private float waitingForLayout;
        private float playbackRate;
        private bool hidesGrid;
        private Action matchSound;

        private readonly struct Move
        {
            public readonly CoopNativeView.Tile Tile;
            public readonly int From, To;
            public readonly float SpawnRows, StartOpacity, EndOpacity;

            public Move(CoopNativeView.Tile tile, int from, int to, float spawnRows = 0,
                float startOpacity = 1, float endOpacity = 1)
            {
                Tile = tile;
                From = from;
                To = to;
                SpawnRows = spawnRows;
                StartOpacity = startOpacity;
                EndOpacity = endOpacity;
            }
        }

        private sealed class Stage
        {
            public readonly Move[] Moves;
            public readonly float Duration;
            public readonly bool ClearsTiles;
            public Stage(IEnumerable<Move> moves, float duration, bool clearsTiles = false)
            {
                Moves = moves.ToArray();
                Duration = duration;
                ClearsTiles = clearsTiles;
            }
        }

        public bool IsPlaying => cells != null;

        // Each cell is laid out inside its own row. Compare the two rows in board space.
        private float RowStride => overlay.WorldToLocal(cells[Side].worldBound.position).y -
            overlay.WorldToLocal(cells[0].worldBound.position).y;

        public bool Play(VisualElement root, CoopNativeView previous, CoopNativeView next, Action onMatch) =>
            Play(root, previous.Board, next.BoardMotion, onMatch);

        public bool Play(VisualElement root, IReadOnlyList<CoopNativeView.Tile> previous,
            CoopNativeView.BoardTransition motion, Action onMatch)
        {
            Clear();
            var board = root.Q("coop-board");
            if (board == null || previous?.Count != CoopNativeView.Cells || motion == null ||
                !BuildStages(previous, motion)) return false;
            var grid = Enumerable.Range(0, CoopNativeView.Cells)
                .Select(index => board.Q<Button>(CoopNativePresentation.CellPrefix + index)).ToArray();
            if (grid.Any(cell => cell == null)) return false;
            cells = grid;
            matchSound = onMatch;
            overlay.style.position = Position.Absolute;
            overlay.style.left = 0;
            overlay.style.right = 0;
            overlay.style.top = 0;
            overlay.style.bottom = 0;
            overlay.style.overflow = Overflow.Hidden;
            board.Add(overlay);
            playbackRate = Mathf.Max(1, stages.Sum(stage => stage.Duration) / 2.15f);
            BindStage();
            if (cells[0].layout.width > 0 && RowStride > 0) Draw();
            return true;
        }

        private bool BuildStages(IReadOnlyList<CoopNativeView.Tile> previous, CoopNativeView.BoardTransition motion)
        {
            var current = previous.ToArray();
            if (current.Any(tile => tile?.Kind == null)) return false;
            var swap = current.Select((tile, cell) => new Move(tile, cell,
                cell == motion.First ? motion.Second : cell == motion.Second ? motion.First : cell));
            stages.Add(new Stage(swap, .16f));
            (current[motion.First], current[motion.Second]) = (current[motion.Second], current[motion.First]);
            foreach (var step in motion.Steps)
            {
                if (step.Cleared == 0)
                {
                    current = step.Board.ToArray();
                    stages.Add(new Stage(current.Select((tile, cell) =>
                        new Move(tile, cell, cell, startOpacity: 0)), .17f));
                    continue;
                }
                bool WasCleared(int cell) => ((step.Cleared >> cell) & 1) != 0;
                stages.Add(new Stage(current.Select((tile, cell) =>
                    new Move(tile, cell, cell, endOpacity: WasCleared(cell) ? 0 : 1)), .15f, clearsTiles: true));
                if (step.Board == null) break; // Terminal settlement already owns the final board.
                var falling = new List<Move>(CoopNativeView.Cells);
                for (var column = 0; column < Side; column++)
                {
                    var destination = Side - 1;
                    for (var row = Side - 1; row >= 0; row--)
                    {
                        var origin = row * Side + column;
                        if (WasCleared(origin)) continue;
                        var cell = destination-- * Side + column;
                        var tile = step.Board[cell];
                        if (current[origin].Kind != tile.Kind || current[origin].Multiplier != tile.Multiplier)
                        {
                            stages.Clear();
                            return false;
                        }
                        falling.Add(new Move(tile, origin, cell));
                    }
                    var spawnRows = destination + 1;
                    for (var row = 0; row < spawnRows; row++)
                    {
                        var cell = row * Side + column;
                        falling.Add(new Move(step.Board[cell], cell, cell, spawnRows));
                    }
                }
                stages.Add(new Stage(falling, .26f));
                current = step.Board.ToArray();
            }
            return true;
        }

        public void Update(float delta, int speed)
        {
            if (!IsPlaying) return;
            if (!(cells[0].layout.width > 0) || !(RowStride > 0))
            {
                waitingForLayout += delta;
                if (waitingForLayout > .5f) Clear();
                return;
            }
            elapsed += delta * speed * playbackRate;
            while (elapsed >= stages[stageIndex].Duration)
            {
                elapsed -= stages[stageIndex].Duration;
                if (++stageIndex == stages.Count)
                {
                    Clear();
                    return;
                }
                BindStage();
            }
            Draw();
        }

        private void BindStage()
        {
            if (stages[stageIndex].ClearsTiles) matchSound?.Invoke();
            var moves = stages[stageIndex].Moves;
            for (var index = 0; index < tokens.Length; index++)
            {
                if (tokens[index] == null)
                {
                    var node = new VisualElement { pickingMode = PickingMode.Ignore };
                    node.style.position = Position.Absolute;
                    node.AddToClassList("functional-gem-cell");
                    icons[index] = new VisualElement { pickingMode = PickingMode.Ignore };
                    icons[index].AddToClassList("functional-gem-art");
                    badges[index] = new Label { pickingMode = PickingMode.Ignore };
                    badges[index].AddToClassList("coop-tile-multiplier");
                    badges[index].AddToClassList("functional-gem-multiplier");
                    node.Add(icons[index]);
                    node.Add(badges[index]);
                    overlay.Add(node);
                    tokens[index] = node;
                }
                var tile = moves[index].Tile;
                icons[index].style.backgroundImage = new StyleBackground(FunctionalGemArt.Get(tile.Kind));
                badges[index].text = "×" + tile.Multiplier;
                badges[index].style.display = tile.Multiplier > 1 ? DisplayStyle.Flex : DisplayStyle.None;
            }
        }

        private void Draw()
        {
            var stage = stages[stageIndex];
            var phase = Mathf.Clamp01(elapsed / stage.Duration);
            var travel = Mathf.SmoothStep(0, 1, phase);
            var stride = RowStride;
            if (!hidesGrid)
            {
                foreach (var cell in cells) cell.style.visibility = Visibility.Hidden;
                hidesGrid = true;
            }
            for (var index = 0; index < stage.Moves.Length; index++)
            {
                var move = stage.Moves[index];
                var from = overlay.WorldToLocal(cells[move.From].worldBound.position);
                var to = overlay.WorldToLocal(cells[move.To].worldBound.position);
                from.y -= move.SpawnRows * stride;
                var position = Vector2.LerpUnclamped(from, to, travel);
                var node = tokens[index];
                node.style.left = position.x;
                node.style.top = position.y;
                node.style.width = cells[move.To].layout.width;
                node.style.height = cells[move.To].layout.height;
                node.style.opacity = Mathf.Lerp(move.StartOpacity, move.EndOpacity, phase);
                var size = move.EndOpacity == 0
                    ? (phase < .32f ? Mathf.Lerp(1f, 1.13f, phase / .32f) :
                        Mathf.Lerp(1.13f, .42f, (phase - .32f) / .68f))
                    : 1f;
                node.style.scale = new Scale(new Vector3(size, size, 1f));
            }
        }

        public void Clear()
        {
            if (hidesGrid)
                foreach (var cell in cells) cell.style.visibility = StyleKeyword.Null;
            hidesGrid = false;
            cells = null;
            matchSound = null;
            overlay.RemoveFromHierarchy();
            stages.Clear();
            stageIndex = 0;
            elapsed = 0;
            waitingForLayout = 0;
        }
    }
}
