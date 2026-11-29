using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Aetheria.Icarus;
using Aetheria.Networking;
using Aetheria.PetArena.Infrastructure;
using Aetheria.World.Presentation;
using Unity.Profiling;
using Unity.Profiling.LowLevel.Unsafe;
using UnityEngine;
using UnityEngine.Profiling;
using UnityEngine.Rendering;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class Arena8CampaignScreen
    {
        private const string CinderBossId = "cinder-terraces-warden";

        [Serializable]
        private sealed class CinderProof
        {
            public string status = "incomplete", matchId, pet, boss, configDigest, contentHash;
            public int rulesetVersion, level, terminalVersion;
            public bool fixtureAssisted;
            public string outcome;
            public CinderReceipt[] receipts;
            public CinderFrame[] frames;
            public Arena8Settlement settlement;
            public CinderPerformance performance;
        }

        [Serializable]
        private sealed class CinderReceipt
        {
            public string action, receiptId, phase, fireZonePresentation;
            public int beforeVersion, version, first = -1, second = -1, turn, fireZoneTurns;
            public int mana, rage, manaBefore, rageBefore, bossPhase, bossPhaseBefore, cascades;
            public int[] fireZoneCells;
            public uint bossHealthBefore, bossHealth, playerHealth, bossShield, bossShieldBefore;
            public bool liveActionCue, normalAttack, bossAttack;
            public long utcMs;
        }

        [Serializable]
        private sealed class CinderFrame
        {
            public string file;
            public int version;
            public long utcMs;
            public double secondsSinceReceipt;
            public bool cinematicVisible;
        }

        [Serializable]
        private sealed class CinderPerformance
        {
            public string scope = "Start submission through terminal presentation during automated capture";
            public string unity = Application.unityVersion, processor = SystemInfo.processorType,
                renderer = GraphicsSettings.currentRenderPipeline?.GetType().Name ?? "Built-in",
                gpu = SystemInfo.graphicsDeviceName, graphicsApi = SystemInfo.graphicsDeviceType.ToString();
            public int width = Screen.width, height = Screen.height, vSync = QualitySettings.vSyncCount,
                targetFps = Application.targetFrameRate, samples;
            public double seconds, frameTimeP50Ms = -1, frameTimeP95Ms = -1, averageFps = -1;
            public long peakUnityAllocatedBytes = -1, peakUnityGraphicsBytes = -1;
            public CinderCounter drawCalls, triangles;
        }

        [Serializable]
        private sealed class CinderCounter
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

        private sealed class CinderPerformanceSampler : IDisposable
        {
            private readonly CinderPerformance report = new();
            private readonly List<double> intervals = new(4096);
            private readonly ProfilerRecorder draws, triangles, graphicsMemory;
            private double elapsedMs;

            public CinderPerformanceSampler()
            {
                report.drawCalls = new CinderCounter();
                report.triangles = new CinderCounter();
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

            public CinderPerformance Finish()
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

        private async Task CaptureIcarusCinder()
        {
            if (!Debug.isDebugBuild || !UsesFunctionalBoard || !Uri.TryCreate(
                    Environment.GetEnvironmentVariable("AETHERIA_ARENA8_NATIVE"), UriKind.Absolute, out var origin) ||
                !origin.IsLoopback || stage?.FirstPlayableIcarus == null)
                throw new InvalidOperationException("Cinder capture requires the private Icarus development player and loopback platform.");
            var token = lifetime.Token;
            selectedPet = IcarusSignaturePresentation.PetId;
            if (state?.FindPet(selectedPet)?.level != 60)
                throw new InvalidOperationException("The disposable launch must already grant exactly one level-60 Icarus.");
            bool fixtureAssisted = NativeArgument("-aetheria-icarus-cinder-capture-fixture");
            var proof = new CinderProof { pet = selectedPet, boss = CinderBossId, fixtureAssisted = fixtureAssisted };
            var receipts = new List<CinderReceipt>();
            var frames = new List<CinderFrame>();
            var document = GetComponent<UIDocument>().rootVisualElement;
            bool oldMotion = WorldPresentationSettings.ReducedMotion;
            WorldPresentationSettings.ReducedMotion = false;
            Debug.developerConsoleVisible = false;
            CinderPerformanceSampler sampler = null;
            Coroutine sampling = null;
            try
            {
                await AllocateFunctional("cinder-terraces", "cinder-terraces-boss", automated: true);
                functionalHud.ExternallyDriven = true;
                functionalHud.enabled = true;
                var view = functionalSession.State.Coop;
                if (view.BossId != CinderBossId || view.Own.PetId != selectedPet || view.Own.Level != 60 ||
                    view.Participants.Count != 1 || view.RulesetVersion != CoopNativeView.SoloSharedJewelVersion)
                    throw new InvalidOperationException("The allocation did not pin the native solo Cinder Warden and Icarus.");
                proof.matchId = matchId;
                proof.configDigest = view.ConfigDigest;
                proof.contentHash = view.ContentHash;
                proof.rulesetVersion = view.RulesetVersion;
                proof.level = view.Own.Level;

                async Task Frame(string file, double since)
                {
                    frames.Add(new CinderFrame { file = file, version = checked((int)functionalSession.State.Coop.Version),
                        utcMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                        secondsSinceReceipt = since >= 0 ? Time.realtimeSinceStartupAsDouble - since : -1,
                        cinematicVisible = document.Q<Button>("icarus-ultimate-skip") != null });
                    await CaptureNative(file);
                }

                await Frame("cinder-01-admitted.png", -1);
                sampler = new CinderPerformanceSampler();
                sampling = StartCoroutine(sampler.Record());
                var start = await SubmitCinder(() => functionalSession.StartAsync(token), token);
                receipts.Add(CinderReceiptFor("start", view, start));
                view = start.Coop;
                functionalHud.Refresh();
                var introStarted = Time.realtimeSinceStartupAsDouble;
                await Task.Delay(480, token);
                await Frame("cinder-02-intro.png", introStarted);
                await WaitForCinderBeat(introStarted, .93, token);
                await Frame("cinder-02-warden.png", introStarted);
                await WaitForCinderBeat(introStarted, 1.49, token);
                await Frame("cinder-02-duel.png", introStarted);
                await WaitForCinderBeat(introStarted, 1.94, token);
                await Frame("cinder-02a-battle-ready.png", introStarted);
                await WaitForCinderBeat(introStarted, 3.42, token);
                await Frame("cinder-02b-battle-breath.png", introStarted);

                bool fireZoneCommitted = false, ultimateCommitted = false;
                bool fireZoneShown = false, ultimateShown = false;
                bool normalCommitted = false, skillCommitted = false;
                var guards = 0;
                for (int step = 0; step < 100 && !view.Terminal; step++)
                {
                    if (functionalSession.RequiresReconnect)
                    {
                        view = (await functionalSession.ReconnectAsync(token)).Coop;
                        functionalHud.Refresh();
                        if (view.Terminal) break;
                    }
                    bool chargeMana = !fireZoneCommitted;
                    bool chargeRage = !ultimateCommitted;
                    var previous = view;
                    bool findNormal = fixtureAssisted && !normalCommitted;
                    var best = BestCinderSwap(view, chargeMana, chargeRage, findNormal);
                    var first = -1;
                    var second = -1;
                    string action;
                    Func<Task<PlayState>> submit;
                    if (fixtureAssisted && normalCommitted && !skillCommitted && Ready(CoopNativeView.Skill))
                    {
                        action = CoopNativeIntent.Skill;
                        submit = () => functionalSession.SkillAsync(token);
                    }
                    else if (chargeMana && (!fixtureAssisted || skillCommitted) && Ready(CoopNativeView.FireZone))
                    {
                        action = CoopNativeIntent.FireZone;
                        submit = () => functionalSession.FireZoneAsync(token);
                    }
                    else if (chargeRage && view.Own.UltimateReady &&
                        (fixtureAssisted ? fireZoneCommitted : !chargeMana || best.mana == 0))
                    {
                        action = CoopNativeIntent.Ultimate;
                        submit = () => functionalSession.UltimateAsync(token);
                    }
                    else if (!fixtureAssisted && !chargeMana && !chargeRage && Ready(CoopNativeView.Signature))
                    {
                        action = CoopNativeIntent.Signature;
                        submit = () => functionalSession.SignatureAsync(token);
                    }
                    else if (!chargeMana && !chargeRage && Ready(CoopNativeView.Skill))
                    {
                        action = CoopNativeIntent.Skill;
                        submit = () => functionalSession.SkillAsync(token);
                    }
                    else if (best.first < 0 || (chargeRage && !chargeMana && guards < 8 &&
                        best.rage == 0 && view.Own.Health > view.Own.MaxHealth / 2 && Ready(CoopNativeView.Guard)))
                    {
                        action = Ready(CoopNativeView.Guard) ? CoopNativeIntent.Guard : CoopNativeIntent.EndTurn;
                        if (action == CoopNativeIntent.EndTurn && !view.CanEndTurn)
                            throw new InvalidOperationException("The committed Cinder board offered no legal move.");
                        submit = action == CoopNativeIntent.Guard ? () => functionalSession.GuardAsync(token)
                            : () => functionalSession.EndTurnAsync(token);
                        guards++;
                    }
                    else
                    {
                        action = CoopNativeIntent.Swap;
                        (first, second) = (best.first, best.second);
                        submit = () => functionalSession.SwapAsync(first, second, token);
                    }

                    if (action == CoopNativeIntent.FireZone || action == CoopNativeIntent.Ultimate)
                        await Frame(action == CoopNativeIntent.FireZone ? "cinder-fire-zone-ready.png" : "cinder-ultimate-ready.png", -1);
                    var accepted = await SubmitCinder(submit, token);
                    var receipt = CinderReceiptFor(action, previous, accepted);
                    receipt.first = first;
                    receipt.second = second;
                    if (action == CoopNativeIntent.FireZone)
                    {
                        if (accepted.HasCommittedUltimate)
                            throw new InvalidOperationException("The FIRE_ZONE receipt incorrectly selected the Ultimate cinematic.");
                        fireZoneCommitted = true;
                        receipt.liveActionCue = accepted.HasCommittedFireZone;
                    }
                    else if (action == CoopNativeIntent.Ultimate)
                    {
                        if (accepted.HasCommittedFireZone)
                            throw new InvalidOperationException("The Ultimate receipt incorrectly selected FIRE_ZONE.");
                        ultimateCommitted = true;
                        receipt.liveActionCue = accepted.HasCommittedUltimate;
                    }
                    normalCommitted |= receipt.normalAttack;
                    skillCommitted |= action == CoopNativeIntent.Skill;
                    receipts.Add(receipt);
                    view = accepted.Coop;
                    double presentationStarted = Time.realtimeSinceStartupAsDouble;
                    functionalHud.Refresh();

                    bool Ready(string kind) => view.Abilities.Any(ability => ability.Kind == kind && ability.Ready);

                    if (action == CoopNativeIntent.FireZone && accepted.HasCommittedFireZone)
                    {
                        await WaitForCinderBeat(presentationStarted, 1.03, token);
                        if (view.Terminal)
                        {
                            // The reducer may apply Burn and end the match in the same
                            // command. Retain the receipt and settle the terminal state.
                            receipt.fireZonePresentation = "terminal-outcome";
                            await Frame("cinder-fire-zone-terminal-commit.png", presentationStarted);
                        }
                        else
                        {
                            await Frame("cinder-fire-zone-cast.png", presentationStarted);
                            await WaitForCommittedCinderPresentation(presentationStarted, .72, token);
                            var displayed = document.Query<Button>(className: "coop-fire-zone-tile").ToList();
                            if (view.FireZoneActiveTurns <= 0 || view.FireZoneCells.Count == 0 ||
                                document.Q<Label>("coop-fire-zone") == null || displayed.Count != view.FireZoneCells.Count ||
                                !view.FireZoneCells.All(cell => displayed.Any(button =>
                                    button.name == CoopNativePresentation.CellPrefix + cell)))
                                throw new InvalidOperationException("FIRE_ZONE did not display its committed active cells.");
                            await Frame("cinder-fire-zone-committed.png", presentationStarted);
                            receipt.fireZonePresentation = "active-board";
                            fireZoneShown = true;
                        }
                    }
                    else if (action == CoopNativeIntent.Ultimate && accepted.HasCommittedUltimate)
                    {
                        await WaitForCinderBeat(presentationStarted, .27, token);
                        ultimateShown = document.Q<Button>("icarus-ultimate-skip") != null;
                        if (!ultimateShown)
                            throw new InvalidOperationException("The committed Ultimate did not start its private cinematic.");
                        await Frame("cinder-ultimate-wing-reveal.png", presentationStarted);
                        await WaitForCinderBeat(presentationStarted, .84, token);
                        await Frame("cinder-ultimate-draw.png", presentationStarted);
                        await WaitForCinderBeat(presentationStarted, 1.40, token);
                        bool impact = receipt.bossHealth < receipt.bossHealthBefore ||
                            receipt.bossShield < receipt.bossShieldBefore || receipt.bossPhase > receipt.bossPhaseBefore;
                        await Frame(impact ? "cinder-ultimate-impact.png" : "cinder-ultimate-release.png", presentationStarted);
                        await WaitForCinderBeat(presentationStarted, 2.10, token);
                        if (document.Q<Button>("icarus-ultimate-skip") != null)
                            throw new InvalidOperationException("The Ultimate cinematic did not restore the HUD.");
                        await Frame("cinder-ultimate-restored-hud.png", presentationStarted);
                    }
                    else if (!view.Terminal)
                        await WaitForCommittedCinderPresentation(presentationStarted, fixtureAssisted ? .9 : .5, token);
                }

                if (!view.Terminal) throw new InvalidOperationException("The Cinder run reached its bounded action limit.");
                proof.outcome = view.Phase;
                proof.terminalVersion = checked((int)view.Version);
                await Task.Delay(1800, token);
                StopCoroutine(sampling);
                sampling = null;
                await Frame("cinder-99-terminal.png", -1);
                var request = new Arena8SettleRequest { requestId = NewRequestId() };
                proof.settlement = await api.SettleArena8Native(matchId, request, token);
                if (proof.settlement.matchId != matchId || proof.settlement.won != (view.Phase == "won"))
                    throw new InvalidOperationException("Nest settlement disagrees with the terminal Rust projection.");
                proof.status = fireZoneShown && ultimateShown ? "settled-full" : "settled-partial";
                nativeFacts.status = "ok";
                nativeFacts.matchId = proof.matchId;
                nativeFacts.phase = proof.outcome;
                nativeFacts.version = proof.terminalVersion;
                nativeFacts.ruleset = view.RulesetId;
                nativeFacts.participantCount = 1;
                nativeFacts.boardTiles = view.Board.Count;
            }
            finally
            {
                WorldPresentationSettings.ReducedMotion = oldMotion;
                if (sampling != null) StopCoroutine(sampling);
                if (sampler != null)
                {
                    proof.performance = sampler.Finish();
                    sampler.Dispose();
                }
                proof.receipts = receipts.ToArray();
                proof.frames = frames.ToArray();
                File.WriteAllText(Path.Combine(nativeCaptureDirectory, "icarus-cinder-battle.json"), JsonUtility.ToJson(proof, true));
            }
        }

        private static Task WaitForCinderBeat(double started, double beat, CancellationToken token)
        {
            var milliseconds = (int)((beat - (Time.realtimeSinceStartupAsDouble - started)) * 1000);
            return Task.Delay(Math.Max(0, milliseconds), token);
        }

        private async Task WaitForCommittedCinderPresentation(double started, double minimum, CancellationToken token)
        {
            bool HasTime() => functionalSession.RemainingTurnMilliseconds is not double remaining || remaining > 750;
            while (HasTime() && Time.realtimeSinceStartupAsDouble - started < 4 &&
                (Time.realtimeSinceStartupAsDouble - started < minimum || functionalHud.IsPresentingCombatBeat))
                await Task.Delay(32, token);
        }

        private async Task<PlayState> SubmitCinder(Func<Task<PlayState>> submit, CancellationToken token)
        {
            try { return await submit(); }
            catch (NativeFailure) when (functionalSession.HasPendingCommand)
            {
                return await functionalSession.RetryAsync(token);
            }
        }

        private static CinderReceipt CinderReceiptFor(string action, CoopNativeView previous, PlayState accepted)
        {
            var view = accepted.Coop;
            if (view == null || view.Version != previous.Version + 1 || string.IsNullOrEmpty(accepted.ReceiptId) ||
                view.ConfigDigest != previous.ConfigDigest || view.ContentHash != previous.ContentHash)
                throw new InvalidOperationException("Expected one scoped Cinder command receipt.");
            return new CinderReceipt {
                action = action, receiptId = accepted.ReceiptId, beforeVersion = checked((int)previous.Version),
                version = checked((int)view.Version), phase = view.Phase, turn = view.Turn,
                bossHealthBefore = previous.BossState.Health, bossHealth = view.BossState.Health, playerHealth = view.Own.Health,
                bossShieldBefore = previous.BossState.Shield, bossShield = view.BossState.Shield,
                bossPhaseBefore = previous.BossState.Phase, bossPhase = view.BossState.Phase,
                manaBefore = previous.Own.Mana, rageBefore = previous.Own.Rage, mana = view.Own.Mana, rage = view.Own.Rage,
                fireZoneTurns = view.FireZoneActiveTurns, fireZoneCells = view.FireZoneCells.ToArray(),
                normalAttack = action == CoopNativeIntent.Swap && view.JewelFeedback.Any(
                    effect => effect.Kind == "sword-damage" && effect.Seat == view.You),
                bossAttack = view.Own.Health < previous.Own.Health,
                cascades = view.BoardMotion?.Steps.Count(step => step.Cleared != 0) ?? 0,
                utcMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            };
        }

        private static (int first, int second, int mana, int rage) BestCinderSwap(CoopNativeView view,
            bool chargeMana, bool chargeRage, bool findNormal)
        {
            var kinds = view.Board.Select(tile => tile?.Kind).ToArray();
            if (kinds.Any(kind => kind == null)) return (-1, -1, 0, 0);
            var unique = kinds.Distinct().ToList();
            var board = kinds.Select(kind => unique.IndexOf(kind)).ToArray();
            bool threatened = view.Own.Health < view.Own.MaxHealth * .47f;
            int bestScore = int.MinValue;
            var best = (first: -1, second: -1, mana: 0, rage: 0);
            foreach (var move in FindNativeSwaps(board))
            {
                if (!view.CanSwap(move.first, move.second) || board[move.first] == board[move.second]) continue;
                int mana = MatchedKind(kinds, move, "mana") + MatchedKind(kinds, move, "special");
                int rage = MatchedKind(kinds, move, "rage") + MatchedKind(kinds, move, "special");
                int sword = MatchedKind(kinds, move, "sword");
                int sustain = MatchedKind(kinds, move, "heart") * 2 + MatchedKind(kinds, move, "shield");
                int score = threatened ? sustain * 120 : sustain * 2;
                score += findNormal ? sword * 250 : 0;
                score += chargeMana ? mana * 32 : mana;
                score += chargeRage ? rage * 19 : rage;
                score += chargeMana || chargeRage ? sword : sword * 26;
                if (score <= bestScore) continue;
                bestScore = score;
                best = (move.first, move.second, mana, rage);
            }
            return best;
        }
    }
}
