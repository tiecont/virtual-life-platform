using System;
using System.Linq;
using System.Reflection;
using System.Text;
using Aetheria.Networking;
using Aetheria.PetArena.Infrastructure;
using Aetheria.PetArena.Presentation;
using NUnit.Framework;
using UnityEngine.UIElements;

namespace Aetheria.Tests
{
    // Strict contract tests for the canonical coop projection consumer and the
    // bounded coop intent writer. They never open a socket or start a runtime.
    public sealed class CoopNativeTests
    {
        private const string Hash = "0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20";
        private const string Digest = "101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f";

        [Test]
        public void ArtifactInventoryDecodesNullableEquipment()
        {
            var state = UnityEngine.JsonUtility.FromJson<WaveAArtifactState>(
                "{\"inventory\":[{\"equipped\":null},{\"equipped\":{\"petId\":\"fire-coalwhisk\",\"slot\":\"core\"}}]}");

            Assert.That(state.inventory[0].Equipment, Is.Null);
            Assert.That(state.inventory[1].Equipment.petId, Is.EqualTo("fire-coalwhisk"));
            Assert.That(state.inventory[1].Equipment.slot, Is.EqualTo("core"));
        }

        [Test]
        public void ReadyProjectionDecodesParticipantsAndBoard()
        {
            var view = Coop(version: 7);
            Assert.That(view.Version, Is.EqualTo(7));
            Assert.That(view.Phase, Is.EqualTo("ready"));
            Assert.That(view.You, Is.Zero);
            Assert.That(view.ActiveSeat, Is.Zero);
            Assert.That(view.Round, Is.EqualTo(1));
            Assert.That(view.Board.Count, Is.EqualTo(64));
            Assert.That(view.Board[0].Element, Is.EqualTo("fire"));
            Assert.That(view.Board[0].Multiplier, Is.EqualTo(2));
            Assert.That(view.Board[1].Element, Is.EqualTo("water"));
            Assert.That(view.Board[1].Multiplier, Is.EqualTo(1));
            Assert.That(view.Board[2], Is.Null);
            Assert.That(view.Participants.Count, Is.EqualTo(4));
            Assert.That(view.Participants[3].Seat, Is.EqualTo(3));
            Assert.That(view.Participants[3].PetId, Is.EqualTo("terran"));
            Assert.That(view.Own.Cooldowns.Count, Is.EqualTo(5));
            Assert.That(view.BossState.Health, Is.EqualTo(5000));
            Assert.That(view.PendingAttack, Is.Null);
            Assert.That(view.Terminal, Is.False);
            Assert.That(view.RulesetId, Is.EqualTo("arena8-coop-pve"));
            Assert.That(view.CanSwap(0, 1), Is.True);
            Assert.That(view.CanSwap(0, 9), Is.False);
        }

        [Test]
        public void FunctionalProjectionUsesOnlyFunctionalTileKinds()
        {
            string Functional(string json) => json
                .Replace("\"version\":1", "\"version\":2")
                .Replace("\"element\":\"fire\"", "\"kind\":\"sword\"")
                .Replace("\"element\":\"water\"", "\"kind\":\"mana\"");

            var functional = Coop(customize: Functional, phase: "playing");
            Assert.That(functional.RulesetVersion, Is.EqualTo(CoopNativeView.FunctionalVersion));
            Assert.That(functional.Board[0].Element, Is.Null);
            Assert.That(functional.Board[0].Kind, Is.EqualTo("sword"));
            Assert.That(functional.CanSwap(0, 1), Is.True);
            var root = CoopNativePresentation.Build(functional, _ => { }, _ => { }, 0);
            Assert.That(root.Q<Button>("coop-cell-0").tooltip, Does.Contain(" ×2\n"));
            Assert.That(root.Q("coop-cell-0").Q("coop-functional-icon"), Is.Not.Null);
            Assert.That(root.Q("coop-cell-0").Q("coop-element-icon"), Is.Null);

            Assert.Throws<FormatException>(() => Coop(customize: json => json
                .Replace("\"version\":1", "\"version\":2")));
            Assert.Throws<FormatException>(() => Coop(customize: json => Functional(json)
                .Replace("\"version\":2", "\"version\":1")));
            Assert.Throws<FormatException>(() => Coop(customize: json => Functional(json)
                .Replace("\"kind\":\"mana\"", "\"kind\":\"water\"")));
            Assert.Throws<FormatException>(() => Coop(customize: json => Functional(json)
                .Replace("\"kind\":\"mana\"", "\"kind\":\"mana\",\"element\":\"water\"")));
            Assert.Throws<FormatException>(() => Coop(customize: json => Functional(json)
                .Replace("\"version\":2", "\"version\":3")));
        }

