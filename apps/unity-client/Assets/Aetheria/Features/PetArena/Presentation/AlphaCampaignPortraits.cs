using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    // The player cards are the three admitted shared race bases. Warden cards
    // refer to the exact Wave 1 opponent from the corresponding published map.
    internal static class AlphaCampaignPortraits
    {
        private const string ResourcePrefix = "PrivateDuelActors/Portraits/";

        internal static Texture2D PetForm(string petId, int form) => form > 0
            ? Resources.Load<Texture2D>($"Arena8Art/Pets/{petId}/Form{form}/Portrait") : null;

        internal static Texture2D Race(string petId, int form = 0) => PetForm(petId, form) ?? (petId switch
        {
            "fire-coalwhisk" or "ground-clodkin" or "water-dewskip" => Resources.Load<Texture2D>(ResourcePrefix + petId),
            _ => null
        });

        internal static Texture2D WardenForm(string opponentId, int form) => form > 0
            ? Resources.Load<Texture2D>($"Arena8Art/Wardens/{opponentId}/Form{form}/Portrait") : null;

        internal static Texture2D Warden(string opponentId, int form)
        {
            var authored = WardenForm(opponentId, form);
            if (authored != null) return authored;
            var petId = opponentId switch
            {
                "cinder-terraces-warden" => "fire-pyrecrown",
                "tideglass-lagoon-warden" => "water-lagoonarch",
                _ => null
            };
            return petId == null ? null : Resources.Load<Texture2D>(ResourcePrefix + petId);
        }
    }
}
