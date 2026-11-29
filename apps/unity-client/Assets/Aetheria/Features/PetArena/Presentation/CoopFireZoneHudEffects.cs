using System.Collections.Generic;
using System.Linq;
using Aetheria.Networking;
using Aetheria.World.Presentation;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // An input-transparent transient cue over the committed board. The active cell
    // border and timer are rendered directly from the projection on every refresh.
    internal sealed class CoopFireZoneHudEffects
    {
        private readonly List<(VisualElement glow, float delay)> glows = new();
        private readonly Texture2D fireArt = Resources.Load<Texture2D>("ElementTiles/fire");
        private IVisualElementScheduledItem tick;

        internal void Play(VisualElement root, IReadOnlyList<int> cells, bool activate, int speed)
        {
            Clear();
            var centerRow = cells.Average(cell => cell / CoopNativeView.Side);
            var centerColumn = cells.Average(cell => cell % CoopNativeView.Side);
            foreach (var cell in cells)
            {
                var tile = root.Q<Button>(CoopNativePresentation.CellPrefix + cell);
                if (tile == null) continue;
                var distance = (float)(System.Math.Abs(cell / CoopNativeView.Side - centerRow) +
                    System.Math.Abs(cell % CoopNativeView.Side - centerColumn));
                var glow = new VisualElement {
                    name = "coop-fire-zone-pulse",
                    pickingMode = PickingMode.Ignore
                };
                glow.style.position = Position.Absolute;
                glow.style.left = 0;
                glow.style.top = 0;
                glow.style.right = 0;
                glow.style.bottom = 0;
                glow.style.backgroundColor = new Color(1f, .28f, .095f, .18f);
                if (fireArt != null)
                {
                    glow.style.backgroundImage = new StyleBackground(fireArt);
                    glow.style.unityBackgroundImageTintColor = new Color(1f, .66f, .28f, .50f);
                }
                glow.style.opacity = activate ? 0 : .48f;
                tile.Insert(0, glow);
                glows.Add((glow, activate ? distance * .075f : 0));
            }
            if (glows.Count == 0) return;

            var started = Time.unscaledTime;
            tick = root.schedule.Execute(() =>
            {
                if (WorldPresentationSettings.ReducedMotion)
                {
                    Clear();
                    return;
                }
                var elapsed = (Time.unscaledTime - started) * speed;
                var complete = true;
                var duration = activate ? .55f : .30f;
                foreach (var (glow, delay) in glows)
                {
                    var phase = (elapsed - delay) / duration;
                    if (phase < 1f) complete = false;
                    glow.style.opacity = activate
                        ? Mathf.Sin(Mathf.PI * Mathf.Clamp01(phase)) * .74f
                        : (1f - Mathf.Clamp01(phase)) * .48f;
                    glow.style.translate = new Translate(0, -Mathf.Clamp01(phase) * (activate ? 3f : 8f));
                }
                if (complete) Clear();
            }).Every(16);
        }

        internal void Clear()
        {
            tick?.Pause();
            tick = null;
            foreach (var (glow, _) in glows) glow.RemoveFromHierarchy();
            glows.Clear();
        }
    }
}
