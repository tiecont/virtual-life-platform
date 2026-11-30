using System;
using System.Linq;
using Aetheria.PetArena.Infrastructure;
using NUnit.Framework;

namespace Aetheria.Tests.EditMode
{
    // The catalog is display data. These tests pin the contract the platform
    // serves and the level thresholds the player sees.
    public sealed class Arena8EvolutionClientTests
    {
        private const string Digest = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        private const string Json = "{\"configDigest\":\"" + Digest + "\",\"pets\":[{\"id\":\"fire-coalwhisk\"," +
            "\"name\":\"Coalwhisk\",\"element\":\"fire\",\"forms\":[" +
            "{\"id\":\"fire-coalwhisk-form-i\",\"unlockLevel\":20,\"healthPm\":1060,\"attackPm\":1080,\"defensePm\":1040," +
            "\"kit\":{\"guard\":null,\"skill\":null,\"signature\":null,\"ultimate\":null,\"fireZone\":null}}," +
            "{\"id\":\"fire-coalwhisk-form-ii\",\"unlockLevel\":40,\"healthPm\":1150,\"attackPm\":1200,\"defensePm\":1100," +
            "\"kit\":{\"guard\":null,\"skill\":\"fire-coalwhisk-ember-nova\",\"signature\":\"fire-coalwhisk-ember-bastion\"," +
            "\"ultimate\":null,\"fireZone\":null}}," +
            "{\"id\":\"fire-coalwhisk-form-iii\",\"unlockLevel\":60,\"healthPm\":1300,\"attackPm\":1400,\"defensePm\":1160," +
            "\"kit\":{\"guard\":null,\"skill\":\"fire-coalwhisk-cinder-storm\",\"signature\":\"fire-coalwhisk-cinder-aegis\"," +
            "\"ultimate\":\"fire-coalwhisk-cinder-ascendant\",\"fireZone\":null}}]}]}";

        [Test]
        public void PublishedFormsDecodeAndDriveTheVisibleThresholds()
        {
            var catalog = Arena8EvolutionClient.Decode(Json);
            Assert.That(catalog.configDigest, Is.EqualTo(Digest));
            var pet = catalog.pets.Single();
            Assert.That(pet.name, Is.EqualTo("Coalwhisk"));
            Assert.That(pet.forms.Select(form => form.unlockLevel), Is.EqualTo(new[] { 20, 40, 60 }));
            Assert.That(Arena8EvolutionClient.Stage(pet, 19), Is.EqualTo(0));
            Assert.That(Arena8EvolutionClient.Stage(pet, 20), Is.EqualTo(1));
            Assert.That(Arena8EvolutionClient.Stage(pet, 39), Is.EqualTo(1));
            Assert.That(Arena8EvolutionClient.Stage(pet, 40), Is.EqualTo(2));
            Assert.That(Arena8EvolutionClient.Stage(pet, 60), Is.EqualTo(3));
            Assert.That(Arena8EvolutionClient.Active(pet, 41).id, Is.EqualTo("fire-coalwhisk-form-ii"));
            Assert.That(Arena8EvolutionClient.Next(pet, 41).id, Is.EqualTo("fire-coalwhisk-form-iii"));
            Assert.That(Arena8EvolutionClient.Next(pet, 60), Is.Null);
        }

        [Test]
        public void KitTitlesAndMultipliersStayReaderFacing()
        {
            var pet = Arena8EvolutionClient.Decode(Json).pets.Single();
            Assert.That(Arena8EvolutionClient.Title(pet, "fire-coalwhisk-cinder-ascendant"),
                Is.EqualTo("Cinder ascendant"));
            Assert.That(Arena8EvolutionClient.Title(pet, "other-ember-lance"), Is.EqualTo("Other ember lance"));
            Assert.That(Arena8EvolutionClient.Title(pet, null), Is.Null);
            Assert.That(Arena8EvolutionClient.Multiplier(1_000), Is.Null);
            Assert.That(Arena8EvolutionClient.Multiplier(1_150), Is.EqualTo("+15%"));
        }

        [Test]
        public void InvalidCatalogsFailClosed()
        {
            Assert.Throws<FormatException>(() => Arena8EvolutionClient.Decode("{}"));
            Assert.Throws<FormatException>(() => Arena8EvolutionClient.Decode(Json.Replace("\"unlockLevel\":40", "\"unlockLevel\":1")));
            Assert.Throws<FormatException>(() => Arena8EvolutionClient.Decode(Json.Replace("\"attackPm\":1200", "\"attackPm\":9")));
        }
    }
}
