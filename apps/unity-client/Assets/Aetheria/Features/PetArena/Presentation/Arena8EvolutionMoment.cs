using System.Linq;
using Aetheria.PetArena.Infrastructure;
using Aetheria.PetArena.Vfx;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // Announces a form the player has not seen yet. The committed Pet level
    // already decided the form; this only presents it and remembers it.
    public static class Arena8EvolutionMoment
    {
        private const string SeenPrefix = "aetheria.form.seen.";

        public sealed class Pending
        {
            public Wave1Pet Pet;
            public Arena8EvolutionClient.Pet Evolution;
            public Arena8EvolutionClient.Form Form;
            public int Stage;
        }

        public static Pending Find(Arena8EvolutionClient.Catalog catalog, Wave1State state)
        {
            if (catalog?.pets == null || state?.pets == null) return null;
            foreach (var pet in state.pets)
            {
                if (pet == null) continue;
                var evolution = catalog.pets.FirstOrDefault(candidate => candidate.id == pet.petId);
                if (evolution == null) continue;
                var stage = Arena8EvolutionClient.Stage(evolution, pet.level);
                if (stage <= Seen(pet)) continue;
                return new Pending
                {
                    Pet = pet, Evolution = evolution, Stage = stage,
                    Form = evolution.forms.Where(form => pet.level >= form.unlockLevel)
                        .OrderBy(form => form.unlockLevel).LastOrDefault(),
                };
            }
            return null;
        }

        public static void MarkSeen(Pending pending)
        {
            if (pending == null) return;
            PlayerPrefs.SetInt(Key(pending.Pet), pending.Stage);
            PlayerPrefs.Save();
        }

        public static CombatCutInModel Model(Pending pending)
        {
            if (pending == null) throw new System.ArgumentNullException(nameof(pending));
            return CombatCutInCatalog.Transformation(pending.Pet.name,
                CombatStatusText.Form(pending.Stage), pending.Evolution.element,
                "Lv " + pending.Pet.level + Multipliers(pending.Form) +
                (AlphaCampaignPortraits.PetForm(pending.Pet.petId, pending.Stage) == null ? " · Form artwork pending" : ""),
                AlphaCampaignPortraits.Race(pending.Pet.petId, pending.Stage));
        }

        // The announcement reuses the authored reward cue. Scenes without an
        // audio director get the authored presentation once, so the hub can
        // announce without duplicating the battle audio setup.
        private static ArenaAudioDirector audio;

        public static void PlayCue()
        {
            var director = UnityEngine.Object.FindFirstObjectByType<ArenaAudioDirector>();
            if (director == null)
            {
                if (audio == null)
                {
                    var prefab = Resources.Load<GameObject>("ArenaPresentation");
                    if (prefab == null) return;
                    audio = UnityEngine.Object.Instantiate(prefab).GetComponent<ArenaAudioDirector>();
                    if (audio != null) UnityEngine.Object.DontDestroyOnLoad(audio.gameObject);
                }
                director = audio;
            }
            director?.Play(ArenaAudioCue.Reward);
        }

        public static CombatCutIn Show(VisualElement host, Pending pending, bool reducedMotion)
        {
            if (pending == null || host == null) return null;
            PlayCue();
            var card = CombatCutIn.Show(host, Model(pending), reducedMotion);
            MarkSeen(pending);
            return card;
        }

        private static string Multipliers(Arena8EvolutionClient.Form form)
        {
            if (form == null) return "";
            var gains = new[]
            {
                Arena8EvolutionClient.Multiplier(form.healthPm) is { } hp ? "HP " + hp : null,
                Arena8EvolutionClient.Multiplier(form.attackPm) is { } attack ? "ATK " + attack : null,
                Arena8EvolutionClient.Multiplier(form.defensePm) is { } defense ? "DEF " + defense : null,
            }.Where(value => value != null).ToArray();
            return gains.Length == 0 ? "" : " · " + string.Join(" · ", gains);
        }

        private static int Seen(Wave1Pet pet) => PlayerPrefs.GetInt(Key(pet), 0);

        private static string Key(Wave1Pet pet) =>
            SeenPrefix + (string.IsNullOrEmpty(pet.ownedPetInstanceId) ? pet.petId : pet.ownedPetInstanceId);
    }
}
