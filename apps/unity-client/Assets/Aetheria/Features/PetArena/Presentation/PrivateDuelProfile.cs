#if UNITY_EDITOR || DEVELOPMENT_BUILD
using System;
using System.Collections;
using System.IO;
using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    internal sealed class PrivateDuelProfile : MonoBehaviour
    {
        private static PrivateDuelProfile active;
        private ArenaFrameSampler sampler;
        private Coroutine recording;
        private string output;
        private bool started;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Open()
        {
            var args = Environment.GetCommandLineArgs();
            int index = Array.IndexOf(args, "-aetheria-duel-profile");
            if (index < 0 || index + 1 >= args.Length || !Path.IsPathRooted(args[index + 1])) return;
            bool layout = Array.IndexOf(args, "-aetheria-b-duel-layout") >= 0;
            if (!layout && Array.IndexOf(args, "-aetheria-pet-b-duel") < 0) return;
            var host = new GameObject("Private duel frame measurements");
            var profile = host.AddComponent<PrivateDuelProfile>();
            profile.output = args[index + 1];
            DontDestroyOnLoad(host);
            active = profile;
            if (layout) profile.StartCoroutine(profile.Measure(true));
        }

        internal static void OnMatchOpened()
        {
            if (active == null || active.started) return;
            active.started = true;
            active.StartCoroutine(active.Measure(false));
        }

        internal static void OnMatchSettled()
        {
            if (active?.sampler != null) active.Finish(completed: true);
        }

        internal static void OnLiveReceipt(bool effectsEnabled)
        {
            if (effectsEnabled) OnMatchOpened();
        }

        private IEnumerator Measure(bool layout)
        {
            if (layout) yield return new WaitForSecondsRealtime(1);
            sampler = new ArenaFrameSampler(layout ? "Private board replay" : "Private duel from board opening through settlement");
            recording = StartCoroutine(sampler.Record());
            if (!layout) yield break;
            yield return new WaitForSecondsRealtime(10);
            Finish();
        }

        private void Finish(bool completed = false)
        {
            if (sampler == null) return;
            StopCoroutine(recording);
            try
            {
                using var stream = new FileStream(output, FileMode.CreateNew, FileAccess.Write);
                using var writer = new StreamWriter(stream);
                var report = sampler.Finish();
                if (!completed && started) report.scope = "Partial private duel, exited before settlement";
                writer.Write(JsonUtility.ToJson(report, true));
            }
            finally { sampler.Dispose(); sampler = null; }
        }

        private void OnDestroy()
        {
            if (active == this) active = null;
            Finish();
        }
    }
}
#endif
