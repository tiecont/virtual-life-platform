using System;
using System.Collections;
using System.Collections.Generic;
using Unity.Profiling;
using Unity.Profiling.LowLevel.Unsafe;
using UnityEngine;
using UnityEngine.Profiling;
using UnityEngine.Rendering;

namespace Aetheria.PetArena.Presentation
{
    [Serializable]
    internal sealed class ArenaFrameReport
    {
        public string scope;
        public string unity = Application.unityVersion, processor = SystemInfo.processorType,
            renderer = GraphicsSettings.currentRenderPipeline?.GetType().Name ?? "Built-in",
            gpu = SystemInfo.graphicsDeviceName, graphicsApi = SystemInfo.graphicsDeviceType.ToString();
        public int width = Screen.width, height = Screen.height, vSync = QualitySettings.vSyncCount,
            targetFps = Application.targetFrameRate, samples;
        public double seconds, frameTimeP50Ms = -1, frameTimeP95Ms = -1, averageFps = -1;
        public long peakUnityAllocatedBytes = -1, peakUnityGraphicsBytes = -1;
        public ArenaFrameCounter drawCalls, triangles;
    }

    [Serializable]
    internal sealed class ArenaFrameCounter
    {
        public int samples;
        public double mean = -1;
        public long peak = -1;
        private double total;

        public void Sample(ProfilerRecorder counter)
        {
            if (!counter.Valid || counter.Count == 0) return;
            var value = counter.LastValue;
            if (value < 0) return;
            samples++;
            total += value;
            peak = Math.Max(peak, value);
        }

        public void Finish()
        {
            if (samples > 0) mean = total / samples;
        }
    }

    internal sealed class ArenaFrameSampler : IDisposable
    {
        private readonly ArenaFrameReport report = new();
        private readonly List<double> intervals = new(4096);
        private readonly ProfilerRecorder draws, triangles, graphicsMemory;
        private double elapsedMs;

        public ArenaFrameSampler(string scope)
        {
            report.scope = scope;
            report.drawCalls = new ArenaFrameCounter();
            report.triangles = new ArenaFrameCounter();
            var handles = new List<ProfilerRecorderHandle>();
            ProfilerRecorderHandle.GetAvailable(handles);
            draws = StartCounter(handles, ProfilerCategory.Render, "Draw Calls Count");
            triangles = StartCounter(handles, ProfilerCategory.Render, "Triangles Count");
            graphicsMemory = StartCounter(handles, ProfilerCategory.Memory, "Gfx Used Memory");
        }

        private static ProfilerRecorder StartCounter(List<ProfilerRecorderHandle> handles, ProfilerCategory category, string name)
        {
            foreach (var handle in handles)
            {
                var description = ProfilerRecorderHandle.GetDescription(handle);
                if (description.Category.Name == category.Name && description.Name == name)
                    return new ProfilerRecorder(handle, 1, ProfilerRecorderOptions.Default | ProfilerRecorderOptions.StartImmediately);
            }
            return default;
        }

        public IEnumerator Record()
        {
            double previous = Time.realtimeSinceStartupAsDouble;
            while (true)
            {
                yield return null;
                double current = Time.realtimeSinceStartupAsDouble;
                double interval = (current - previous) * 1000;
                previous = current;
                if (interval <= 0) continue;
                intervals.Add(interval);
                elapsedMs += interval;
                var allocated = Profiler.GetTotalAllocatedMemoryLong();
                if (allocated > 0) report.peakUnityAllocatedBytes = Math.Max(report.peakUnityAllocatedBytes, allocated);
                if (graphicsMemory.Valid && graphicsMemory.Count > 0 && graphicsMemory.LastValue > 0)
                    report.peakUnityGraphicsBytes = Math.Max(report.peakUnityGraphicsBytes, graphicsMemory.LastValue);
                report.drawCalls.Sample(draws);
                report.triangles.Sample(triangles);
            }
        }

        public ArenaFrameReport Finish()
        {
            report.drawCalls.Finish();
            report.triangles.Finish();
            report.samples = intervals.Count;
            if (intervals.Count == 0) return report;
            report.seconds = elapsedMs / 1000;
            report.averageFps = intervals.Count / report.seconds;
            intervals.Sort();
            report.frameTimeP50Ms = intervals[(int)Math.Ceiling(intervals.Count * .50) - 1];
            report.frameTimeP95Ms = intervals[(int)Math.Ceiling(intervals.Count * .95) - 1];
            return report;
        }

        public void Dispose()
        {
            if (draws.Valid) draws.Dispose();
            if (triangles.Valid) triangles.Dispose();
            if (graphicsMemory.Valid) graphicsMemory.Dispose();
        }
    }
}