        [Test]
        public void FunctionalSoloProjectionRequiresOneSeat()
        {
            string Solo(string json) => json
                .Replace("\"arena8-coop-pve\"", "\"arena8-functional-pve\"")
                .Replace("\"element\":\"fire\"", "\"kind\":\"sword\"")
                .Replace("\"element\":\"water\"", "\"kind\":\"mana\"");

            var solo = Coop(seats: 1, customize: Solo, phase: "playing");
            Assert.That(solo.IsFunctionalBoard, Is.True);
            Assert.That(solo.Participants.Count, Is.EqualTo(1));
            Assert.That(solo.CanSwap(0, 1), Is.True);
            Assert.That(CoopNativePresentation.Build(solo, _ => { }, _ => { }).Q("coop-seats").childCount,
                Is.EqualTo(1));
            Assert.Throws<FormatException>(() => Coop(customize: Solo));
            Assert.Throws<FormatException>(() => Coop(seats: 1));
            Assert.Throws<FormatException>(() => Coop(seats: 1, you: 1, customize: Solo));
        }

        [Test]
        public void TimedCoopAndSoloDecodeTheServerTimerAndGateActions()
        {
            foreach (var solo in new[] { false, true })
            {
                var view = Coop(seats: solo ? 1 : 4, phase: "playing",
                    customize: json => Timed(json, solo));
                var root = CoopNativePresentation.Build(view, _ => { }, _ => { });
                Assert.That(view.IsTimed, Is.True);
                Assert.That(view.Turn, Is.EqualTo(5000));
                Assert.That(view.Round, Is.EqualTo(5001));
                Assert.That(view.MaxRounds, Is.Null);
                Assert.That(view.TurnRemainingMs, Is.EqualTo(9000));
                Assert.That(view.Own.HasUltimate, Is.False);
                Assert.That(view.Abilities[1].PowerPm, Is.EqualTo(1600));
                Assert.That(root.Q<Label>("coop-turn").text, Does.EndWith("9 s"));
                Assert.That(root.Q<Button>("coop-action-end-turn").enabledSelf, Is.True);
                Assert.That(root.Q<Button>("coop-action-ultimate"), Is.Null);
                Assert.That(root.Q<Button>("coop-action-fire-zone").text, Does.Contain("Lv 5"));
                Assert.That(root.Q<Button>("coop-cell-18").tooltip, Does.Contain("Fire Zone"));
                Assert.That(root.Q<Label>("coop-fire-zone").text, Is.EqualTo("Fire Zone · 2 turns"));

                var expired = Coop(seats: solo ? 1 : 4, phase: "playing", customize: json => Timed(json, solo)
                    .Replace("\"turnRemainingMs\":9000", "\"turnRemainingMs\":0")
                    .Replace("\"serverUnixMs\":1006000", "\"serverUnixMs\":1015000")
                    .Replace("\"canEndTurn\":true", "\"canEndTurn\":false"));
                var expiredHud = CoopNativePresentation.Build(expired, _ => { }, _ => { });
                Assert.That(expiredHud.Q<Button>("coop-action-end-turn").enabledSelf, Is.False);
                Assert.That(expiredHud.Q<Button>("coop-cell-0").enabledSelf, Is.False);
                Assert.That(expiredHud.Q<Label>("coop-turn").text, Does.EndWith("Awaiting next turn"));
            }

            var waiting = Coop(activeSeat: 1, phase: "playing", customize: json => Timed(json, false)
                .Replace("\"canEndTurn\":true", "\"canEndTurn\":false"));
            Assert.That(CoopNativePresentation.Build(waiting, _ => { }, _ => { })
                .Q<Button>("coop-action-end-turn").enabledSelf, Is.False);
            Assert.Throws<FormatException>(() => Coop(phase: "playing", customize: json => Timed(json, false)
                .Replace("\"turnRemainingMs\":9000,", "")));
            Assert.Throws<FormatException>(() => Coop(phase: "playing", customize: json => Timed(json, false)
                .Replace("\"turnRemainingMs\":9000", "\"turnRemainingMs\":12000")));
        }

