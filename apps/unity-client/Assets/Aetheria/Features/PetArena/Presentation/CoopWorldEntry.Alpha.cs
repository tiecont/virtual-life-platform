using System;
using System.IO;
using System.Threading.Tasks;
using Aetheria.PetArena.Infrastructure;
using Aetheria.World.Domain;
using Aetheria.World.Presentation;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class CoopWorldEntry
    {
#if UNITY_EDITOR || DEVELOPMENT_BUILD
        private static readonly bool PrivateAlpha =
            Array.IndexOf(Environment.GetCommandLineArgs(), "-aetheria-private-alpha") >= 0;
        internal static readonly bool IsAlphaBenchmark = PrivateAlpha &&
            Array.IndexOf(Environment.GetCommandLineArgs(), "-aetheria-pet-b-duel") >= 0;
#else
        private const bool PrivateAlpha = false;
        internal const bool IsAlphaBenchmark = false;
#endif
        internal static bool IsAlphaCampaign => PrivateAlpha && !IsAlphaBenchmark;
        private string alphaSelectionKey;
        private Wave1State alphaState;
        private bool triedAlphaResume;
        private (string MapId, string EncounterId, string PetId)? alphaEncounter;
        private WorldSceneControllerBase alphaPlaza;
        private WorldPortalGate alphaDestinationPortal;
        private VisualElement alphaHubHud;
        private Label alphaPortalHint, alphaWaypoint;
        private string alphaDestinationName;

        internal static bool RequestAlphaRoute(string mode)
        {
            var path = Environment.GetEnvironmentVariable("AETHERIA_ALPHA_ROUTE_REQUEST");
            if (!PrivateAlpha || (mode != "duel" && mode != "campaign") ||
                string.IsNullOrEmpty(path) || !Path.IsPathFullyQualified(path)) return false;
            try
            {
                using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                using (var writer = new StreamWriter(output))
                    writer.Write(mode);
                Application.Quit(0);
                return true;
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
            {
                Debug.LogWarning("Could not request another Alpha mode: " + error.GetType().Name);
                return false;
            }
        }

        internal (string MapId, string EncounterId, string PetId)? TakeAlphaEncounter()
        {
            var pending = alphaEncounter;
            alphaEncounter = null;
            return pending;
        }

        private void EnterAlphaWorld(WorldSceneControllerBase world, WorldMapDefinition map)
        {
            alphaPlaza = null;
            alphaDestinationPortal = null;
            alphaPortalHint = alphaWaypoint = null;
            alphaHubHud = null;
            AlphaPlayerPresentation.Current.Apply();
            world?.SetReducedMotion(AlphaPlayerPresentation.Current.reducedMotion);
            SetAlphaOverlay(world, true);
            if (map.Id == WorldMapCatalog.CentralPlazaId)
            {
                alphaEncounter = null;
                if (signedIn)
                {
                    _ = RefreshAlphaHubAsync(world);
                    return;
                }
                if (savedSession && !triedAlphaResume)
                {
                    triedAlphaResume = true;
                    ShowAlphaGuest(world, "Restoring your guest session…");
                    _ = LoginAsync(world, null);
                }
                else ShowGuest(world);
                return;
            }
            if (!signedIn) { ReturnToHub(); return; }
            _ = OpenAlphaArenaAsync(world, map);
        }

        private void ShowAlphaGuest(WorldSceneControllerBase world, string notice)
        {
            var body = AlphaPanel("Central Plaza");
            body.Add(new Label(notice ?? "Play as a guest. Your Pets and campaign progress are saved locally."));
            if (savedSession)
            {
                body.Add(new Button(() => _ = LoginAsync(world, null))
                    { name = "coop-restore-guest", text = "Resume guest session" });
            }
            else
            {
                var name = new TextField("Guest name") {
                    value = "Arena Guest " + Guid.NewGuid().ToString("N").Substring(0, 6), maxLength = 24
                };
                body.Add(name);
                body.Add(new Button(() => _ = LoginAsync(world, name.value))
                    { name = "coop-guest", text = "Play as guest" });
            }
            body.Add(new Button(Application.Quit) { text = "Exit" });
        }

        private async Task RefreshAlphaHubAsync(WorldSceneControllerBase world)
        {
            var body = AlphaPanel("Central Plaza");
            var status = new Label("Loading your Pets and campaign…");
            body.Add(status);
            try
            {
                var profileTask = api.GetPlayerProfile(lifetime.Token);
                var rosterTask = api.GetWave1State(lifetime.Token);
                await Task.WhenAll(profileTask, rosterTask);
                var collection = await rosterTask;
                if (body.panel == null) return;
                AlphaPlayerPresentation.Current.Remember(await profileTask);
                alphaState = collection;
                SelectedCampaignPet = RestoreAlphaSelection(collection);
                ShowAlphaHub(world);
            }
            catch (OperationCanceledException) { }
            catch (Wave1ApiException error) when (error.Status == 401)
            {
                if (body.panel == null) return;
                signedIn = false;
                savedSession = false;
                ShowAlphaGuest(world, "This guest session expired. Create a guest to continue.");
            }
            catch (Exception)
            {
                if (body.panel == null) return;
                status.text = "Your campaign could not be loaded.";
                body.Add(new Button(() => _ = RefreshAlphaHubAsync(world)) { text = "Retry" });
                body.Add(new Button(Application.Quit) { text = "Exit" });
            }
        }

        private void ShowAlphaHub(WorldSceneControllerBase world)
        {
            SetAlphaOverlay(world, false);
            alphaPlaza = world;
            if (world != null) world.PortalBlockReason = PortalBlockReason;
            var root = document.rootVisualElement;
            root.Clear();
            var hud = alphaHubHud = new VisualElement();
            hud.AddToClassList("alpha-plaza-hud");
            root.Add(hud);
            hud.Add(new Label("Central Plaza") { name = "alpha-plaza-title" });
            var selected = alphaState?.FindPet(SelectedCampaignPet);
            hud.Add(new Label(selected == null ? "Choose a Pet for your next battle."
                : $"{selected.name} · Lv {selected.level} · {alphaState.wallet.coins} coins"));
            alphaPortalHint = new Label("WASD to move · E at a portal") { name = "alpha-portal-hint" };
            hud.Add(alphaPortalHint);
            SetNextPortalWaypoint(world, root);
            var actions = new VisualElement();
            actions.AddToClassList("alpha-plaza-actions");
            hud.Add(actions);
            actions.Add(new Button(() => _ = OpenCollectionAsync(world))
                { name = "coop-pet-collection", text = "Pet collection" });
            actions.Add(new Button(() => ShowAlphaSettings(world)) { name = "alpha-settings", text = "Settings" });
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("AETHERIA_ALPHA_ROUTE_REQUEST")))
                actions.Add(new Button(() =>
                {
                    if (!RequestAlphaRoute("duel")) alphaPortalHint.text = "Could not open the Pet Duel.";
                }) { name = "alpha-open-duel", text = "Pet Duel" });
            actions.Add(new Button(Application.Quit) { text = "Exit" });
        }

        private string PortalBlockReason(WorldPortalGate portal)
        {
            if (!WorldMapCatalog.TryGetByScene(portal.TargetScene, out var map) ||
                map.Id == WorldMapCatalog.CentralPlazaId) return null;
            if (alphaState == null) return "Campaign availability is loading.";
            return IsAlphaMapOpen(map.Id) ? null : map.DisplayName + " · Clear the previous chapter to unlock.";
        }

        private bool IsAlphaMapOpen(string mapId) =>
            alphaState?.campaign?.nextMapId == mapId ||
            Array.Exists(alphaState?.campaign?.clearedMaps ?? Array.Empty<string>(), id => id == mapId);

        private void SetNextPortalWaypoint(WorldSceneControllerBase world, VisualElement root)
        {
            alphaDestinationPortal = null;
            if (world == null || !WorldMapCatalog.TryGet(alphaState?.campaign?.nextMapId, out var next)) return;
            foreach (var gate in world.Portals)
            {
                if (gate == null || !gate.Interactable || gate.TargetScene != next.SceneName) continue;
                alphaDestinationPortal = gate;
                alphaDestinationName = next.DisplayName;
                alphaWaypoint = new Label(next.DisplayName) {
                    name = "alpha-next-portal-waypoint", pickingMode = PickingMode.Ignore
                };
                alphaWaypoint.AddToClassList("alpha-portal-waypoint");
                alphaWaypoint.style.visibility = Visibility.Hidden;
                root.Add(alphaWaypoint);
                break;
            }
        }

        private void Update()
        {
            if (alphaPlaza == null || alphaPortalHint?.panel == null) return;
            var nearby = alphaPlaza.FindPortalInRange();
            string text = "WASD to move · E at a portal";
            if (alphaDestinationPortal != null && alphaPlaza.Player != null)
            {
                var offset = alphaDestinationPortal.transform.position - alphaPlaza.Player.transform.position;
                offset.y = 0;
                var distance = Mathf.CeilToInt(offset.magnitude);
                text = nearby == alphaDestinationPortal
                    ? "Press E · Enter " + alphaDestinationName
                    : alphaDestinationName + " · " + MoveDirections(offset) + " · " + distance + " m";
                PlacePortalWaypoint(nearby == alphaDestinationPortal);
            }
            if (nearby != null && nearby != alphaDestinationPortal)
            {
                var nearbyText = PortalBlockReason(nearby) ?? "Press E · Enter " + nearby.Label;
                text = alphaDestinationPortal == null ? nearbyText : text + "\n" + nearbyText;
            }
            if (alphaPortalHint.text != text) alphaPortalHint.text = text;
        }

        private static string MoveDirections(Vector3 offset)
        {
            // WorldPlayerMotor uses +Z=W, +X=D regardless of the camera view.
            var x = Mathf.Abs(offset.x);
            var z = Mathf.Abs(offset.z);
            if (x < z * .42f) return offset.z > 0 ? "Hold W" : "Hold S";
            if (z < x * .42f) return offset.x > 0 ? "Hold D" : "Hold A";
            var longitudinal = offset.z > 0 ? "W" : "S";
            var lateral = offset.x > 0 ? "D" : "A";
            return "Hold " + longitudinal + " + " + lateral;
        }

        private void PlacePortalWaypoint(bool inRange)
        {
            if (alphaWaypoint?.panel == null) return;
            var camera = alphaPlaza.CameraRig?.Camera;
            var position = alphaDestinationPortal.transform.position;
            alphaWaypoint.text = inRange ? "E · " + alphaDestinationName : alphaDestinationName;
            bool placed = camera != null &&
                (TryPositionWaypoint(camera, position + Vector3.up * 2.9f) ||
                    TryPositionWaypoint(camera, position + Vector3.up * .45f));
            alphaWaypoint.style.visibility = placed ? Visibility.Visible : Visibility.Hidden;
        }

        private bool TryPositionWaypoint(Camera camera, Vector3 anchor)
        {
            var viewport = camera.WorldToViewportPoint(anchor);
            if (viewport.z <= 0 || viewport.x < 0 || viewport.x > 1 || viewport.y < 0 || viewport.y > 1) return false;
            var root = document.rootVisualElement;
            var point = RuntimePanelUtils.CameraTransformWorldToPanel(alphaWaypoint.panel, anchor, camera);
            var local = root.WorldToLocal(point);
            // Match the fixed marker size in the stylesheet when checking the HUD and view edges.
            var bounds = new Rect(local.x - 94, local.y - 29, 188, 29);
            if (bounds.xMin < 4 || bounds.yMin < 4 || bounds.xMax > root.layout.width - 4 ||
                bounds.yMax > root.layout.height - 4 || alphaHubHud.worldBound.Overlaps(root.LocalToWorld(bounds)))
                return false;
            alphaWaypoint.style.left = bounds.x;
            alphaWaypoint.style.top = bounds.y;
            return true;
        }

        private async Task OpenAlphaArenaAsync(WorldSceneControllerBase world, WorldMapDefinition map)
        {
            var body = AlphaPanel(map.DisplayName);
            var status = new Label("Loading campaign availability…");
            body.Add(status);
            body.Add(new Button(ReturnToHub) { name = "alpha-return-plaza", text = "Return to Central Plaza" });
            try
            {
                var collection = await api.GetWave1State(lifetime.Token);
                if (body.panel == null) return;
                alphaState = collection;
                SelectedCampaignPet = RestoreAlphaSelection(collection);
                if (!IsAlphaMapOpen(map.Id))
                {
                    status.text = "Clear the previous chapter to unlock this arena.";
                    return;
                }
                var pet = collection.FindPet(SelectedCampaignPet);
                status.text = pet == null ? "Choose an owned Pet before entering."
                    : pet.name + " · Clear both encounters to unlock the next chapter.";
                body.Add(new Button(() => _ = OpenCollectionAsync(world, () => _ = OpenAlphaArenaAsync(world, map)))
                    { text = pet == null ? "Choose Pet" : "Change Pet" });
                var normal = new Button(() => EnterAlphaEncounter(map.Id, map.Id + "-regular", pet))
                    { name = "alpha-arena-regular", text = "Regular encounter" };
                var boss = new Button(() => EnterAlphaEncounter(map.Id, map.Id + "-boss", pet))
                    { name = "alpha-arena-boss", text = "Boss encounter" };
                normal.SetEnabled(pet != null);
                boss.SetEnabled(pet != null);
                body.Add(normal);
                body.Add(boss);
                body.Add(new Button(() =>
                {
                    document.rootVisualElement.Clear();
                    _ = OpenArenaAsync(map);
                }) { name = "alpha-arena-coop", text = "Cooperative rooms" });
                await AddAlphaRecruitmentAsync(body, map.Id, pet);
            }
            catch (OperationCanceledException) { }
            catch (Exception)
            {
                if (body.panel == null) return;
                status.text = "Campaign availability could not be loaded.";
                body.Add(new Button(() => _ = OpenAlphaArenaAsync(world, map)) { text = "Retry" });
            }
        }

        private async Task AddAlphaRecruitmentAsync(VisualElement body, string mapId, Wave1Pet pet)
        {
            Arena8RecruitmentCatalog catalog;
            try { catalog = await api.GetRecruitmentCatalog(lifetime.Token); }
            catch (Wave1ApiException error) when (error.Status == 404 || error.Status == 503) { return; }
            if (body.panel == null || catalog?.routes == null) return;
            var list = new ScrollView();
            list.style.maxHeight = 220;
            foreach (var route in catalog.routes)
            {
                if (route.mapId != mapId) continue;
                var id = route.id;
                var action = new Button(() => EnterAlphaEncounter(mapId, id, pet)) {
                    text = "Recruitment · " + route.name + (route.cleared ? " · Cleared" : "")
                };
                action.SetEnabled(pet != null && route.canEnterSolo);
                list.Add(action);
            }
            if (list.contentContainer.childCount > 0) body.Add(list);
        }

        private void EnterAlphaEncounter(string mapId, string encounterId, Wave1Pet pet)
        {
            if (pet == null || WorldSceneFlow.IsLoading) return;
            alphaEncounter = (mapId, encounterId, pet.petId);
            if (!WorldSceneFlow.Load("PetArenaPve")) alphaEncounter = null;
        }

        private void ShowAlphaSettings(WorldSceneControllerBase world)
        {
            SetAlphaOverlay(world, true);
            var panel = AlphaPanel("Settings");
            panel.AddToClassList("alpha-settings-panel");
            var body = new ScrollView(ScrollViewMode.Vertical);
            panel.Add(body);
            AddAvatarSettings(body);
            var prefs = AlphaPlayerPresentation.Current;
            var volume = new Slider("Volume", 0, 1) { value = prefs.volume, name = "alpha-volume" };
            volume.RegisterValueChangedCallback(change => { prefs.volume = change.newValue; prefs.Save(); });
            body.Add(volume);
            void AddToggle(string title, string id, bool value, Action<bool> changed)
            {
                var toggle = new Toggle(title) { name = id, value = value };
                toggle.RegisterValueChangedCallback(change => { changed(change.newValue); prefs.Save(); });
                body.Add(toggle);
            }
            AddToggle("Mute", "alpha-mute", prefs.muted, value => prefs.muted = value);
            AddToggle("Reduced motion", "alpha-reduced-motion", prefs.reducedMotion, value =>
            {
                prefs.reducedMotion = value;
                world?.SetReducedMotion(value);
            });
            AddToggle("Battle effects", "alpha-effects", prefs.effects, value => prefs.effects = value);
            AddToggle("Double animation speed", "alpha-double-speed", prefs.speed == 2,
                value => prefs.speed = value ? 2 : 1);
            CampaignLocale.AddSelector(body, () => ShowAlphaSettings(world));
            body.Add(new Button(() =>
            {
                PlayerPrefs.Save();
                ShowAlphaHub(world);
            }) { text = "Back to Central Plaza" });
        }

        private VisualElement AlphaPanel(string title)
        {
            var root = document.rootVisualElement;
            root.Clear();
            var panel = new VisualElement();
            panel.AddToClassList("arena-panel");
            panel.AddToClassList("alpha-panel");
            CampaignLocale.ApplyFont(panel);
            root.Add(panel);
            var heading = new Label(title);
            heading.AddToClassList("arena-title");
            panel.Add(heading);
            return panel;
        }

        private static void SetAlphaOverlay(WorldSceneControllerBase world, bool open)
        {
            if (world == null) return;
            world.InputLocked = open;
            if (world.TryGetComponent<WorldHud>(out var hud)) hud.enabled = false;
        }

        private string RestoreAlphaSelection(Wave1State collection)
        {
            var saved = PlayerPrefs.GetString(alphaSelectionKey, "");
            if (string.IsNullOrEmpty(saved)) return null;
            return Array.Find(collection.pets, pet => AlphaPetKey(pet) == saved)?.petId;
        }

        private void SaveAlphaSelection(Wave1Pet pet)
        {
            PlayerPrefs.SetString(alphaSelectionKey, AlphaPetKey(pet));
            PlayerPrefs.Save();
        }

        private static string AlphaPetKey(Wave1Pet pet) =>
            !string.IsNullOrEmpty(pet.ownedPetInstanceId) ? pet.ownedPetInstanceId : pet.petId;
    }
}
