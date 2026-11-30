#if UNITY_EDITOR || DEVELOPMENT_BUILD
using System;
using System.IO;
using System.Threading.Tasks;
using Aetheria.PetArena.Infrastructure;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // Development-only evidence mode: mount the Evolution panel with the
    // published Coalwhisk forms and capture it off-screen.
    public sealed class EvolutionReview : MonoBehaviour
    {
        private string directory;
        private bool momentOnly;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Open()
        {
            var args = Environment.GetCommandLineArgs();
            var index = Array.IndexOf(args, "-aetheria-evolution-capture");
            var moment = Array.IndexOf(args, "-aetheria-evolution-moment-capture");
            var capture = index >= 0 && index + 1 < args.Length ? index
                : moment >= 0 && moment + 1 < args.Length ? moment : -1;
            if (capture < 0) return;
            var language = Array.IndexOf(args, "-aetheria-evolution-language");
            if (language >= 0 && language + 1 < args.Length)
            {
                PlayerPrefs.SetString("aetheria.campaign.language", args[language + 1]);
                PlayerPrefs.Save();
            }
            var host = new GameObject("Evolution panel review");
            DontDestroyOnLoad(host);
            var review = host.AddComponent<EvolutionReview>();
            review.directory = args[capture + 1];
            review.momentOnly = moment >= 0;
        }

        private void Start() => _ = CaptureAsync();

        private async Task CaptureAsync()
        {
            Directory.CreateDirectory(directory);
            var settings = ScriptableObject.CreateInstance<PanelSettings>();
            settings.scaleMode = PanelScaleMode.ScaleWithScreenSize;
            settings.referenceResolution = new Vector2Int(1280, 720);
            settings.screenMatchMode = PanelScreenMatchMode.MatchWidthOrHeight;
            settings.match = .5f;
            settings.sortingOrder = 100;
            settings.themeStyleSheet = Resources.Load<ThemeStyleSheet>("Wave1Theme");
            foreach (var other in FindObjectsByType<UIDocument>(FindObjectsSortMode.None))
                other.enabled = false;
            var document = gameObject.AddComponent<UIDocument>();
            document.panelSettings = settings;
            var root = document.rootVisualElement;
            root.style.position = Position.Absolute;
            root.style.left = 0;
            root.style.top = 0;
            root.style.right = 0;
            root.style.bottom = 0;
            root.style.backgroundColor = new Color(.03f, .035f, .06f, 1f);
            root.style.alignItems = Align.Center;
            root.style.justifyContent = Justify.Center;
            if (Resources.Load<StyleSheet>("Wave1") is { } sheet) root.styleSheets.Add(sheet);
            var panel = Arena8EvolutionPanel.Build("Coalwhisk", 40, Sample());
            panel.style.width = 760;
            panel.style.paddingTop = 24;
            panel.style.paddingBottom = 24;
            panel.style.paddingLeft = 28;
            panel.style.paddingRight = 28;
            if (momentOnly)
            {
                var pet = new Wave1Pet
                {
                    petId = "fire-coalwhisk", name = "Coalwhisk", level = 40, element = "fire",
                    ownedPetInstanceId = "11111111-1111-4111-8111-111111111111",
                };
                var evolution = Sample();
                root.Add(CombatCutIn.Build(Arena8EvolutionMoment.Model(new Arena8EvolutionMoment.Pending
                {
                    Pet = pet, Evolution = evolution, Stage = 2, Form = evolution.forms[1],
                })));
            }
            else root.Add(panel);
            CampaignLocale.ApplyFont(root);
            Debug.developerConsoleVisible = false;
            await Task.Delay(momentOnly ? 340 : 600);
            Debug.developerConsoleVisible = false;
            ScreenCapture.CaptureScreenshot(Path.Combine(directory,
                momentOnly ? "evolution-moment.png" : "evolution-panel.png"));
            await Task.Delay(600);
            Application.Quit();
        }

        private static Arena8EvolutionClient.Kit Kit(string skill = null, string signature = null, string ultimate = null) =>
            new() { skill = skill, signature = signature, ultimate = ultimate };

        private static Arena8EvolutionClient.Pet Sample() => new()
        {
            id = "fire-coalwhisk",
            name = "Coalwhisk",
            element = "fire",
            forms = new[]
            {
                new Arena8EvolutionClient.Form
                {
                    id = "fire-coalwhisk-form-i", unlockLevel = 20,
                    healthPm = 1060, attackPm = 1080, defensePm = 1040, kit = Kit(),
                },
                new Arena8EvolutionClient.Form
                {
                    id = "fire-coalwhisk-form-ii", unlockLevel = 40,
                    healthPm = 1150, attackPm = 1200, defensePm = 1100,
                    kit = Kit("fire-coalwhisk-ember-nova", "fire-coalwhisk-ember-bastion"),
                },
                new Arena8EvolutionClient.Form
                {
                    id = "fire-coalwhisk-form-iii", unlockLevel = 60,
                    healthPm = 1300, attackPm = 1400, defensePm = 1160,
                    kit = Kit("fire-coalwhisk-cinder-storm", "fire-coalwhisk-cinder-aegis",
                        "fire-coalwhisk-cinder-ascendant"),
                },
            },
        };
    }
}
#endif