        [TestCase(false, false)]
        [TestCase(true, false)]
        [TestCase(false, true)]
        [TestCase(true, true)]
        public void AdvancedProjectionUsesOnlyVersionedJewelKindsAndChill(bool solo, bool shared)
        {
            var legacyVersion = solo ? CoopNativeView.SoloTimedFunctionalVersion : CoopNativeView.TimedFunctionalVersion;
            var newVersion = solo ? CoopNativeView.SoloAdvancedFunctionalVersion : CoopNativeView.AdvancedFunctionalVersion;
            if (shared) newVersion = solo ? CoopNativeView.SoloSharedJewelVersion : CoopNativeView.SharedJewelVersion;
            var legacyVersionField = "\"version\":" + legacyVersion;
            var newVersionField = "\"version\":" + newVersion;
            const string pending = "\"pending\":null";
            const string chill = ",\"chillReductionPm\":250";

            string WithTiles(string json) => Timed(json, solo)
                .Replace("\"kind\":\"sword\"", "\"kind\":\"nature\"")
                .Replace("\"kind\":\"mana\"", "\"kind\":\"frost\"")
                .Replace("\"kind\":\"frost\",\"multiplier\":1},null",
                    "\"kind\":\"frost\",\"multiplier\":1},{\"kind\":\"astral\",\"multiplier\":8}");
            string Advanced(string json) => WithTiles(json).Replace(legacyVersionField, newVersionField)
                .Replace(pending, pending + chill);
            CoopNativeView Decode(Func<string, string> map) =>
                Coop(seats: solo ? 1 : 4, phase: "playing", customize: map);

            var view = Decode(Advanced);
            Assert.That(view.IsTimed, Is.True);
            Assert.That(view.HasAdvancedJewels, Is.True);
            Assert.That(view.RulesetVersion, Is.EqualTo(newVersion));
            Assert.That(view.ChillReductionPm, Is.EqualTo(250));
            Assert.That(view.Board.Take(3).Select(tile => tile.Kind), Is.EqualTo(new[] { "nature", "frost", "astral" }));
            Assert.That(view.Board[2].Multiplier, Is.EqualTo(8));
            var hud = CoopNativePresentation.Build(view, _ => { }, _ => { });
            Assert.That(hud.Q<Label>("coop-chill").text, Does.Contain("25%"));
            Assert.That(hud.Q<Button>("coop-cell-0").Q("coop-functional-icon").style.backgroundImage.value.sprite,
                Is.SameAs(FunctionalGemArt.Get("nature")));
            Assert.That(hud.Q<Button>("coop-action-end-turn").enabledSelf, Is.True);
            Assert.That(Decode(json => Timed(json, solo)).ChillReductionPm, Is.Zero);
            Assert.Throws<FormatException>(() => Decode(WithTiles));
            Assert.Throws<FormatException>(() => Decode(json => Timed(json, solo).Replace(pending, pending + chill)));
            Assert.Throws<FormatException>(() => Decode(json => Advanced(json).Replace(chill, "")));
            Assert.Throws<FormatException>(() => Decode(json => Advanced(json).Replace(chill, ",\"chillReductionPm\":1000")));
            Assert.Throws<FormatException>(() => Decode(json => Advanced(json).Replace("\"multiplier\":8", "\"multiplier\":9")));
        }

        [Test]
        public void AdvancedReceiptFeedbackPreservesOrderAndValidatesSkillTargets()
        {
            const string effects = "\"jewelFeedback\":[" +
                "{\"kind\":\"nature-cleanse\",\"seat\":2,\"value\":1}," +
                "{\"kind\":\"chill-armed\",\"seat\":0,\"value\":250}," +
                "{\"kind\":\"astral-upgrade\",\"seat\":0,\"value\":2,\"cell\":0}," +
                "{\"kind\":\"chill-consumed\",\"seat\":null,\"value\":250}],";
            string Advanced(string json) => Timed(json, false).Replace("\"version\":3", "\"version\":4")
                .Replace("\"pending\":null", "\"pending\":null,\"chillReductionPm\":0");
            var receipt = Coop(phase: "playing", extra: effects, customize: Advanced);
            Assert.That(receipt.JewelFeedback.Select(effect => effect.Kind),
                Is.EqualTo(new[] { "nature-cleanse", "chill-armed", "astral-upgrade", "chill-consumed" }));
            Assert.That(receipt.JewelFeedback[0].Seat, Is.EqualTo(2));
            Assert.That(receipt.JewelFeedback[2].Cell, Is.Zero);
            Assert.That(receipt.JewelFeedback[2].Value, Is.EqualTo(2));
            Assert.That(receipt.JewelFeedback[3].Seat, Is.Null);
            Assert.That(Coop(phase: "playing", customize: Advanced).JewelFeedback, Is.Empty);
            Assert.Throws<FormatException>(() => Coop(phase: "playing", extra: effects,
                customize: json => Timed(json, false)));
            Assert.Throws<FormatException>(() => Coop(phase: "playing", extra: effects.Replace("\"cell\":0", "\"cell\":1"),
                customize: Advanced));
            Assert.Throws<FormatException>(() => Coop(phase: "playing", extra: effects.Replace("\"seat\":null", "\"seat\":0"),
                customize: Advanced));
        }

