using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Aetheria.PetArena.Infrastructure;
using Aetheria.World.Domain;
using Aetheria.World.Presentation;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    [RequireComponent(typeof(UIDocument))]
    public sealed partial class CoopWorldEntry : MonoBehaviour
    {
        private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
        private Wave1LocalApi api;
        private PanelSettings panel;
        private UIDocument document;
        private CoopNativeCampaignScreen campaign;
        private Wave1CampaignScreen artifactScreen;
        private GameObject plazaCompanion;
        private uint companionRequest;
        internal static bool IcarusCinderCampaign =>
            Array.IndexOf(Environment.GetCommandLineArgs(), "-aetheria-icarus-cinder-campaign") >= 0;

        internal string SelectedCampaignPet { get; private set; }
        private bool signedIn, savedSession, busy;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Open()
        {
            if (IsAlphaBenchmark) return;
            var origin = Environment.GetEnvironmentVariable(IsAlphaCampaign || IcarusCinderCampaign
                ? Arena8CampaignScreen.NativeOriginVariable : "AETHERIA_COOP_API");
            if (string.IsNullOrWhiteSpace(origin) || Application.isEditor) return;
            var host = new GameObject("Cooperative Campaign");
            DontDestroyOnLoad(host);
            host.AddComponent<CoopWorldEntry>().Initialize(origin);
        }

        private void Initialize(string origin)
        {
            var webOrigin = Environment.GetEnvironmentVariable("AETHERIA_WAVE1_WEB_ORIGIN") ?? "http://127.0.0.1:3300";
            api = new Wave1LocalApi(origin, webOrigin, Application.persistentDataPath);
            if (IsAlphaCampaign) alphaSelectionKey = "aetheria.alpha.campaign.pet." + origin;
            try { savedSession = api.LoadSession(); }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
            {
                Debug.LogWarning("Local guest session storage could not be read: " + error.GetType().Name);
            }
            document = GetComponent<UIDocument>();
            panel = ScriptableObject.CreateInstance<PanelSettings>();
            if (IsAlphaCampaign)
            {
                panel.scaleMode = PanelScaleMode.ScaleWithScreenSize;
                panel.referenceResolution = new Vector2Int(1280, 720);
                panel.screenMatchMode = PanelScreenMatchMode.MatchWidthOrHeight;
                panel.match = .5f;
            }
            panel.themeStyleSheet = Resources.Load<ThemeStyleSheet>("Wave1Theme");
            document.panelSettings = panel;
            var sheet = Resources.Load<StyleSheet>("Wave1");
            if (sheet != null) document.rootVisualElement.styleSheets.Add(sheet);
            if (IsAlphaCampaign)
            {
                document.rootVisualElement.AddToClassList("alpha-ui");
                if (Resources.Load<StyleSheet>("AlphaPlaza") is { } alphaSheet)
                    document.rootVisualElement.styleSheets.Add(alphaSheet);
            }
            document.rootVisualElement.AddToClassList("coop-world");
            SceneManager.sceneLoaded += SceneLoaded;
            if (SceneManager.GetActiveScene().name == WorldMapCatalog.CentralPlazaSceneName)
                SceneLoaded(SceneManager.GetActiveScene(), LoadSceneMode.Single);
            else
                WorldSceneFlow.Load(WorldMapCatalog.CentralPlazaSceneName);
        }

        private void SceneLoaded(Scene scene, LoadSceneMode mode)
        {
            companionRequest++;
            CloseArtifacts();
            document.rootVisualElement.Clear();
            var hud = GetComponent<CoopNativeHud>();
            if (hud != null)
            {
                hud.Bind(null);
                Destroy(hud);
            }
            if (campaign != null)
            {
                campaign.enabled = false;
                Destroy(campaign);
                campaign = null;
            }
            if (!WorldMapCatalog.TryGetByScene(scene.name, out var map)) return;
            var world = FindFirstObjectByType<WorldSceneControllerBase>();
            if (IsAlphaCampaign)
            {
                EnterAlphaWorld(world, map);
                return;
            }
            if (map.Id == WorldMapCatalog.CentralPlazaId)
            {
                SetOverlay(world, !signedIn);
                if (!signedIn) ShowGuest(world);
                else ShowHub(world);
                return;
            }
            if (!signedIn) { ReturnToHub(); return; }
            SetOverlay(world, true);
            if (IcarusCinderCampaign)
            {
                var root = document.rootVisualElement;
                root.Add(new Label(map.DisplayName));
                if (map.Id == WorldMapCatalog.CinderTerracesId)
                    root.Add(new Button(() => WorldSceneFlow.Load("PetArenaPve")) { text = "Enter Cinder Warden arena" });
                root.Add(new Button(ReturnToHub) { text = "Return to Central Plaza" });
                return;
            }
            _ = OpenArenaAsync(map);
        }

        private void ShowGuest(WorldSceneControllerBase world, string failure = null)
        {
            var root = document.rootVisualElement;
            root.Clear();
            if (IsAlphaCampaign)
            {
                ShowAlphaGuest(world, failure);
                return;
            }
            root.Add(new Label(failure ?? "Central Plaza"));
            var name = new TextField("Guest name") { value = "Arena Guest " + Guid.NewGuid().ToString("N").Substring(0, 6) };
            root.Add(name);
            root.Add(new Button(() => _ = LoginAsync(world, name.value)) { name = "coop-guest", text = "Play as guest" });
            if (savedSession)
                root.Add(new Button(() => _ = LoginAsync(world, null)) { name = "coop-restore-guest", text = "Resume guest session" });
        }

        private async Task LoginAsync(WorldSceneControllerBase world, string name)
        {
            if (busy) return;
            busy = true;
            try
            {
                if (name != null)
                {
                    await api.CreateGuest(name, Guid.NewGuid().ToString(), lifetime.Token);
                    savedSession = true;
                    if (IsAlphaCampaign) PlayerPrefs.DeleteKey(alphaSelectionKey);
                }
                if (IsAlphaCampaign)
                {
                    alphaState = await api.GetWave1State(lifetime.Token);
                    SelectedCampaignPet = RestoreAlphaSelection(alphaState);
                }
                else
                {
                    if (name == null) await api.GetWave1State(lifetime.Token);
                    SelectedCampaignPet = null;
                }
                signedIn = true;
                ShowHub(world);
            }
            catch (OperationCanceledException) { }
            catch (Wave1ApiException error) when (IsAlphaCampaign && error.Status == 401)
            {
                savedSession = false;
                try { api.ForgetSession(); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
                ShowGuest(world, "This guest session expired. Create a guest to continue.");
            }
            catch (Exception error) { ShowGuest(world, error.Message); }
            finally { busy = false; }
        }

        private static void SetOverlay(WorldSceneControllerBase world, bool open)
        {
            if (world == null) return;
            world.InputLocked = open;
            var hud = world.GetComponent<WorldHud>();
            if (hud != null) hud.enabled = !open;
        }

        private void ShowHub(WorldSceneControllerBase world)
        {
            if (IsAlphaCampaign)
            {
                ShowAlphaHub(world);
                return;
            }
            SetOverlay(world, false);
            _ = RefreshPlazaCompanionAsync(world);
            var root = document.rootVisualElement;
            root.Clear();
            var actions = new VisualElement();
            actions.AddToClassList("coop-hub-actions");
            if (IcarusCinderCampaign && WorldMapCatalog.TryGet(WorldMapCatalog.CinderTerracesId, out var cinder))
                actions.Add(new Button(() => WorldSceneFlow.Load(cinder.SceneName)) { text = cinder.DisplayName });
            else actions.Add(new Button(() => _ = OpenCampaignAsync(world))
            {
                name = "coop-campaign", text = "Cooperative campaign"
            });
            actions.Add(new Button(() => _ = OpenCollectionAsync(world))
            {
                name = "coop-pet-collection", text = "Pet collection"
            });
            root.Add(actions);
        }

        private async Task RefreshPlazaCompanionAsync(WorldSceneControllerBase world)
        {
            var request = ++companionRequest;
            if (!IcarusCinderCampaign || !signedIn || world == null || world.Player == null ||
                world.gameObject.scene.name != WorldMapCatalog.CentralPlazaSceneName ||
                SelectedCampaignPet != Aetheria.Icarus.IcarusSignaturePresentation.PetId)
            {
                if (plazaCompanion != null) Destroy(plazaCompanion);
                plazaCompanion = null;
                return;
            }
            var prefab = Resources.Load<GameObject>("PrivateIcarus/PlazaCompanion");
            if (prefab == null) return;
            try
            {
                var collection = await api.GetWave1State(lifetime.Token);
                if (this == null || request != companionRequest || world == null) return;
                if (!Array.Exists(collection.pets, pet => pet.petId == SelectedCampaignPet))
                {
                    if (plazaCompanion != null) Destroy(plazaCompanion);
                    plazaCompanion = null;
                    return;
                }
                if (plazaCompanion != null) return;
                plazaCompanion = Instantiate(prefab, world.transform);
                var follow = plazaCompanion.AddComponent<PrivateIcarusPlazaCompanion>();
                plazaCompanion.SetActive(true);
                follow.Bind(world.Player);
            }
            catch (OperationCanceledException) { }
            catch (Exception error)
            {
                if (request != companionRequest) return;
                if (plazaCompanion != null) Destroy(plazaCompanion);
                plazaCompanion = null;
                Debug.LogWarning("Private Plaza companion unavailable: " + error.GetType().Name);
            }
        }

        private async Task OpenCampaignAsync(WorldSceneControllerBase world)
        {
            SetOverlay(world, true);
            var root = document.rootVisualElement;
            root.Clear();
            var campaignPanel = new VisualElement();
            campaignPanel.AddToClassList("arena-panel");
            campaignPanel.Add(new Label("Cooperative campaign") { name = "coop-campaign-title" });
            campaignPanel.Add(new Label("Local developer preview"));
            campaignPanel.Add(new Button(() => ShowHub(world))
                { name = "coop-campaign-back", text = "Back to Central Plaza" });
            var status = new Label("Loading campaign availability…") { name = "coop-campaign-status" };
            campaignPanel.Add(status);
            root.Add(campaignPanel);

            CoopCampaignCatalog catalog;
            try { catalog = await ReadCampaignAsync(); }
            catch (OperationCanceledException) { return; }
            if (campaignPanel.parent != root) return;

            campaignPanel.Add(new Button(() => _ = OpenCampaignAsync(world))
                { name = "coop-campaign-refresh", text = "Refresh availability" });
            if (catalog == null)
            {
                status.text = "Campaign availability could not be loaded.";
                return;
            }
            status.text = "Published configuration v" + catalog.configVersion;
            var list = new ScrollView { name = "coop-campaign-maps" };
            foreach (var map in WorldMapCatalog.Maps)
                list.Add(CoopNativeCampaignScreen.BuildAvailability(map, catalog));
            campaignPanel.Add(list);
        }

        private async Task OpenCollectionAsync(WorldSceneControllerBase world, Action returnTo = null)
        {
            if (busy) return;
            busy = true;
            SetOverlay(world, true);
            var root = document.rootVisualElement;
            root.Clear();
            var collectionPanel = new VisualElement();
            collectionPanel.AddToClassList("arena-panel");
            root.Add(collectionPanel);
            var status = new Label("Loading Pet collection…");
            collectionPanel.Add(status);
            Action back = returnTo ?? (() => ShowHub(world));
            try
            {
                var collection = await api.GetWave1State(lifetime.Token);
                if (collectionPanel.parent != root) return;
                if (IsAlphaCampaign) alphaState = collection;
                status.text = "Pet collection · " + collection.wallet.coins + " coins";
                // Presentation-only evolution catalog from the published bundle.
                Arena8EvolutionClient.Catalog evolution = null;
                if (IcarusCinderCampaign || IsAlphaCampaign)
                {
                    try { evolution = await new Arena8EvolutionClient(api).ReadAsync(lifetime.Token); }
                    catch (OperationCanceledException) { throw; }
                    catch (Exception) { evolution = null; }
                }
                var list = new ScrollView();
                foreach (var pet in collection.pets)
                {
                    var row = new VisualElement();
                    var summary = new Label(pet.name + " · " + pet.element + " · Lv " + pet.level + " · " +
                        (IsAlphaCampaign ? pet.exp + " / " + pet.expToNext + " EXP" : pet.exp + " EXP"));
                    summary.AddToClassList("arena-meta");
                    row.Add(summary);
                    var evolutionPet = evolution?.pets.FirstOrDefault(candidate => candidate.id == pet.petId);
                    var stage = evolutionPet == null ? 0 : Arena8EvolutionClient.Stage(evolutionPet, pet.level);
                    var formPortrait = AlphaCampaignPortraits.PetForm(pet.petId, stage);
                    if (IsAlphaCampaign && (formPortrait ?? AlphaCampaignPortraits.Race(pet.petId)) is { } portrait)
                    {
                        var image = new Image { image = portrait, scaleMode = ScaleMode.ScaleToFit };
                        image.style.height = 84;
                        image.style.alignSelf = Align.FlexStart;
                        image.style.width = 84;
                        image.pickingMode = PickingMode.Ignore;
                        row.Add(image);
                        if (formPortrait == null)
                            row.Add(new Label(stage > 0 ? "Form artwork pending · Race portrait" : "Race portrait")
                                { pickingMode = PickingMode.Ignore });
                    }
                    if (evolutionPet != null)
                    {
                        var next = Arena8EvolutionClient.Next(evolutionPet, pet.level);
                        var formLine = new Label((stage > 0 ? CombatStatusText.Form(stage) : "Base form") +
                            (next == null ? " · fully evolved" : " · next form at Lv" + next.unlockLevel));
                        formLine.AddToClassList("arena-meta");
                        row.Add(formLine);
                        row.Add(new Button(() => OpenEvolution(world, pet, evolutionPet, returnTo))
                        {
                            name = "coop-evolution-" + pet.petId, text = "Evolution"
                        });
                    }
                    if (IcarusCinderCampaign || IsAlphaCampaign)
                        row.Add(new Button(() =>
                        {
                            SelectedCampaignPet = pet.petId;
                            if (IsAlphaCampaign) SaveAlphaSelection(pet);
                            back();
                        }) { name = (IsAlphaCampaign ? "alpha-select-" : "cinder-select-") + pet.petId,
                            text = (pet.petId == SelectedCampaignPet ? "Selected · " : "Choose ") + pet.name });
                    row.Add(new Button(() => OpenArtifacts(world, collection, pet.petId, IsAlphaCampaign
                        ? () => _ = OpenCollectionAsync(world, back) : null))
                    {
                        name = "coop-artifacts-" + pet.petId,
                        text = "Artifacts"
                    });
                    if (Guid.TryParseExact(pet.ownedPetInstanceId, "D", out var instanceId) && instanceId != Guid.Empty)
                        row.Add(new Button(() => OpenSkills(world, pet, instanceId, returnTo))
                        {
                            name = "coop-skills-" + instanceId.ToString("D"), text = "Skills"
                        });
                    list.Add(row);
                }
                collectionPanel.Add(list);
                // Present the first form the committed level unlocked since the
                // last visit; the engine already scaled the Pet.
                var pending = Arena8EvolutionMoment.Find(evolution, collection);
                if (pending != null && collectionPanel.parent == root)
                    Arena8EvolutionMoment.Show(root, pending, WorldPresentationSettings.ReducedMotion);
            }
            catch (OperationCanceledException) { return; }
            catch (Exception error) { status.text = error.Message; }
            finally { busy = false; }
            collectionPanel.Add(new Button(back)
            {
                name = "coop-collection-back", text = returnTo == null ? "Back to Central Plaza" : "Back"
            });
        }

        // Requirements, availability and a before/after preview of every published
        // form. Evolution itself stays the engine's level decision; this screen
        // never grants it.
        private void OpenEvolution(WorldSceneControllerBase world, Wave1Pet pet,
            Arena8EvolutionClient.Pet evolution, Action returnTo)
        {
            var root = document.rootVisualElement;
            root.Clear();
            var panel = Arena8EvolutionPanel.Build(pet.name, pet.level, evolution);
            root.Add(panel);
            panel.Add(new Button(() => _ = OpenCollectionAsync(world, returnTo))
                { name = "coop-evolution-back", text = CampaignLocale.Text("evolution.back", "Back to collection") });
        }

        private void OpenSkills(WorldSceneControllerBase world, Wave1Pet pet, Guid instanceId, Action returnTo)
        {
            var root = document.rootVisualElement;
            root.Clear();
            var skills = new CoopSkillPanel(new CoopSkillClient(api), instanceId, pet, lifetime.Token,
                () => _ = OpenCollectionAsync(world, returnTo));
            root.Add(skills);
            _ = skills.RefreshAsync();
        }

        private void OpenArtifacts(WorldSceneControllerBase world, Wave1State collection, string petId, Action returnTo)
        {
            if (artifactScreen != null) return;
            artifactScreen = gameObject.AddComponent<Wave1CampaignScreen>();
            artifactScreen.EnterArtifactLoadout(document, api, collection, petId, () =>
            {
                CloseArtifacts();
                if (returnTo != null) returnTo();
                else ShowHub(world);
            }, allowLegacyClaim: !IsAlphaCampaign);
        }

        private void CloseArtifacts()
        {
            if (artifactScreen == null) return;
            artifactScreen.enabled = false;
            Destroy(artifactScreen);
            artifactScreen = null;
        }

        private async Task OpenArenaAsync(WorldMapDefinition map)
        {
            var root = document.rootVisualElement;
            var loading = new Label("Loading cooperative arena…");
            var back = new Button(ReturnToHub) { text = "Return to Central Plaza" };
            root.Add(loading);
            root.Add(back);
            try
            {
                var collectionTask = api.GetWave1State(lifetime.Token);
                var catalogTask = ReadCampaignAsync();
                await Task.WhenAll(collectionTask, catalogTask);
                if (loading.parent != root) return;
                campaign = gameObject.AddComponent<CoopNativeCampaignScreen>();
                campaign.Attach(document);
                campaign.Enter(api, (await collectionTask).pets, map, ReturnToHub, await catalogTask);
            }
            catch (OperationCanceledException) { }
            catch (Exception error)
            {
                if (loading.parent == root) loading.text = error.Message;
            }
        }

        private async Task<CoopCampaignCatalog> ReadCampaignAsync()
        {
            var cancellation = lifetime.Token;
            try { return await api.GetCoopCampaignCatalog(cancellation); }
            catch (OperationCanceledException) when (cancellation.IsCancellationRequested) { throw; }
            catch (Exception) { return null; }
        }

        private static void ReturnToHub() => WorldSceneFlow.Load(WorldMapCatalog.CentralPlazaSceneName);

        private void OnDestroy()
        {
            SceneManager.sceneLoaded -= SceneLoaded;
            lifetime.Cancel();
            lifetime.Dispose();
            api?.Dispose();
            if (panel != null) Destroy(panel);
        }
    }
}
