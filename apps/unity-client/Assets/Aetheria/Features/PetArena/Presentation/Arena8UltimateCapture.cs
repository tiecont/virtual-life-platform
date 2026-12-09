using System;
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
        [Serializable]
        private sealed class UltimateEvidence
        {
            public string matchId, configDigest, contentHash, pet, ability, receiptId, hudLabel, eyebrow, cardEyebrow;
            public int beforeVersion, version, refreshedVersion, guardTurns, rageBefore, rageAfter, cooldownBefore, cooldownAfter;
            public uint bossHealthBefore, bossHealthAfter;
            public int turnTimeoutMilliseconds;
            public long committedDeadlineUnixMs, refreshedDeadlineUnixMs;
            public bool refreshSuppressed;
        }

        [Serializable]
        private sealed class FireZoneEvidence
        {
            public string matchId, configDigest, contentHash, pet, ability, receiptId, hudLabel;
            public int beforeVersion, version, refreshedVersion, manaBefore, manaAfter, cooldownAfter, activeTurns;
            public int[] cells;
            public long committedDeadlineUnixMs;
        }

        private async Task CaptureCommittedFireZone()
        {
            if (!UsesFunctionalBoard)
                throw new InvalidOperationException("FIRE_ZONE capture requires the shared functional board.");
            var token = lifetime.Token;
            var view = await StartGhostCapture("lantern-necropolis", token);
            var root = GetComponent<UIDocument>().rootVisualElement;
            // Charge with ordinary jewel matches, preferring mana and special jewels.
            for (var step = 0; step < 12 && !view.Terminal &&
                !view.Abilities.Single(skill => skill.Kind == CoopNativeView.FireZone).Ready; step++)
            {
                if (functionalSession.RequiresReconnect)
                    view = (await functionalSession.ReconnectAsync(token)).Coop;
                var kinds = view.Board.Select(tile => tile.Kind).ToArray();
                var identities = kinds.Distinct().ToList();
                var board = kinds.Select(kind => identities.IndexOf(kind)).ToArray();
                var move = FindNativeSwaps(board)
                    .Where(swap => board[swap.first] != board[swap.second])
                    .OrderByDescending(swap => MatchedKind(kinds, swap, "mana"))
                    .ThenByDescending(swap => MatchedKind(kinds, swap, "special"))
                    .ThenBy(swap => MatchedKind(kinds, swap, "sword")).First();
                view = (await functionalSession.SwapAsync(move.first, move.second, token)).Coop;
                functionalHud.Refresh();
            }
            var ability = view.Abilities.Single(skill => skill.Kind == CoopNativeView.FireZone);
            if (view.Terminal || !ability.Ready || view.FireZoneActiveTurns != 0)
                throw new InvalidOperationException("The board did not reach an inactive, ready FIRE_ZONE.");
            if (functionalSession.RequiresReconnect)
                view = (await functionalSession.ReconnectAsync(token)).Coop;
            var prior = view;
            functionalHud.Refresh();
            Debug.developerConsoleVisible = false;
            await CaptureNative("fire-zone-solo-01-ready.png");
            var receipt = await functionalSession.FireZoneAsync(token);
            view = receipt.Coop;
            functionalHud.Refresh();
            var label = root.Q<Label>("coop-fire-zone");
            var displayedCells = root.Query<Button>(className: "coop-fire-zone-tile").ToList();
            if (!receipt.HasCommittedFireZone || receipt.HasCommittedUltimate || string.IsNullOrEmpty(receipt.ReceiptId) ||
                view.Version != prior.Version + 1 || view.FireZoneActiveTurns == 0 ||
                view.FireZoneCells.Count == 0 || label == null || root.Q(CombatCutInCatalog.OverlayName) != null ||
                displayedCells.Count != view.FireZoneCells.Count ||
                !view.FireZoneCells.All(cell =>
                    displayedCells.Any(button => button.name == CoopNativePresentation.CellPrefix + cell)))
                throw new InvalidOperationException("The committed FIRE_ZONE did not present its projected cells and duration.");
            Debug.developerConsoleVisible = false;
            await CaptureNative("fire-zone-solo-02-committed.png");

            functionalHud.enabled = false;
            await Task.Delay(1550, token);
            var refreshed = await functionalSession.ReconnectAsync(token);
            var restored = refreshed.Coop;
            functionalHud.Refresh();
            if (refreshed.Version != receipt.Version || refreshed.Epoch != receipt.Epoch ||
                refreshed.HasCommittedFireZone || refreshed.HasCommittedUltimate || refreshed.ReceiptId != null ||
                restored.ConfigDigest != view.ConfigDigest || restored.ContentHash != view.ContentHash ||
                restored.TurnDeadlineUnixMs != view.TurnDeadlineUnixMs ||
                restored.FireZoneActiveTurns != view.FireZoneActiveTurns ||
                !restored.FireZoneCells.SequenceEqual(view.FireZoneCells) ||
                root.Q(CombatCutInCatalog.OverlayName) != null || root.Q("coop-fire-zone") == null)
                throw new InvalidOperationException("Readmission must retain FIRE_ZONE state without replaying its commit.");
            Debug.developerConsoleVisible = false;
            await CaptureNative("fire-zone-solo-03-readmitted.png");
            var evidence = new FireZoneEvidence {
                matchId = matchId, configDigest = view.ConfigDigest, contentHash = view.ContentHash,
                pet = prior.Own.PetId, ability = ability.Id, receiptId = receipt.ReceiptId, hudLabel = label.text,
                beforeVersion = checked((int)prior.Version), version = checked((int)view.Version),
                refreshedVersion = checked((int)restored.Version), manaBefore = prior.Own.Mana,
                manaAfter = view.Own.Mana, cooldownAfter = view.Abilities.Single(skill => skill.Kind == CoopNativeView.FireZone).Cooldown,
                activeTurns = view.FireZoneActiveTurns, cells = view.FireZoneCells.ToArray(),
                committedDeadlineUnixMs = checked((long)(view.TurnDeadlineUnixMs ?? 0))
            };
            File.WriteAllText(Path.Combine(nativeCaptureDirectory, "fire-zone-receipt.json"), JsonUtility.ToJson(evidence, true));
            nativeFacts.status = "ok";
            nativeFacts.matchId = matchId;
            nativeFacts.phase = view.Phase;
            nativeFacts.version = evidence.version;
            nativeFacts.ruleset = view.RulesetId;
            nativeFacts.participantCount = view.Participants.Count;
            nativeFacts.boardTiles = view.Board.Count;
        }

        private async Task CaptureCommittedUltimate()
        {
            if (!UsesFunctionalBoard)
                throw new InvalidOperationException("The Ultimate capture requires the shared functional board.");
            const string cue = CombatCutInCatalog.OverlayName;
            var token = lifetime.Token;
            var view = await StartGhostCapture("lantern-necropolis", token);
            functionalHud.Refresh();
            var root = GetComponent<UIDocument>().rootVisualElement;
            int guards = 0;
            while (guards < 12 && !view.Terminal && !view.Own.UltimateReady)
            {
                if (functionalSession.RequiresReconnect) view = (await functionalSession.ReconnectAsync(token)).Coop;
                view = (await functionalSession.GuardAsync(token)).Coop;
                functionalHud.Refresh();
                if (root.Q(cue) != null) throw new InvalidOperationException("An ordinary Guard mounted the Ultimate card.");
                guards++;
            }
            if (view.Terminal || !view.Own.UltimateReady)
                throw new InvalidOperationException("Ordinary Guard actions did not naturally charge the Ultimate.");
            var prior = view;
            Debug.developerConsoleVisible = false;
            await CaptureNative("ultimate-solo-01-ready.png");
            var timeScale = Time.timeScale;
            var receipt = await functionalSession.UltimateAsync(token);
            view = receipt.Coop;
            functionalHud.Refresh();
            var card = root.Q(cue);
            var cardTitle = card?.Q<Label>("combat-cut-in-title")?.text;
            var cardEyebrow = card?.Q<Label>(CombatCutInCatalog.EyebrowName)?.text;
            var expectedTitle = CoopNativePresentation.AbilityTitle(view, "ultimate",
                view.Abilities.Single(skill => skill.Kind == "ultimate"));
            var expectedEyebrow = (view.Own.Rank == "S"
                ? CampaignLocale.Text("battle.signature_ultimate", "Signature Ultimate")
                : CampaignLocale.Text("battle.ultimate_skill", "Ultimate Skill")).ToUpperInvariant();
            if (!receipt.HasCommittedUltimate || string.IsNullOrEmpty(receipt.ReceiptId) ||
                view.Version != prior.Version + 1 || card == null || cardTitle != expectedTitle ||
                cardEyebrow != expectedEyebrow ||
                card.pickingMode != PickingMode.Ignore || Time.timeScale != timeScale)
                throw new InvalidOperationException("The committed Ultimate was not presented with the expected card and deadline behavior.");
            functionalHud.enabled = true;
            Debug.developerConsoleVisible = false;
            // Let the card's short entrance settle before the evidence frame.
            await Task.Delay(260, token);
            await CaptureNative("ultimate-solo-02-committed.png");
            functionalHud.enabled = false;

            // Open a fresh scoped connection after the effect lifetime. The
            // original transport may close after admitting the Ultimate.
            await Task.Delay(1550, token);
            var refreshed = await functionalSession.ReconnectAsync(token);
            var restored = refreshed.Coop;
            functionalHud.Refresh();
            if (refreshed.Version != receipt.Version || refreshed.Epoch != receipt.Epoch ||
                refreshed.HasCommittedUltimate || refreshed.ReceiptId != null || root.Q(cue) != null ||
                restored.ConfigDigest != view.ConfigDigest || restored.ContentHash != view.ContentHash ||
                restored.TurnDeadlineUnixMs != view.TurnDeadlineUnixMs || restored.BossState.Health != view.BossState.Health ||
                restored.Own.Rage != view.Own.Rage || restored.Own.Cooldowns[3] != view.Own.Cooldowns[3] ||
                !restored.Board.Select(tile => (tile?.Kind, tile?.Multiplier))
                    .SequenceEqual(view.Board.Select(tile => (tile?.Kind, tile?.Multiplier))))
                throw new InvalidOperationException("The refreshed native view must preserve the committed Ultimate state and deadline without a new cue.");
            Debug.developerConsoleVisible = false;
            await CaptureNative("ultimate-solo-03-readmitted.png");
            var evidence = new UltimateEvidence {
                matchId = matchId, configDigest = view.ConfigDigest, contentHash = view.ContentHash,
                pet = prior.Own.PetId, ability = prior.Abilities.Single(skill => skill.Kind == "ultimate").Id,
                receiptId = receipt.ReceiptId, hudLabel = cardTitle, cardEyebrow = cardEyebrow,
                eyebrow = CampaignLocale.Text("battle.ultimate_skill", "Ultimate Skill"), guardTurns = guards,
                beforeVersion = checked((int)prior.Version), version = checked((int)view.Version),
                refreshedVersion = checked((int)restored.Version),
                rageBefore = prior.Own.Rage, rageAfter = view.Own.Rage,
                cooldownBefore = prior.Own.Cooldowns[3], cooldownAfter = view.Own.Cooldowns[3],
                bossHealthBefore = prior.BossState.Health, bossHealthAfter = view.BossState.Health,
                turnTimeoutMilliseconds = prior.TurnTimeoutMs ?? 0,
                committedDeadlineUnixMs = checked((long)(view.TurnDeadlineUnixMs ?? 0)),
                refreshedDeadlineUnixMs = checked((long)(restored.TurnDeadlineUnixMs ?? 0)),
                refreshSuppressed = true,
            };
            File.WriteAllText(Path.Combine(nativeCaptureDirectory, "ultimate-receipt.json"), JsonUtility.ToJson(evidence, true));
            nativeFacts.status = "ok";
            nativeFacts.matchId = matchId;
            nativeFacts.phase = view.Phase;
            nativeFacts.version = evidence.version;
            nativeFacts.ruleset = view.RulesetId;
            nativeFacts.participantCount = view.Participants.Count;
            nativeFacts.boardTiles = view.Board.Count;
        }
    }
}