        [Test]
        public void BoardMotionIsOptionalAndStrictlyBoundedOnSharedJewelReceipts()
        {
            string Advanced(string json) => Timed(json, false).Replace("\"version\":3", "\"version\":4")
                .Replace("\"pending\":null", "\"pending\":null,\"chillReductionPm\":0");
            string Shared(string json) => Advanced(json).Replace("\"version\":4", "\"version\":5");
            var packed = string.Concat(Enumerable.Repeat("01", CoopNativeView.Cells));
            var motion = "\"boardMotion\":{\"first\":2,\"second\":10,\"steps\":[{\"clear\":\"0000000000000007\",\"board\":\"" +
                packed + "\"}]},";
            var receipt = Coop(phase: "playing", extra: motion, customize: Shared);
            Assert.That(receipt.BoardMotion.First, Is.EqualTo(2));
            Assert.That(receipt.BoardMotion.Second, Is.EqualTo(10));
            Assert.That(receipt.BoardMotion.Steps[0].Cleared, Is.EqualTo(7ul));
            Assert.That(receipt.BoardMotion.Steps[0].Board[63].Kind, Is.EqualTo("sword"));
            Assert.That(Coop(phase: "playing", customize: Shared).BoardMotion, Is.Null);
            Assert.Throws<FormatException>(() => Coop(phase: "playing", extra: motion, customize: Advanced));
            Assert.Throws<FormatException>(() => Coop(phase: "playing", extra: motion.Replace("\"second\":10", "\"second\":63"),
                customize: Shared));
            Assert.Throws<FormatException>(() => Coop(phase: "playing", extra: motion.Replace(packed, "99"),
                customize: Shared));
        }

        [Test]
        public void BasicJewelReceiptsPreserveWideDamageAndEnforcePerSourceBounds()
        {
            string Advanced(string json) => Timed(json, false).Replace("\"version\":3", "\"version\":4")
                .Replace("\"pending\":null", "\"pending\":null,\"chillReductionPm\":0");
            const string rows = "\"jewelFeedback\":[" +
                "{\"kind\":\"sword-damage\",\"seat\":0,\"value\":4000000000}," +
                "{\"kind\":\"heart-heal\",\"seat\":1,\"value\":9}," +
                "{\"kind\":\"shield-grant\",\"seat\":2,\"value\":4}," +
                "{\"kind\":\"special-mana\",\"seat\":0,\"value\":65535}," +
                "{\"kind\":\"special-rage\",\"seat\":0,\"value\":7}," +
                "{\"kind\":\"mana-gain\",\"seat\":0,\"value\":1}," +
                "{\"kind\":\"rage-gain\",\"seat\":0,\"value\":2}],";
            CoopNativeView Read(string input) => Coop(phase: "playing", extra: input, customize: Advanced);
            var receipt = Read(rows);
            Assert.That(receipt.JewelFeedback.Count, Is.EqualTo(7));
            Assert.That(receipt.JewelFeedback[0].Value, Is.EqualTo(4000000000L));
            Assert.Throws<FormatException>(() => Read(rows.Replace("65535", "65536")));
            Assert.Throws<FormatException>(() => Read(rows.Replace("4000000000", "0")));
            Assert.Throws<FormatException>(() => Read(rows.Replace("special-mana", "mana-gain")));
            Assert.Throws<FormatException>(() => Read(rows.Replace("sword-damage\",\"seat\":0", "sword-damage\",\"seat\":1")));
        }

