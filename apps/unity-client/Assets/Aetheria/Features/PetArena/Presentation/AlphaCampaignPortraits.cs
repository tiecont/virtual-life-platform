using UnityEngine;

namespace Aetheria.PetArena.Presentation
{
    // The player cards are the three admitted shared race bases. Warden cards
    // refer to the exact Wave 1 opponent from the corresponding published map.
    internal static class AlphaCampaignPortraits
    {
        private const string ResourcePrefix = "PrivateDuelActors/Portraits/";

        internal static Texture2D Race(string petId) => petId switch
        {
            "fire-coalwhisk" or "ground-clodkin" or "water-dewskip" => Resources.Load<Texture2D>(ResourcePrefix + petId),
            _ => null
        };

        internal static Texture2D Warden(string opponentId)
        {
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
