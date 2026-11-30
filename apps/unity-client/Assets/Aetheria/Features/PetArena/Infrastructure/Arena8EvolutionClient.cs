using System;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

namespace Aetheria.PetArena.Infrastructure
{
    // Player-facing evolution catalog from the active published bundle. It is
    // display data only: the committed battle projection stays authoritative.
    public sealed class Arena8EvolutionClient
    {
        [DataContract]
        public sealed class Catalog
        {
            [DataMember(IsRequired = true)] public string configDigest;
            [DataMember(IsRequired = true)] public Pet[] pets;
        }

        [DataContract]
        public sealed class Pet
        {
            [DataMember(IsRequired = true)] public string id, name, element;
            [DataMember(IsRequired = true)] public Form[] forms;
        }

        [DataContract]
        public sealed class Form
        {
            [DataMember(IsRequired = true)] public string id;
            [DataMember(IsRequired = true)] public int unlockLevel, healthPm, attackPm, defensePm;
            [DataMember(IsRequired = true)] public Kit kit;
        }

        [DataContract]
        public sealed class Kit
        {
            [DataMember] public string guard, skill, signature, ultimate, fireZone;
        }

        private readonly Wave1LocalApi session;

        public Arena8EvolutionClient(Wave1LocalApi session) =>
            this.session = session ?? throw new ArgumentNullException(nameof(session));

        public async Task<Catalog> ReadAsync(CancellationToken cancellation)
        {
            var view = Decode(await session.CoopRequest("/v1/pets/wave-a/arena8/evolution", null, cancellation));
            if (view.pets.Any(pet => pet.forms.Length is < 1 or > 3))
                throw new FormatException("Invalid evolution form count");
            return view;
        }

        public static Catalog Decode(string json)
        {
            if (string.IsNullOrWhiteSpace(json) || json.Length > 1_048_576)
                throw new FormatException("Invalid evolution catalog");
            var serializer = new DataContractJsonSerializer(typeof(Catalog));
            Catalog view;
            try
            {
                using var stream = new MemoryStream(Encoding.UTF8.GetBytes(json));
                view = serializer.ReadObject(stream) as Catalog;
            }
            catch (SerializationException)
            {
                throw new FormatException("Invalid evolution catalog");
            }
            if (view?.pets == null || view.configDigest?.Length != 64 ||
                view.configDigest.Any(character => !Uri.IsHexDigit(character)))
                throw new FormatException("Invalid evolution catalog");
            foreach (var pet in view.pets)
            {
                if (pet == null || string.IsNullOrEmpty(pet.id) || string.IsNullOrEmpty(pet.name) ||
                    pet.forms == null || pet.forms.Length == 0)
                    throw new FormatException("Invalid evolution Pet");
                foreach (var form in pet.forms)
                {
                    if (form == null || string.IsNullOrEmpty(form.id) || form.unlockLevel is < 2 or > 100 ||
                        form.healthPm is < 500 or > 2000 || form.attackPm is < 500 or > 2000 ||
                        form.defensePm is < 500 or > 2000)
                        throw new FormatException("Invalid evolution form");
                }
            }
            return view;
        }

        /// <summary>Active form stage for a committed Pet level (0 = base).</summary>
        public static int Stage(Pet pet, int level)
        {
            var stage = 0;
            foreach (var form in pet.forms.OrderBy(form => form.unlockLevel))
            {
                if (level < form.unlockLevel) break;
                stage += 1;
            }
            return stage;
        }

        public static Form Active(Pet pet, int level) => pet.forms
            .Where(form => level >= form.unlockLevel)
            .OrderBy(form => form.unlockLevel)
            .LastOrDefault();

        public static Form Next(Pet pet, int level) => pet.forms
            .Where(form => level < form.unlockLevel)
            .OrderBy(form => form.unlockLevel)
            .FirstOrDefault();

        /// <summary>Readable authored ability title derived from its published id.</summary>
        public static string Title(Pet pet, string skillId)
        {
            if (string.IsNullOrEmpty(skillId)) return null;
            var prefix = pet.id + "-";
            var name = skillId.StartsWith(prefix, StringComparison.Ordinal) ? skillId.Substring(prefix.Length) : skillId;
            if (name.Length == 0) return null;
            var title = name.Replace('-', ' ');
            return char.ToUpperInvariant(title[0]) + title.Substring(1);
        }

        public static string Multiplier(int permille) =>
            permille == 1_000 ? null : ((permille - 1_000) / 10f).ToString("+0.#;-0.#") + "%";
    }
}
