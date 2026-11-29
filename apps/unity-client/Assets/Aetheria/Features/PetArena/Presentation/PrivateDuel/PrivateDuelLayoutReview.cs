#if UNITY_EDITOR || DEVELOPMENT_BUILD
using System;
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

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Open()
        {
            if (!IsRequested) return;
            var host = new GameObject("Private duel layout review");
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
            stage = new PrivateDuelStage(document.rootVisualElement, _ => { }, _ => { });
        }

        private void OnDestroy()
        {
            stage?.Dispose();
            if (settings != null) Destroy(settings);
        }
    }
}
#endif
