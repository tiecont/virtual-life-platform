#if UNITY_EDITOR || DEVELOPMENT_BUILD
using System;
using System.Collections.Generic;
using System.Linq;
using Aetheria.Networking;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed class PrivateDuelLayoutReview : MonoBehaviour
    {
        internal static bool IsRequested { get; } =
            Array.IndexOf(Environment.GetCommandLineArgs(), "-aetheria-b-duel-layout") >= 0;

        private PanelSettings settings;
        private PrivateDuelStage stage;
        private Button replay;
        private Label status;
        private Toggle reduced;
        private bool playing;
        private (IReadOnlyList<CoopNativeView.Tile> Before, IReadOnlyList<CoopNativeView.Tile> After,
            CoopNativeView.BoardTransition Motion) receipt;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Open()
        {
            if (!IsRequested) return;
            var host = new GameObject("Private duel board replay");
            DontDestroyOnLoad(host);
            host.AddComponent<PrivateDuelLayoutReview>();
        }

        private void Awake()
        {
            settings = ScriptableObject.CreateInstance<PanelSettings>();
            settings.sortingOrder = 100;
            settings.scaleMode = PanelScaleMode.ScaleWithScreenSize;
            settings.referenceResolution = new Vector2Int(1280, 720);
            settings.screenMatchMode = PanelScreenMatchMode.MatchWidthOrHeight;
            settings.match = .5f;
            settings.themeStyleSheet = Resources.Load<ThemeStyleSheet>("Wave1Theme");
            var document = gameObject.AddComponent<UIDocument>();
            document.panelSettings = settings;
            var root = document.rootVisualElement;
            CampaignLocale.ApplyFont(root);
            if (Resources.Load<StyleSheet>("PrivateDuelMenu") is { } style) root.styleSheets.Add(style);
            try
            {
                // Recorded from a disposable authenticated Rust WSS regression at version 4.
                // Runtime source 46805861b2fa06bfc215b8e6f0b8cb18fb6cc79c; capture db90505b39ccb9c5ab7fc2eac6391c6a82a02846.
                var source = Resources.Load<TextAsset>("PrivateDuelBoardReplay");
                if (source == null) throw new FormatException("Missing private duel board replay receipt.");
                receipt = CoopNativeView.DecodeBoardReplay(source.bytes);
            }
            catch (FormatException error)
            {
                root.Add(new Label("Board replay unavailable."));
                Debug.LogError(error.Message, this);
                return;
            }

            var audio = gameObject.AddComponent<PrivateDuelAudio>();
            stage = new PrivateDuelStage(root, _ => { }, _ => { }, audio.Play);
            stage.ShowLayoutReview(receipt.Before, receipt.Motion);

            var controls = new VisualElement();
            controls.AddToClassList("duel-control-strip");
            root.Add(controls);
            var waves = receipt.Motion.Steps.Count(step => step.Cleared != 0);
            status = new Label($"Board replay · Recorded Rust swap · {waves} match waves");
            controls.Add(status);
            replay = new Button(Replay) { name = "board-replay-swap", text = "Replay swap" };
            controls.Add(replay);
            reduced = new Toggle("Reduced motion");
            controls.Add(reduced);
            var mute = new Toggle("Mute") { value = audio.Muted };
            mute.RegisterValueChangedCallback(change => audio.SetMuted(change.newValue));
            controls.Add(mute);
            var volume = new Slider("Volume", 0f, 1f) { value = audio.Volume };
            volume.style.width = 130;
            volume.RegisterValueChangedCallback(change => audio.SetVolume(change.newValue));
            controls.Add(volume);
            if (!audio.IsReady) controls.Add(new Label("Audio unavailable"));
        }

        private void Replay()
        {
            if (playing) return;
            if (reduced.value)
            {
                stage.ApplyReducedLayoutReplay(receipt.After);
                return;
            }
            playing = stage.StartLayoutReplay(receipt.Before, receipt.Motion);
            replay.SetEnabled(!playing);
            if (!playing) status.text = "Board replay · Motion could not load";
        }

        private void Update()
        {
            if (!playing || !stage.AdvanceLayoutReplay(Time.unscaledDeltaTime, reduced.value, receipt.After)) return;
            playing = false;
            replay.SetEnabled(true);
        }

        private void OnDestroy()
        {
            stage?.Dispose();
            if (settings != null) Destroy(settings);
        }
    }
}
#endif