        [TestCase(false)]
        [TestCase(true)]
        public void SelectedRecruitmentRouteRejectsAnotherRouteWithTheSameBundle(bool solo)
        {
            const string selected = "recruit-fire-coalwhisk";
            string payload = null;
            _ = Coop(seats: solo ? 1 : 4, phase: "playing", customize: json => payload = Timed(json, solo)
                .Replace(solo ? "\"version\":2" : "\"version\":3", solo ? "\"version\":4" : "\"version\":5")
                .Replace("\"bossId\":\"cinder-terraces-warden\"", "\"bossId\":\"" + selected + "\",\"chillReductionPm\":0"));
            var origin = new Uri("https://localhost");
            using var session = new CoopNativePlaySession(new PlatformSession(origin),
                new NativeConnection(new Uri("wss://localhost/rt/v1"), origin,
                    Enumerable.Repeat((byte)1, 32).ToArray(), Guid.NewGuid(),
                    _ => throw new AssertionException("The projection fixture must not open a socket.")),
                Guid.NewGuid(), solo ? CoopNativeView.FunctionalSoloRuleset : CoopNativeView.Ruleset,
                expectedEncounter: selected);
            var decode = typeof(CoopNativePlaySession).GetMethod("Decode", BindingFlags.Instance | BindingFlags.NonPublic);
            PlayState Read(string value) => (PlayState)decode.Invoke(session, new object[] { 0ul, Encoding.UTF8.GetBytes(value) });
            Assert.That(Read(payload).Coop.BossId, Is.EqualTo(selected));
            var rejected = Assert.Throws<TargetInvocationException>(() => Read(payload.Replace(selected, "recruit-fire-emberloom")));
            Assert.That(rejected.InnerException, Is.TypeOf<NativeFailure>());
        }

        private static string Timed(string json, bool solo)
        {
            const string guard = "{\"kind\":\"guard\",\"id\":\"icarus-guard\",\"mana\":0,\"rage\":0,\"cooldown\":0," +
                "\"ready\":true,\"maxCooldown\":0,\"effectKind\":\"shield\",\"target\":\"self\",\"powerPm\":1000}";
            const string fireZone = "{\"kind\":\"fire-zone\",\"id\":\"icarus-fire-zone\",\"mana\":0,\"rage\":0,\"cooldown\":0," +
                "\"ready\":true,\"maxCooldown\":3,\"effectKind\":\"fire-zone\",\"target\":\"self\",\"powerPm\":1600}";
            return json.Replace("\"arena8-coop-pve\"", solo ? "\"arena8-functional-pve\"" : "\"arena8-coop-pve\"")
                .Replace("\"version\":1", solo ? "\"version\":2" : "\"version\":3")
                .Replace("\"element\":\"fire\"", "\"kind\":\"sword\"")
                .Replace("\"element\":\"water\"", "\"kind\":\"mana\"")
                .Replace("\"turn\":0,\"round\":1", "\"turn\":5000,\"round\":5001")
                .Replace("\"alive\":true", "\"alive\":true,\"hasUltimate\":false,\"ultimateReady\":false," +
                    "\"fireZoneTurns\":2,\"passives\":[],\"skillLevels\":[1,2,3,4,5]")
                .Replace("\"pending\":null", "\"pending\":null,\"turnTimeoutMs\":15000,\"turnDeadlineUnixMs\":1015000," +
                    "\"turnRemainingMs\":9000,\"serverUnixMs\":1006000,\"maxRounds\":null,\"canEndTurn\":true," +
                    "\"fireZoneActiveTurns\":2,\"fireZoneCells\":[18,19],\"bossId\":\"cinder-terraces-warden\"," +
                    "\"abilities\":[" + guard + "," + fireZone + "]");
        }

        [Test]
        public void PublishedMultiplierAndWideCombatValuesRemainPlayable()
        {
            var view = Coop(customize: json => json.Replace("\"multiplier\":2", "\"multiplier\":6")
                .Replace("\"maxHp\":5000", "\"maxHp\":4000000000")
                .Replace("\"damage\":0", "\"damage\":18446744073709551615")
                .Replace("\"mana\":0", "\"mana\":50000"));
            Assert.That(CoopNativePresentation.CellText(view.Board[0]), Is.EqualTo("Fire ×6"));
            Assert.That(view.BossState.MaxHealth, Is.EqualTo(4000000000u));
            Assert.That(view.Own.Contribution.Damage, Is.EqualTo(ulong.MaxValue));
            Assert.That(view.Own.Mana, Is.EqualTo(50000));
            Assert.Throws<FormatException>(() => Coop(customize: json => json.Replace("\"multiplier\":2", "\"multiplier\":65")));
            Assert.Throws<FormatException>(() => Coop(customize: json => json.Replace("\"hp\":400", "\"hp\":-1")));
        }

