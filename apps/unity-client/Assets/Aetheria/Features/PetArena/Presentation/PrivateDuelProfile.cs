#if UNITY_EDITOR || DEVELOPMENT_BUILD
using System;
using System.Collections;
using System.IO;
using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    internal sealed class PrivateDuelProfile : MonoBehaviour
    {
        private ArenaFrameSampler sampler;
        private Coroutine recording;
        private string output;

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
            profile.StartCoroutine(profile.Measure(layout));
        }

        private IEnumerator Measure(bool layout)
        {
            yield return new WaitForSecondsRealtime(1);
            sampler = new ArenaFrameSampler(layout ? "Private board replay" : "Private duel player");
            recording = StartCoroutine(sampler.Record());
            yield return new WaitForSecondsRealtime(10);
            Finish();
        }

        private void Finish()
        {
            if (sampler == null) return;
            StopCoroutine(recording);
            try
            {
                using var stream = new FileStream(output, FileMode.CreateNew, FileAccess.Write);
                using var writer = new StreamWriter(stream);
                writer.Write(JsonUtility.ToJson(sampler.Finish(), true));
            }
            finally { sampler.Dispose(); sampler = null; }
        }

        private void OnDestroy() => Finish();
    }
}
#endif
