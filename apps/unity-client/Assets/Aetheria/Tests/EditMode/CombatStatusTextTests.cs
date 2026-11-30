using Aetheria.PetArena.Presentation;
using NUnit.Framework;
using UnityEngine;

namespace Aetheria.Tests.EditMode
{
    // Presentation vocabulary only: no value here may alter combat state.
    public sealed class CombatStatusTextTests
    {
        private string previousLanguage;
        private bool hadLanguage;

        [SetUp]
        public void SetUp()
        {
            const string key = "aetheria.campaign.language";
            previousLanguage = PlayerPrefs.GetString(key);
            hadLanguage = PlayerPrefs.HasKey(key);
            PlayerPrefs.SetString(key, "en");
        }

        [TearDown]
        public void TearDown()
        {
            const string key = "aetheria.campaign.language";
            if (hadLanguage) PlayerPrefs.SetString(key, previousLanguage);
            else PlayerPrefs.DeleteKey(key);
        }

        [Test]
        public void CommittedStatusKindsUseTheLocalizedVocabulary()
        {
            Assert.That(CombatStatusText.Name("attack-buff"), Is.EqualTo("Attack Up"));
            Assert.That(CombatStatusText.Name("defense-buff"), Is.EqualTo("Defense Up"));
            Assert.That(CombatStatusText.Name("vulnerability"), Is.EqualTo("Vulnerable"));
            Assert.That(CombatStatusText.Name("armor-break"), Is.EqualTo("Armor Break"));
            Assert.That(CombatStatusText.Name("curse"), Is.EqualTo("Curse"));
            Assert.That(CombatStatusText.Name("damage-over-time"), Is.EqualTo("Damage over time"));
            Assert.That(CombatStatusText.Name("chill"), Is.EqualTo("Chill"));
            Assert.That(CombatStatusText.Name("shield"), Is.EqualTo("Shield"));
        }

        [Test]
        public void UnknownKindsStayReadableInsteadOfHiding()
        {
            Assert.That(CombatStatusText.Name("future-effect"), Is.EqualTo("Future effect"));
            Assert.That(CombatStatusText.Name(null), Is.Empty);
            Assert.That(CombatStatusText.Shield(0), Is.Empty);
        }

        [Test]
        public void TurnCountsAreGrammaticalAndStatusesStaySeparated()
        {
            Assert.That(CombatStatusText.Turns(1), Is.EqualTo("1 turn"));
            Assert.That(CombatStatusText.Turns(3), Is.EqualTo("3 turns"));
            Assert.That(CombatStatusText.WithTurns("defense-buff", 2), Is.EqualTo("Defense Up · 2 turns"));
            Assert.That(CombatStatusText.WithTurns("defense-buff", 0), Is.EqualTo("Defense Up"));
            Assert.That(CombatStatusText.Shield(45), Is.EqualTo("Shield 45"));
        }

        [Test]
        public void BossFormsUseRomanLabels()
        {
            Assert.That(CombatStatusText.Form(1), Is.EqualTo("Form I"));
            Assert.That(CombatStatusText.Form(2), Is.EqualTo("Form II"));
            Assert.That(CombatStatusText.Form(3), Is.EqualTo("Form III"), "Pets author three evolutionary forms.");
            PlayerPrefs.SetString("aetheria.campaign.language", "vi");
            Assert.That(CombatStatusText.Form(2), Is.EqualTo("Dạng II"));
            Assert.That(CombatStatusText.Name("defense-buff"), Is.EqualTo("Tăng thủ"));
        }
    }
}