        [Test]
        public void TerminalProjectionCarriesTheRewardState()
        {
            var view = Coop(phase: "won", reward: "\"REWARD_PENDING\"", bossHealth: 0);
            Assert.That(view.Terminal, Is.True);
            Assert.That(view.Reward, Is.EqualTo("REWARD_PENDING"));
        }

        [Test]
        public void ProjectionRejectsUnknownFieldsAndInvalidSeats()
        {
            Assert.Throws<FormatException>(() => Coop(extra: "\"extra\":1,"));
            Assert.Throws<FormatException>(() => Coop(seats: 3));
            Assert.Throws<FormatException>(() => Coop(board: 63));
            Assert.Throws<FormatException>(() => Coop(you: 4));
        }

        [Test]
        public void IntentWriterIsClosedAndBounded()
        {
            CollectionAssert.AreEqual(Encoding.UTF8.GetBytes("{\"epoch\":1,\"action\":{\"kind\":\"guard\"}}"),
                CoopNativeIntent.GuardAction(1));
            CollectionAssert.AreEqual(Encoding.UTF8.GetBytes("{\"epoch\":2,\"action\":{\"kind\":\"swap\",\"first\":0,\"second\":1}}"),
                CoopNativeIntent.SwapAction(2, 0, 1));
            CollectionAssert.AreEqual(Encoding.UTF8.GetBytes("{\"epoch\":2,\"action\":{\"kind\":\"endTurn\"}}"),
                CoopNativeIntent.EndTurnAction(2));
            Assert.Throws<ArgumentException>(() => CoopNativeIntent.GuardAction(0));
            Assert.Throws<ArgumentException>(() => CoopNativeIntent.SwapAction(1, 0, 0));
            Assert.Throws<ArgumentException>(() => CoopNativeIntent.SwapAction(1, 0, 64));
        }

        [Test]
        public void AdmissionDecodesTheRoomScopedNativeScope()
        {
            var admission = CoopNativeAdmission.Decode(Admission());
            Assert.That(admission.Seat, Is.EqualTo(2));
            Assert.That(admission.RoomId, Is.Not.EqualTo(Guid.Empty));
            Assert.That(admission.MatchId, Is.Not.EqualTo(Guid.Empty));
            Assert.That(admission.BootId, Is.Not.EqualTo(Guid.Empty));
            Assert.That(admission.AccountId, Is.Not.EqualTo(Guid.Empty));
            Assert.That(admission.ContentHash.Length, Is.EqualTo(32));
            Assert.That(admission.WssOrigin.AbsolutePath, Is.EqualTo("/rt/v1"));
            Assert.That(admission.ClientBuild, Is.EqualTo(NativeConnection.LegacyClientBuild));
            var advanced = Admission().Insert(1, "\"clientBuild\":\"unity-native-v3\",");
            Assert.That(CoopNativeAdmission.Decode(advanced).ClientBuild,
                Is.EqualTo(NativeConnection.JewelFeedbackClientBuild));
            Assert.That(CoopNativeAdmission.Decode(advanced.Replace("unity-native-v3", "unity-native-v4")).ClientBuild,
                Is.EqualTo(NativeConnection.SharedJewelClientBuild));
            Assert.Throws<FormatException>(() => CoopNativeAdmission.Decode(advanced.Replace("unity-native-v3", "unknown")));
            var connection = admission.CreateConnection();
            Assert.That(connection, Is.Not.Null);
            Assert.Throws<FormatException>(() => CoopNativeAdmission.Decode(Admission(origin: "http://127.0.0.1:4443")));
            Assert.Throws<FormatException>(() => CoopNativeAdmission.Decode(Admission(path: "/other")));
            Assert.Throws<FormatException>(() => CoopNativeAdmission.Decode(Admission(seat: 4)));
            Assert.Throws<FormatException>(() => CoopNativeAdmission.Decode(Admission(expires: DateTimeOffset.UtcNow.AddSeconds(-1))));
            Assert.Throws<FormatException>(() => CoopNativeAdmission.Decode(Admission(hash: "zz")));
        }

