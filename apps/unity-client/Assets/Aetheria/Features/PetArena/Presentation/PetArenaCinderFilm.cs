using System;
using Aetheria.Icarus;
using Aetheria.PetArena.Vfx;
using UnityEngine;
using UnityEngine.SceneManagement;
using Cue = Aetheria.Icarus.IcarusFirstPlayableActor.ActionCue;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class PetArenaMvpController
    {
        private const string FilmArgument = "-aetheria-icarus-cinder-film";
        private static bool CinderFilmRequested { get; set; }
        private static bool CinderFilmOnce { get; set; }

        private bool filmReady, filmRunning, filmGuarding, filmShot, filmEnded, filmPlayRequested;
        private float filmStarted;
        private GUIStyle filmTitle, filmControls;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void SelectCinderFilm()
        {
            if (Application.isEditor) return;
            var args = Environment.GetCommandLineArgs();
            CinderFilmRequested = Array.IndexOf(args, FilmArgument) >= 0;
            if (!CinderFilmRequested) return;
            CinderFilmOnce = Array.IndexOf(args, "-aetheria-icarus-film-once") >= 0;
            // Direct argv is also supported when launched from a campaign shell.
            // Disable all environment-driven connection bootstraps in this process.
            foreach (var key in new[] {
                "AETHERIA_COOP_ADMISSION", "AETHERIA_COOP_API", "AETHERIA_NATIVE_DEV_CONFIG",
                "AETHERIA_WAVE1_API", "AETHERIA_ARENA8_API", Arena8CampaignScreen.NativeOriginVariable
            })
                Environment.SetEnvironmentVariable(key, null);
        }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void LoadCinderFilmStage()
        {
            if (CinderFilmRequested && SceneManager.GetActiveScene().name != "PetArenaPve")
                SceneManager.LoadSceneAsync("PetArenaPve");
        }

        private void OpenCinderFilm()
        {
            if (firstPlayableIcarus == null || privateWardenPrefab == null || !firstPlayableIcarus.HasPrivateArrow)
            {
                Debug.LogError("[Icarus film] This player lacks the private Icarus, Pyrecrown, or solar arrow assets.");
                Application.Quit(2);
                return;
            }

            gameObject.name = "Offline Icarus cinematic study";
            reducedMotion = false;
            BuildPlayer();
            BuildEnemy();
            BuildLightingAndCamera();
            PresentFixedNativeBattle("cinder-terraces");
            ShowCinderWarden(true);
            cinderAura = new CinderBattleAura(playerRoot, enemyRoot, wardenCrest);
            var effects = PrivateEffects();
            ConfigurePrivateBossScore(effects.Audio, WardenId);
            effects.SetArenaAmbience(ArenaAmbience.Fire);
            // Cold shader and texture uploads can span several seconds on software
            // rendering. Wait for the splash and the actual stage to reach the screen.
            StartCoroutine(WaitForFilmStage());
        }

        private System.Collections.IEnumerator WaitForFilmStage()
        {
            while (!UnityEngine.Rendering.SplashScreen.isFinished) yield return null;
            yield return new WaitForEndOfFrame();
            yield return new WaitForEndOfFrame();
            filmReady = true;
        }

        private void StartCinderFilm()
        {
            var camera = Camera.main;
            if (camera == null) return;
            firstPlayableIcarus.ReturnToIdle(true);
            firstPlayableIcarus.FaceCinderEntry(CampaignEffectPosition, camera);
            firstPlayableIcarus.PlayAction(Cue.Intro);
            firstPlayableIcarus.BeginCinematicStudy(camera, CampaignEffectPosition);
            var effects = PrivateEffects();
            effects.BeginCombat(ArenaCombatScore.None);
            effects.BeginCombat(ArenaCombatScore.Boss);
            cinderAura.Present(false, false, false);
            telegraph = false;
            PlayWarden(wardenIdle);
            filmStarted = Time.unscaledTime;
            filmRunning = true;
            filmGuarding = filmShot = filmEnded = false;
        }

        private void UpdateCinderFilm()
        {
            if (!filmReady) return;
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                Application.Quit();
                return;
            }
            UpdateWardenMotion();
            if (filmPlayRequested || Input.GetKeyDown(KeyCode.R) ||
                (!filmRunning && (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.Return))))
            {
                filmPlayRequested = false;
                StartCinderFilm();
                return;
            }
            if (!filmRunning) return;

            var elapsed = Time.unscaledTime - filmStarted;
            if (!filmShot && elapsed >= IcarusUltimateCinematic.StudyShotTime)
            {
                filmShot = true;
                firstPlayableIcarus.PlayCinematicStudyShot(CampaignEffectPosition,
                    IcarusUltimateCinematic.StudyPlaybackRate, PresentCinderFilmImpact);
            }
            if (!filmGuarding && elapsed >= IcarusUltimateCinematic.StudyGuardTime)
            {
                filmGuarding = true;
                telegraph = true;
                PlayWarden(wardenSkill);
                cinderAura.Present(true, false, false);
            }
            if (elapsed < IcarusUltimateCinematic.StudyEnd + .17f) return;
            filmRunning = false;
            filmEnded = true;
            cinderAura.Present(false, false, false);
            PrivateEffects().BeginCombat(ArenaCombatScore.None);
            Debug.Log("[Icarus film] Offline study complete");
            if (CinderFilmOnce) Application.Quit();
        }

        private void PresentCinderFilmImpact()
        {
            if (!filmRunning) return;
            telegraph = false;
            PlayWarden(wardenHit);
            cinderAura.Present(false, true, false);
            var effects = PrivateEffects();
            effects.Vfx.AttackImpact(ArenaElement.Fire, CampaignEffectPosition, ArenaImpactStrength.Strong);
            effects.Vfx.PlayElement(ArenaElement.Fire, CampaignEffectPosition);
            effects.Audio.Play(ArenaAudioCue.FireZone);
            Debug.Log(FormattableString.Invariant($"[Icarus film] {Time.unscaledTime - filmStarted:F2}s solar arrow reached the Warden"));
        }

        private void DrawCinderFilmLabel()
        {
            if (!filmReady) return;
            filmTitle ??= new GUIStyle(GUI.skin.label) {
                fontSize = 18, fontStyle = FontStyle.Bold, normal = { textColor = new Color(1f, .91f, .71f) }
            };
            filmControls ??= new GUIStyle(GUI.skin.label) {
                fontSize = 14, alignment = TextAnchor.MiddleRight, normal = { textColor = Color.white }
            };
            float barY = Screen.height - 44f;
            var tint = GUI.color;
            GUI.color = new Color(.045f, .028f, .075f, .84f);
            GUI.DrawTexture(new Rect(0, barY, Screen.width, 44f), Texture2D.whiteTexture);
            GUI.color = tint;
            GUI.Label(new Rect(18f, barY + 8f, 430f, 28f), "Cinematic study · Icarus × Cinder Warden", filmTitle);
            if (!filmRunning)
            {
                if (GUI.Button(new Rect(Screen.width - 198f, barY + 5f, 180f, 34f),
                        filmEnded ? "Xem lại  ·  Space" : "Xem phim  ·  Space"))
                    filmPlayRequested = true;
            }
            else if (!CinderFilmOnce)
                GUI.Label(new Rect(Screen.width - 188f, barY + 8f, 170f, 28f), "R  Replay   ·   Esc  Exit", filmControls);
        }
    }
}
