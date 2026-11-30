using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Aetheria.Networking;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class Arena8CampaignScreen
    {
        private const string WardenBossId = "lantern-necropolis-warden";
        private const int WardenHealthThresholdBp = 2_500;

        [Serializable]
        private sealed class WardenFormEvidence
        {
            public string matchId, configDigest, contentHash, boss, pet, receiptId, cardTitle, formLabel;
            public string formLabelAfterReconnect;
            public int level, beforeVersion, triggerVersion, version, refreshedVersion;
            public int beforePhase, afterPhase, refreshedPhase, transformations;
            public uint beforeHealth, afterHealth, refreshedHealth, thresholdHealth;
            public bool cardMounted, cardGoneAfterReconnect;
        }

        // Plays a real Ghost Warden from its admitted state into Form II. The
        // player only submits ordinary committed actions; the threshold, the
        // phase values and the transform are the engine's decision.
        private async Task CaptureWardenFormTwo()
        {
            if (!UsesFunctionalBoard)
                throw new InvalidOperationException("The Warden form capture requires the shared functional board.");
            var token = lifetime.Token;
            var proof = Path.Combine(nativeCaptureDirectory, "nature-map-access-ready");
            File.WriteAllText(Path.Combine(nativeCaptureDirectory, "nature-guest-ready"), "ordinary starter initialized\n");
            for (var wait = 0; !File.Exists(proof); wait++)
            {
                if (wait >= 120) throw new InvalidOperationException("The disposable map-access fixture did not become ready.");
                await Task.Delay(250, token);
            }

            // The platform allocates the map's Boss slot; the engine resolves the
            // published Warden identity for the committed projection.
            await AllocateFunctional("lantern-necropolis", "lantern-necropolis-boss", automated: true);
            functionalHud.enabled = true;
            var document = GetComponent<UIDocument>().rootVisualElement;
            var view = functionalSession.State.Coop;
            if (view.BossId != WardenBossId || view.Own.Level != 60 || view.Participants.Count != 1)
                throw new InvalidOperationException("The allocation did not pin the Ghost Warden and the level-60 starter.");

            Debug.developerConsoleVisible = false;
            await CaptureNative("warden-01-admitted.png");
            var start = await functionalSession.StartAsync(token);
            view = start.Coop;
            functionalHud.Refresh();
            var evidence = new WardenFormEvidence
            {
                matchId = matchId, configDigest = view.ConfigDigest, contentHash = view.ContentHash,
                boss = view.BossId, pet = view.Own.PetId, level = view.Own.Level,
                beforeVersion = checked((int)view.Version), beforePhase = view.BossState.Phase,
                beforeHealth = view.BossState.Health,
                thresholdHealth = checked((uint)((ulong)view.BossState.MaxHealth * WardenHealthThresholdBp / 10_000)),
            };
            await CaptureNative("warden-02-phase-one.png");

            for (var step = 0; step < 40 && !view.Terminal && view.BossState.Phase < 2; step++)
            {
                if (functionalSession.RequiresReconnect) view = (await functionalSession.ReconnectAsync(token)).Coop;
                if (view.Terminal) break;
                bool Ready(string kind) => view.Abilities.Any(ability => ability.Kind == kind && ability.Ready);
                var triggerVersion = checked((int)view.Version);
                PlayState result;
                if (view.Own.UltimateReady) result = await functionalSession.UltimateAsync(token);
                else if (Ready(CoopNativeView.Signature)) result = await functionalSession.SignatureAsync(token);
                else if (Ready(CoopNativeView.Skill)) result = await functionalSession.SkillAsync(token);
                else
                {
                    var (first, second) = BestSwordSwap(view);
                    result = await functionalSession.SwapAsync(first, second, token);
                }
                view = result.Coop;
                functionalHud.Refresh();
                if (view.BossState.Phase > 2)
                    throw new InvalidOperationException("The Warden presented a phase outside the authored two-form contract.");
                if (view.BossState.Phase == 2)
                {
                    evidence.transformations += 1;
                    evidence.receiptId = result.ReceiptId;
                    evidence.triggerVersion = triggerVersion;
                    evidence.version = checked((int)view.Version);
                    evidence.afterPhase = view.BossState.Phase;
                    evidence.afterHealth = view.BossState.Health;
                    var card = document.Q(CombatCutInCatalog.OverlayName);
                    evidence.cardMounted = card != null;
                    evidence.cardTitle = card?.Q<Label>("combat-cut-in-title")?.text;
                    evidence.formLabel = document.Q<Label>("coop-boss-form")?.text;
                    await CaptureNative("warden-03-form-two.png");
                    break;
                }
            }
            if (evidence.afterPhase != 2 || evidence.transformations != 1)
                throw new InvalidOperationException("The bounded Warden battle did not commit exactly one Form II transformation.");

            // Let the committed card finish its own timeline before readmission.
            await Task.Delay(1_550, token);
            var refreshed = await functionalSession.ReconnectAsync(token);
            functionalHud.Refresh();
            view = refreshed.Coop;
            evidence.refreshedVersion = checked((int)view.Version);
            evidence.refreshedPhase = view.BossState.Phase;
            evidence.refreshedHealth = view.BossState.Health;
            evidence.formLabelAfterReconnect = document.Q<Label>("coop-boss-form")?.text;
            evidence.cardGoneAfterReconnect = document.Q(CombatCutInCatalog.OverlayName) == null;
            await CaptureNative("warden-04-readmitted.png");
            File.WriteAllText(Path.Combine(nativeCaptureDirectory, "warden-form-receipt.json"),
                JsonUtility.ToJson(evidence, true));

            nativeFacts.status = "ok";
            nativeFacts.matchId = matchId;
            nativeFacts.phase = view.Phase;
            nativeFacts.version = checked((int)view.Version);
            nativeFacts.ruleset = view.RulesetId;
            nativeFacts.participantCount = view.Participants.Count;
            nativeFacts.boardTiles = view.Board.Count;
        }

        private static (int first, int second) BestSwordSwap(CoopNativeView view)
        {
            var kinds = view.Board.Select(tile => tile?.Kind).ToArray();
            var identities = kinds.Where(kind => kind != null).Distinct().ToList();
            var board = kinds.Select(kind => kind == null ? -1 : identities.IndexOf(kind)).ToArray();
            foreach (var move in FindNativeSwaps(board))
            {
                if (board[move.first] < 0 || board[move.first] == board[move.second]) continue;
                var remaining = (string[])kinds.Clone();
                (remaining[move.first], remaining[move.second]) = (remaining[move.second], remaining[move.first]);
                if (FindNativeMatches(remaining).Any(cell => remaining[cell] == "sword")) return move;
            }
            foreach (var move in FindNativeSwaps(board))
                if (board[move.first] >= 0 && board[move.first] != board[move.second]) return move;
            throw new InvalidOperationException("The committed Warden board offered no legal swap.");
        }
    }
}
