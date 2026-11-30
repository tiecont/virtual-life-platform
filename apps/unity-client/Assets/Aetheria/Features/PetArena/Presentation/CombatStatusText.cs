using System.Globalization;

namespace Aetheria.PetArena.Presentation
{
    // One localized vocabulary for committed statuses and Boss forms. Unknown
    // kinds fall back to a readable form of the engine token instead of hiding
    // the state, and no value here is ever used for combat math.
    public static class CombatStatusText
    {
        public static string Name(string kind)
        {
            switch (kind)
            {
                case "attack-buff": return CampaignLocale.Text("battle.status.attack_buff", "Attack Up");
                case "defense-buff": return CampaignLocale.Text("battle.status.defense_buff", "Defense Up");
                case "vulnerability": return CampaignLocale.Text("battle.status.vulnerability", "Vulnerable");
                case "armor-break": return CampaignLocale.Text("battle.status.armor_break", "Armor Break");
                case "curse": return CampaignLocale.Text("battle.status.curse", "Curse");
                case "damage-over-time":
                case "dot": return CampaignLocale.Text("battle.status.periodic", "Damage over time");
                case "chill": return CampaignLocale.Text("battle.status.chill", "Chill");
                case "shield": return CampaignLocale.Text("battle.status.shield", "Shield");
                default: return Title(kind);
            }
        }

        public static string Turns(int turns) =>
            turns.ToString(CultureInfo.InvariantCulture) + " " + CampaignLocale.Text(
                turns == 1 ? "battle.status.turn" : "battle.status.turns", turns == 1 ? "turn" : "turns");

        public static string WithTurns(string kind, int turns) =>
            turns > 0 ? Name(kind) + " · " + Turns(turns) : Name(kind);

        public static string Shield(uint shield) => shield == 0
            ? "" : CampaignLocale.Text("battle.status.shield", "Shield") + " " + shield.ToString(CultureInfo.InvariantCulture);

        public static string Form(int stage) => stage switch
        {
            >= 3 => CampaignLocale.Text("battle.form_three", "Form III"),
            2 => CampaignLocale.Text("battle.form_two", "Form II"),
            _ => CampaignLocale.Text("battle.form_one", "Form I"),
        };

        private static string Title(string kind)
        {
            if (string.IsNullOrEmpty(kind)) return "";
            var title = kind.Replace('-', ' ');
            return char.ToUpperInvariant(title[0]) + title.Substring(1);
        }
    }
}