        private static string Admission(string origin = "https://127.0.0.1:4443", string path = "/rt/v1",
            int seat = 2, DateTimeOffset? expires = null, string hash = Hash)
        {
            var expiry = (expires ?? DateTimeOffset.UtcNow.AddSeconds(10)).ToUniversalTime().ToString("O");
            return "{\"roomId\":\"11111111-1111-4111-8111-111111111111\"," +
                "\"bossId\":\"cinder-terraces-warden\",\"matchId\":\"22222222-2222-4222-8222-222222222222\"," +
                "\"bootId\":\"33333333-3333-4333-8333-333333333333\"," +
                "\"accountId\":\"44444444-4444-4444-8444-444444444444\"," +
                "\"seat\":" + seat + ",\"wssUrl\":\"wss://127.0.0.1:4443" + path + "\"," +
                "\"httpsOrigin\":\"" + origin + "\",\"ticket\":\"ticket.payload.signature\"," +
                "\"expiresAt\":\"" + expiry + "\",\"contentHash\":\"" + hash + "\"}";
        }

        [Test]
        public void PresentationRendersTheCommittedBoardAndGatesActions()
        {
            var view = Coop(version: 2, phase: "playing", activeSeat: 0, you: 0);
            var selected = -1;
            var root = CoopNativePresentation.Build(view, index => selected = index, _ => { });
            StringAssert.Contains("phase 1", root.Q<Label>("coop-boss").text);
            Assert.That(root.Q<Button>("coop-cell-0").text, Is.EqualTo("Fire ×2"));
            Assert.That(root.Q<Button>("coop-cell-2").text, Is.EqualTo("·"));
            Assert.That(root.Q<Button>("coop-action-guard").enabledSelf, Is.True);
            Assert.That(root.Q<Button>("coop-action-skill").enabledSelf, Is.True);
            Assert.That(root.Q<Button>("coop-action-end-turn"), Is.Null);
            Assert.That(root.Q<VisualElement>("coop-seat-3").Q<Label>("coop-seat-label-3").text, Does.Contain("terran"));

            var waiting = Coop(version: 2, phase: "playing", activeSeat: 1, you: 0);
            var blocked = CoopNativePresentation.Build(waiting, index => selected = index, _ => { });
            Assert.That(blocked.Q<Button>("coop-action-guard").enabledSelf, Is.False);
            Assert.That(blocked.Q<Button>("coop-cell-0").enabledSelf, Is.False);

            var pending = CoopNativePresentation.Build(view, _ => { }, _ => { }, inputAvailable: false);
            Assert.That(pending.Q("coop-board").enabledSelf, Is.True);
            Assert.That(pending.Q<Button>("coop-cell-0").enabledSelf, Is.False);
            Assert.That(pending.Q<Button>("coop-action-skill").enabledSelf, Is.False);

            var terminal = Coop(version: 2, phase: "lost", reward: "\"GRANTED\"");
            var over = CoopNativePresentation.Build(terminal, index => selected = index, _ => { });
            Assert.That(over.Q<Button>("coop-action-guard").enabledSelf, Is.False);
            StringAssert.Contains("lost", over.Q<Label>("coop-turn").text);
        }

        [Test]
        public void SeatHealthMetersPreserveExactHpAndDistinguishDuplicateSpecies()
        {
            var view = Coop(version: 2, phase: "playing", activeSeat: 0, customize: json =>
                json.Replace("\"petId\":\"coralline\",\"level\":1,\"hp\":400", "\"petId\":\"icarus\",\"level\":1,\"hp\":127"));
            var root = CoopNativePresentation.Build(view, _ => { }, _ => { });

            for (var seat = 0; seat < view.Participants.Count; seat++)
            {
                var unit = view.Participants[seat];
                var panel = root.Q("coop-seat-" + seat);
                var health = panel.Q<ProgressBar>("coop-seat-health-" + seat);
                Assert.That(health.value, Is.EqualTo(unit.Health));
                Assert.That(health.highValue, Is.EqualTo(unit.MaxHealth));
                Assert.That(health.title, Does.StartWith("Seat " + seat + " · "));
                Assert.That(health.tooltip, Is.EqualTo(health.title));
                Assert.That(panel.Q<Label>("coop-seat-label-" + seat).text,
                    Does.Contain(unit.Health + "/" + unit.MaxHealth));
            }

            Assert.That(root.Q<ProgressBar>("coop-seat-health-1").value, Is.EqualTo(127));
            Assert.That(root.Q<ProgressBar>("coop-seat-health-1").title, Does.Contain("icarus health"));
        }

