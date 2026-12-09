using Aetheria.PetArena.Infrastructure;
using Aetheria.PetArena.Presentation;
using NUnit.Framework;
using UnityEngine;

namespace Aetheria.Tests.EditMode
{
    // The moment only presents a form the committed level already unlocked.
    public sealed class Arena8EvolutionMomentTests
    {
        private const string Digest = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        private const string Json = "{\"configDigest\":\"" + Digest + "\",\"pets\":[{\"id\":\"fire-coalwhisk\"," +
            "\"name\":\"Coalwhisk\",\"element\":\"fire\",\"forms\":[" +
            "{\"id\":\"fire-coalwhisk-form-i\",\"unlockLevel\":20,\"healthPm\":1060,\"attackPm\":1080,\"defensePm\":1040," +
            "\"kit\":{\"guard\":null,\"skill\":null,\"signature\":null,\"ultimate\":null,\"fireZone\":null}}," +
            "{\"id\":\"fire-coalwhisk-form-ii\",\"unlockLevel\":40,\"healthPm\":1150,\"attackPm\":1200,\"defensePm\":1100," +
            "\"kit\":{\"guard\":null,\"skill\":null,\"signature\":null,\"ultimate\":null,\"fireZone\":null}}]}]}";

        private static Wave1State State(int level) => new()
        {
            pets = new[]
            {
                new Wave1Pet { petId = "fire-coalwhisk", name = "Coalwhisk", level = level,
                    ownedPetInstanceId = "11111111-1111-4111-8111-111111111111" },
            },
        };

        [SetUp]
        public void ResetSeen() => Clear();

        [TearDown]
        public void ClearSeen() => Clear();

        private static void Clear()
        {
            PlayerPrefs.DeleteKey("aetheria.form.seen.11111111-1111-4111-8111-111111111111");
            PlayerPrefs.Save();
        }

        [Test]
        public void AnnouncesTheFirstUnseenFormAndThenStaysQuiet()
        {
            var catalog = Arena8EvolutionClient.Decode(Json);
            var pending = Arena8EvolutionMoment.Find(catalog, State(41));
            Assert.That(pending, Is.Not.Null);
            Assert.That(pending.Stage, Is.EqualTo(2));
            Assert.That(pending.Form.id, Is.EqualTo("fire-coalwhisk-form-ii"));
            Arena8EvolutionMoment.MarkSeen(pending);
            Assert.That(Arena8EvolutionMoment.Find(catalog, State(41)), Is.Null,
                "A form is announced once.");
        }

        [Test]
        public void IgnoresPetsBelowTheirFirstThreshold()
        {
            var catalog = Arena8EvolutionClient.Decode(Json);
            Assert.That(Arena8EvolutionMoment.Find(catalog, State(19)), Is.Null);
            Assert.That(Arena8EvolutionMoment.Find(catalog, State(20)).Stage, Is.EqualTo(1));
        }

        [Test]
        public void TheMomentCardNamesTheFormAndItsGains()
        {
            var catalog = Arena8EvolutionClient.Decode(Json);
            var pending = Arena8EvolutionMoment.Find(catalog, State(41));
            var model = Arena8EvolutionMoment.Model(pending);
            Assert.That(model.Title, Is.EqualTo("Form II"));
            Assert.That(model.Subtitle, Is.EqualTo("Coalwhisk"));
            Assert.That(model.Eyebrow, Is.Not.Empty, "The card carries the localized form-change label.");
            Assert.That(model.Detail, Does.Contain("Lv 41").And.Contain("HP +15%").And.Contain("ATK +20%"));
            Assert.That(model.Element, Is.EqualTo("fire"));
        }

        [Test]
        public void MissingCatalogOrStateIsNotAnEvolutionMoment()
        {
            Assert.That(Arena8EvolutionMoment.Find(null, State(60)), Is.Null);
            Assert.That(Arena8EvolutionMoment.Find(Arena8EvolutionClient.Decode(Json), null), Is.Null);
        }
    }
}
