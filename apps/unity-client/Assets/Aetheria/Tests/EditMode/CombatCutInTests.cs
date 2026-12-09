using Aetheria.PetArena.Presentation;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.Tests.EditMode
{
    // The cut-in is presentation only: structure, palette and cleanup must hold
    // without a session, a board or any combat authority.
    public sealed class CombatCutInTests
    {
        private const string Language = "aetheria.campaign.language";
        private string previousLanguage;
        private bool hadLanguage;

        [SetUp]
        public void SetUp()
        {
            previousLanguage = PlayerPrefs.GetString(Language);
            hadLanguage = PlayerPrefs.HasKey(Language);
            PlayerPrefs.SetString(Language, "en");
        }

        [TearDown]
        public void TearDown()
        {
            if (hadLanguage) PlayerPrefs.SetString(Language, previousLanguage);
            else PlayerPrefs.DeleteKey(Language);
        }

        [Test]
        public void UltimateCardCarriesIdentityAndNeverAcceptsInput()
        {
            var model = CombatCutInCatalog.Ultimate("Foamcurl", "Tide deep current", "water", "Lv 1 · Water");
            var card = CombatCutIn.Build(model);
            try
            {
                Assert.That(card.name, Is.EqualTo(CombatCutInCatalog.OverlayName));
                Assert.That(card.pickingMode, Is.EqualTo(PickingMode.Ignore));
                var frame = card.Q(CombatCutInCatalog.CardName);
                Assert.That(frame, Is.Not.Null);
                Assert.That(frame.pickingMode, Is.EqualTo(PickingMode.Ignore));
                Assert.That(card.Q<Label>("combat-cut-in-title").text, Is.EqualTo("Tide deep current"));
                Assert.That(card.Q<Label>("combat-cut-in-title").pickingMode, Is.EqualTo(PickingMode.Ignore));
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "ULTIMATE SKILL"), Is.True);
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "Lv 1 · Water"), Is.True);
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "Foamcurl"), Is.True);
            }
            finally { card.RemoveFromHierarchy(); }
        }

        [Test]
        public void TransformationCardUsesTheFormIdentity()
        {
            var model = CombatCutInCatalog.Transformation("Cinder Warden", "Form II", "fire", "Fire · Form Change");
            var card = CombatCutIn.Build(model);
            try
            {
                Assert.That(model.Kind, Is.EqualTo(CombatCutInKind.Transformation));
                Assert.That(card.Q<Label>("combat-cut-in-title").text, Is.EqualTo("Form II"));
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "FORM CHANGE"), Is.True);
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "Cinder Warden"), Is.True);
            }
            finally { card.RemoveFromHierarchy(); }
        }

        [Test]
        public void SRankCarriesItsOwnSignatureCardIdentity()
        {
            var signature = CombatCutInCatalog.Ultimate("Icarus", "Phoenix descent", "fire", "Lv 60 · Fire", null, null, "S");
            var card = CombatCutIn.Build(signature);
            try
            {
                Assert.That(CombatCutInCatalog.IsSignature("S"), Is.True);
                Assert.That(CombatCutInCatalog.IsSignature("s"), Is.True);
                Assert.That(CombatCutInCatalog.IsSignature("B"), Is.False);
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "SIGNATURE ULTIMATE"), Is.True);
                var badge = card.Q(CombatCutInCatalog.RankName);
                Assert.That(badge, Is.Not.Null);
                Assert.That(badge.Q<Label>()?.text, Is.EqualTo("S"));
                Assert.That(badge.Q<Label>()?.pickingMode, Is.EqualTo(PickingMode.Ignore));
                Assert.That(card.Q<Label>("combat-cut-in-title").text, Is.EqualTo("Phoenix descent"));
            }
            finally { card.RemoveFromHierarchy(); }
        }

        [Test]
        public void OrdinaryRanksKeepTheSharedUltimateIdentity()
        {
            var ordinary = CombatCutInCatalog.Ultimate("Foamcurl", "Tide deep current", "water", "Lv 20 · Water", null, null, "B");
            var card = CombatCutIn.Build(ordinary);
            try
            {
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "ULTIMATE SKILL"), Is.True);
                Assert.That(card.Query<Label>().ToList().Exists(label => label.text == "SIGNATURE ULTIMATE"), Is.False);
                Assert.That(card.Q(CombatCutInCatalog.RankName).Q<Label>()?.text, Is.EqualTo("B"));
            }
            finally { card.RemoveFromHierarchy(); }
        }

        [Test]
        public void TransformationHasNoRankBadge()
        {
            var card = CombatCutIn.Build(CombatCutInCatalog.Transformation("Cinder Warden", "Form II", "fire", "Fire · Form Change"));
            try
            {
                Assert.That(card.Q(CombatCutInCatalog.RankName), Is.Null);
            }
            finally { card.RemoveFromHierarchy(); }
        }

        [Test]
        public void ElementAccentsFollowThePublishedElements()
        {
            var elements = new[] { "fire", "water", "electric", "ghost", "ground", "light" };
            var seen = new System.Collections.Generic.HashSet<Color>();
            foreach (var element in elements) seen.Add(CombatCutInCatalog.Accent(element));
            Assert.That(seen.Count, Is.EqualTo(elements.Length), "Every element has a distinct accent.");
            Assert.That(CombatCutInCatalog.Accent("unknown"), Is.EqualTo(CombatCutInCatalog.Accent(null)));
        }

        [Test]
        public void DisposeRemovesTheCardAndIsIdempotent()
        {
            var host = new VisualElement();
            var card = CombatCutIn.Show(host, CombatCutInCatalog.Ultimate("Foamcurl", "Tide deep current", "water", "Lv 1"), true);
            try
            {
                Assert.That(host.Query(CombatCutInCatalog.OverlayName).ToList().Count, Is.EqualTo(1));
                card.Dispose();
                card.Dispose();
                Assert.That(host.Query(CombatCutInCatalog.OverlayName).ToList().Count, Is.EqualTo(0));
                Assert.That(card.IsPlaying, Is.False);
            }
            finally { host.RemoveFromHierarchy(); }
        }
    }
}