        [Test]
        public void PresenterOffersActionsOnlyToTheActiveSeat()
        {
            var active = Coop(version: 3, phase: "playing", activeSeat: 0, you: 0);
            Assert.That(CoopNativePresenter.CanAct(active), Is.True);
            CollectionAssert.AreEqual(new[] { "guard", "skill", "signature", "ultimate" },
                CoopNativePresenter.AvailableActions(active));
            var waiting = Coop(version: 3, phase: "playing", activeSeat: 1, you: 0);
            Assert.That(CoopNativePresenter.CanAct(waiting), Is.False);
            Assert.That(CoopNativePresenter.AvailableActions(waiting), Is.Empty);
        }

        [Test]
        public void PresenterHonoursCommittedCooldownsAndLabels()
        {
            var view = Coop(version: 3, phase: "playing", activeSeat: 0, you: 0, cooldowns: new[] { 0, 1, 0, 0, 0 });
            CollectionAssert.AreEqual(new[] { "guard", "signature", "ultimate" },
                CoopNativePresenter.AvailableActions(view));
            StringAssert.Contains("phase 1", CoopNativePresenter.BossLabel(view));
            StringAssert.Contains("Round 1", CoopNativePresenter.TurnLabel(view));
            StringAssert.Contains("icarus", CoopNativePresenter.SeatLabel(view, 0));
        }

        private static CoopNativeView Coop(ulong version = 0, string phase = "ready", string reward = "null",
            int bossHealth = 5000, int you = 0, int seats = 4, int board = 64, string extra = "",
            int activeSeat = -1, int[] cooldowns = null, Func<string, string> customize = null)
        {
            var boardJson = new StringBuilder();
            for (var index = 0; index < board; index += 1)
            {
                if (index > 0) boardJson.Append(',');
                boardJson.Append(index == 0 ? "{\"element\":\"fire\",\"multiplier\":2}" : index == 1 ? "{\"element\":\"water\",\"multiplier\":1}" : "null");
            }
            var seatsJson = new StringBuilder();
            var cooldownJson = cooldowns == null ? "[0,0,0,0,0]" : "[" + string.Join(",", cooldowns) + "]";
            var pets = new[] { "icarus", "coralline", "volt", "terran" };
            for (var index = 0; index < seats; index += 1)
            {
                if (index > 0) seatsJson.Append(',');
                seatsJson.Append("{\"seat\":").Append(index)
                    .Append(",\"petId\":\"").Append(pets[index]).Append("\"")
                    .Append(",\"level\":1,\"hp\":400,\"maxHp\":400,\"attack\":40,\"defense\":4")
                    .Append(",\"critRateBp\":500,\"critDamageBp\":15000,\"mana\":0,\"rage\":0")
                    .Append(",\"shield\":0,\"shieldTurns\":0,\"cooldowns\":").Append(cooldownJson)
                    .Append(",\"statuses\":[],\"contribution\":{\"damage\":0,\"healing\":0,\"shielding\":0}")
                    .Append(",\"alive\":true}");
            }
            var json = "{\"state\":{" + extra + "\"schemaVersion\":1,"
                + "\"ruleset\":{\"id\":\"arena8-coop-pve\",\"version\":1,\"contentHash\":\"" + Hash + "\",\"configDigest\":\"" + Digest + "\"},"
                + "\"you\":" + you + ",\"phase\":\"" + phase + "\",\"activeSeat\":" + (activeSeat < 0 ? you : activeSeat) + ","
                + "\"turn\":0,\"round\":1,"
                + "\"boss\":{\"hp\":" + bossHealth + ",\"maxHp\":5000,\"phase\":1,\"shield\":0,\"armorBreakPm\":0,\"dotDamage\":0,\"dotTurns\":0,\"transformed\":false},"
                + "\"board\":[" + boardJson + "],"
                + "\"participants\":[" + seatsJson + "],"
                + "\"pending\":null},"
                + "\"epoch\":1,\"reward\":" + reward + "}";
            return CoopNativeView.Decode(version, Encoding.UTF8.GetBytes(customize == null ? json : customize(json)));
        }
    }
}
