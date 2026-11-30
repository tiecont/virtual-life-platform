using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Aetheria.Networking;
using Aetheria.PetArena.Infrastructure;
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
            public string terminal, ultimateTitle, evolutionMatchId, evolutionCard, trainedSkill;
            public int level, beforeVersion, triggerVersion, version, refreshedVersion;
            public int terminalVersion, settledLevel, earnedExp, trainedLevel, evolvedCastVersion;
            public uint evolvedCastPowerPm;
            public string evolvedMatchId;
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
            Debug.developerConsoleVisible = false;
            var proof = Path.Combine(nativeCaptureDirectory, "nature-map-access-ready");
            File.WriteAllText(Path.Combine(nativeCaptureDirectory, "nature-guest-ready"), "ordinary starter initialized\n");
            for (var wait = 0; !File.Exists(proof); wait++)
            {
                if (wait >= 120) throw new InvalidOperationException("The disposable map-access fixture did not become ready.");
                await Task.Delay(250, token);
            }

            await CaptureCoalwhiskEvolution(token);
            state = await api.GetWave1State(token);
            selectedPet = "pet-v3-fire-icarus";
            await AllocateFunctional("lantern-necropolis", "lantern-necropolis-boss", automated: true);
            functionalHud.ExternallyDriven = true;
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
            var evidence = evolutionEvidence;
            evidence.matchId = matchId;
            evidence.configDigest = view.ConfigDigest;
            evidence.contentHash = view.ContentHash;
            evidence.boss = view.BossId;
            evidence.pet = view.Own.PetId;
            evidence.level = view.Own.Level;
            evidence.beforeVersion = checked((int)view.Version);
            evidence.beforePhase = view.BossState.Phase;
            evidence.beforeHealth = view.BossState.Health;
            evidence.thresholdHealth = checked((uint)((ulong)view.BossState.MaxHealth * WardenHealthThresholdBp / 10_000));
            await CaptureNative("warden-02-phase-one.png");

            for (var step = 0; step < 12 && !view.Terminal && !view.Own.UltimateReady; step++)
            {
                if (functionalSession.RequiresReconnect) view = (await functionalSession.ReconnectAsync(token)).Coop;
                view = (await functionalSession.GuardAsync(token)).Coop;
                functionalHud.Refresh();
            }
            if (view.Terminal || !view.Own.UltimateReady)
                throw new InvalidOperationException("Icarus did not charge her Ultimate through ordinary turns.");
            evidence.triggerVersion = checked((int)view.Version);
            var result = await functionalSession.UltimateAsync(token);
            view = result.Coop;
            functionalHud.Refresh();
            if (!result.HasCommittedUltimate || view.BossState.Phase != 2)
                throw new InvalidOperationException("The Icarus Ultimate did not also transform the Warden.");
            evidence.transformations = 1;
            evidence.receiptId = result.ReceiptId;
            evidence.version = checked((int)view.Version);
            evidence.afterPhase = view.BossState.Phase;
            evidence.afterHealth = view.BossState.Health;
            var card = document.Q(CombatCutInCatalog.OverlayName);
            evidence.ultimateTitle = card?.Q<Label>("combat-cut-in-title")?.text;
            if (card?.Q(CombatCutInCatalog.RankName)?.Q<Label>()?.text != "S")
                throw new InvalidOperationException("The committed Ultimate did not open the S-rank card first.");
            await Task.Delay(260, token);
            await CaptureNative("warden-03-ultimate.png");

            var formTwo = CampaignLocale.Text("battle.form_two", "Form II");
            for (var wait = 0; wait < 50; wait++)
            {
                card = document.Q(CombatCutInCatalog.OverlayName);
                if (card?.Q<Label>("combat-cut-in-title")?.text == formTwo) break;
                await Task.Delay(25, token);
            }
            evidence.cardMounted = card != null;
            evidence.cardTitle = card?.Q<Label>("combat-cut-in-title")?.text;
            if (evidence.cardTitle != formTwo ||
                card.pickingMode != PickingMode.Ignore)
                throw new InvalidOperationException("The transformation did not follow the Ultimate card.");
            evidence.formLabel = document.Q<Label>("coop-boss-form")?.text;
            await CaptureNative("warden-03-form-two.png");
            await Task.Delay(1_300, token);
            var refreshed = await functionalSession.ReconnectAsync(token);
            functionalHud.Refresh();
            view = refreshed.Coop;
            evidence.refreshedVersion = checked((int)view.Version);
            evidence.refreshedPhase = view.BossState.Phase;
            evidence.refreshedHealth = view.BossState.Health;
            evidence.formLabelAfterReconnect = document.Q<Label>("coop-boss-form")?.text;
            evidence.cardGoneAfterReconnect = document.Q(CombatCutInCatalog.OverlayName) == null;
            await CaptureNative("warden-04-readmitted.png");
            // Give Form II's first telegraph time to land before playing to the result.
            for (var guard = 0; guard < 3 && !view.Terminal; guard++)
            {
                if (functionalSession.RequiresReconnect) view = (await functionalSession.ReconnectAsync(token)).Coop;
                view = (await functionalSession.GuardAsync(token)).Coop;
                functionalHud.Refresh();
            }
            view = await PlayCaptureToResult(view, token);
            var settlement = await api.SettleArena8Native(matchId, new Arena8SettleRequest { requestId = NewRequestId() }, token);
            if (settlement.won != (view.Phase == "won")) throw new InvalidOperationException("Warden settlement disagrees with combat.");
            evidence.terminal = view.Phase;
            evidence.terminalVersion = checked((int)view.Version);
            await CaptureNative("warden-05-result.png");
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

        private WardenFormEvidence evolutionEvidence;

        private async Task CaptureCoalwhiskEvolution(System.Threading.CancellationToken token)
        {
            selectedPet = "fire-coalwhisk";
            state = await api.GetWave1State(token);
            var owned = state.FindPet(selectedPet);
            if (owned.level != 38 || owned.exp != 0) throw new InvalidOperationException("Expected the near-threshold fixture.");
            var instance = Guid.Parse(owned.ownedPetInstanceId);
            await api.GetArtifactState(token);
            var training = new CoopSkillClient(api);
            async Task<CoopSkillClient.Receipt> Train(string id)
            {
                var skills = await training.ReadAsync(instance, selectedPet, token);
                return await training.UpgradeAsync(instance, Guid.NewGuid(), skills,
                    skills.skills.Single(skill => skill.skillId == id), token);
            }
            if ((await Train("fire-coalwhisk-ember-lance")).level != 2)
                throw new InvalidOperationException("Base training failed.");
            const string fire = "cinder-terraces";
            await AllocateFunctional(fire, fire + "-regular", automated: true);
            functionalHud.ConfigureAlphaCampaign(owned);
            var view = await PlayCaptureToResult((await functionalSession.StartAsync(token)).Coop, token);
            var evolutionMatch = matchId;
            var payout = await api.SettleArena8Native(matchId, new Arena8SettleRequest { requestId = NewRequestId() }, token);
            state = await api.GetWave1State(token);
            if (view.Phase != "won" || payout.exp < 1 || state.FindPet(selectedPet).level != 40)
                throw new InvalidOperationException($"Expected Form II after a Fire victory, observed {view.Phase}, {payout.exp} EXP and Lv{state.FindPet(selectedPet).level}.");
            var catalog = await new Arena8EvolutionClient(api).ReadAsync(token);
            var form = Arena8EvolutionMoment.Find(catalog, state);
            if (form?.Stage != 2) throw new InvalidOperationException("Form II was not available for its announcement.");
            var root = GetComponent<UIDocument>().rootVisualElement;
            using (var card = Arena8EvolutionMoment.Show(root, form, false))
            {
                await Task.Delay(260, token);
                await CaptureNative("evolution-01-form-two.png");
            }
            const string nova = "fire-coalwhisk-ember-nova";
            var upgrade = await Train(nova);
            var skillsAfterUpgrade = await training.ReadAsync(instance, selectedPet, token);
            if (skillsAfterUpgrade.skills.Any(skill => skill.skillId == "fire-coalwhisk-ember-lance"))
                throw new InvalidOperationException("The inactive skill is still offered for training.");
            await AllocateFunctional(fire, fire + "-regular", automated: true);
            functionalHud.ConfigureAlphaCampaign(state.FindPet(selectedPet));
            view = (await functionalSession.StartAsync(token)).Coop;
            for (var turn = 0; turn < 20 && !view.Terminal &&
                !view.Abilities.Any(ability => ability.Id == nova && ability.Ready); turn++)
            {
                if (functionalSession.RequiresReconnect) view = (await functionalSession.ReconnectAsync(token)).Coop;
                var move = BestResourceSwap(view, "mana");
                view = (await functionalSession.SwapAsync(move.first, move.second, token)).Coop;
                functionalHud.Refresh();
            }
            var active = view.Abilities.Single(ability => ability.Id == nova);
            if (!active.Ready || view.Own.Form != 2 || view.Own.SkillLevels[1] != upgrade.level)
                throw new InvalidOperationException("The subsequent battle did not equip the trained Form II skill.");
            if (functionalSession.RequiresReconnect) await functionalSession.ReconnectAsync(token);
            var cast = await functionalSession.SkillAsync(token);
            functionalHud.Refresh();
            if (cast.CommittedCoopAction != CoopNativeIntent.Skill ||
                cast.Coop.Own.Contribution.Damage <= view.Own.Contribution.Damage)
                throw new InvalidOperationException("The committed Ember Nova did not deal damage.");
            await CaptureNative("evolution-02-ember-nova.png");
            evolutionEvidence = new WardenFormEvidence
            {
                evolutionMatchId = evolutionMatch, evolvedMatchId = matchId, settledLevel = state.FindPet(selectedPet).level,
                earnedExp = payout.exp, trainedSkill = nova, trainedLevel = upgrade.level,
                evolvedCastVersion = checked((int)cast.Coop.Version), evolvedCastPowerPm = active.PowerPm,
                evolutionCard = CombatStatusText.Form(form.Stage),
            };
            view = await PlayCaptureToResult(cast.Coop, token);
            await api.SettleArena8Native(matchId, new Arena8SettleRequest { requestId = NewRequestId() }, token);
        }

        private async Task<CoopNativeView> PlayCaptureToResult(CoopNativeView view, System.Threading.CancellationToken token)
        {
            for (var turn = 0; turn < 60 && !view.Terminal; turn++)
            {
                if (functionalSession.RequiresReconnect) view = (await functionalSession.ReconnectAsync(token)).Coop;
                if (view.Own.UltimateReady) view = (await functionalSession.UltimateAsync(token)).Coop;
                else if (view.Abilities.Any(ability => ability.Kind == CoopNativeView.Skill && ability.Ready))
                    view = (await functionalSession.SkillAsync(token)).Coop;
                else
                {
                    var move = BestSwordSwap(view);
                    view = (await functionalSession.SwapAsync(move.first, move.second, token)).Coop;
                }
                functionalHud.Refresh();
            }
            if (!view.Terminal) throw new InvalidOperationException("The capture did not finish the encounter.");
            return view;
        }

        private static (int first, int second) BestSwordSwap(CoopNativeView view) => BestResourceSwap(view, "sword");

        private static (int first, int second) BestResourceSwap(CoopNativeView view, string preferred)
        {
            var kinds = view.Board.Select(tile => tile?.Kind).ToArray();
            var identities = kinds.Where(kind => kind != null).Distinct().ToList();
            var board = kinds.Select(kind => kind == null ? -1 : identities.IndexOf(kind)).ToArray();
            (int first, int second)? fallback = null;
            foreach (var move in FindNativeSwaps(board))
            {
                if (board[move.first] < 0 || board[move.first] == board[move.second]) continue;
                var remaining = (string[])kinds.Clone();
                (remaining[move.first], remaining[move.second]) = (remaining[move.second], remaining[move.first]);
                var matched = FindNativeMatches(remaining);
                if (matched.Any(cell => remaining[cell] == preferred)) return move;
                if (fallback == null || preferred == "mana" && !matched.Any(cell => remaining[cell] == "sword"))
                    fallback = move;
            }
            if (fallback.HasValue) return fallback.Value;
            throw new InvalidOperationException("The committed Warden board offered no legal swap.");
        }
    }
}
