using System.Linq;
using Aetheria.PetArena.Infrastructure;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // Requirements, availability and before/after preview of the published
    // forms. It never grants an evolution; the engine owns the level decision.
    public static class Arena8EvolutionPanel
    {
        public const string PanelName = "coop-evolution-panel";

        public static VisualElement Build(string petName, int level, Arena8EvolutionClient.Pet evolution)
        {
            var panel = new VisualElement { name = PanelName };
            panel.AddToClassList("arena-panel");
            panel.Add(new Label(CampaignLocale.Text("evolution.title", "Evolution") +
                " · " + petName + " · Lv " + level) { name = "coop-evolution-title" });
            var active = Arena8EvolutionClient.Active(evolution, level);
            var next = Arena8EvolutionClient.Next(evolution, level);
            var current = active == null
                ? CampaignLocale.Text("evolution.base_form", "Base form") + " · " +
                  (next == null ? "—" : string.Format(CampaignLocale.Text("evolution.unlocks_at", "Unlocks at Lv{0}"),
                      next.unlockLevel))
                : CombatStatusText.Form(Arena8EvolutionClient.Stage(evolution, level)) + " · " +
                  CampaignLocale.Text("evolution.auto", "unlocks automatically when the Pet reaches its level");
            panel.Add(new Label(current) { name = "coop-evolution-current" });
            foreach (var form in evolution.forms.OrderBy(form => form.unlockLevel))
            {
                var row = new VisualElement { name = "coop-evolution-form-" + form.id };
                row.AddToClassList("arena-meta");
                var status = level >= form.unlockLevel
                    ? CampaignLocale.Text("evolution.unlocked", "Unlocked")
                    : string.Format(CampaignLocale.Text(form == next ? "evolution.unlocks_at" : "evolution.requires",
                        form == next ? "Unlocks at Lv{0}" : "Requires Lv{0}"), form.unlockLevel);
                row.Add(new Label(CombatStatusText.Form(Arena8EvolutionClient.Stage(evolution, form.unlockLevel)) +
                    " · Lv" + form.unlockLevel + " · " + status));
                var gains = new[]
                {
                    Arena8EvolutionClient.Multiplier(form.healthPm) is { } hp ? "HP " + hp : null,
                    Arena8EvolutionClient.Multiplier(form.attackPm) is { } attack ? "ATK " + attack : null,
                    Arena8EvolutionClient.Multiplier(form.defensePm) is { } defense ? "DEF " + defense : null,
                }.Where(value => value != null).ToArray();
                row.Add(new Label(gains.Length == 0
                    ? CampaignLocale.Text("evolution.stats_unchanged", "Stats unchanged")
                    : "Stats " + string.Join(" · ", gains)));
                var kit = new[]
                {
                    Arena8EvolutionClient.Title(evolution, form.kit.guard) is { } guard ? "Guard: " + guard : null,
                    Arena8EvolutionClient.Title(evolution, form.kit.skill) is { } skill ? "Skill: " + skill : null,
                    Arena8EvolutionClient.Title(evolution, form.kit.signature) is { } signature ? "Signature: " + signature : null,
                    Arena8EvolutionClient.Title(evolution, form.kit.ultimate) is { } ultimate ? "Ultimate: " + ultimate : null,
                    Arena8EvolutionClient.Title(evolution, form.kit.fireZone) is { } zone ? "Fire Zone: " + zone : null,
                }.Where(value => value != null).ToArray();
                row.Add(new Label(kit.Length == 0
                    ? CampaignLocale.Text("evolution.kit_unchanged", "Kit unchanged")
                    : string.Join(" · ", kit)));
                panel.Add(row);
            }
            panel.Add(new Label(CampaignLocale.Text("evolution.note",
                "Forms change the authored stats and the battle kit. " +
                "The next battle uses the form of the committed Pet level.")) { name = "coop-evolution-note" });
            return panel;
        }
    }
}
