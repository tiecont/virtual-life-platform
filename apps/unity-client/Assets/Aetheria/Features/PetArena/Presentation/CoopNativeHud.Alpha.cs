using System;
using System.Globalization;
using Aetheria.Networking;
using Aetheria.PetArena.Infrastructure;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class CoopNativeHud
    {
        private Wave1Pet alphaPet;
        private Sprite alphaPetPortrait;

        internal void ConfigureAlphaCampaign(Wave1Pet pet)
        {
            alphaPet = pet;
            if (pet == null) return;
            var approved = Resources.Load<PrivateDuelActorArt>("PrivateDuelActors/" + pet.petId);
            if (approved != null && approved.PetId == pet.petId)
                alphaPetPortrait = approved.Find(PrivateDuelPose.Idle)?.Sample(0, false);
        }

        private bool IsAlphaCampaignView(CoopNativeView view) =>
            alphaPet != null && view.RulesetId == CoopNativeView.FunctionalSoloRuleset && view.Own.PetId == alphaPet.petId;

        private string BattleTurnLabel(CoopNativeView view, double? remaining)
        {
            if (!IsAlphaCampaignView(view)) return CoopNativePresenter.TurnLabel(view, remaining);
            if (view.Terminal) return view.Phase == "won" ? "Victory" : "Defeat";
            if (view.Phase == "ready") return "Ready to fight";
            if (remaining == 0 || view.ActiveSeat != view.You) return "Waiting for the next turn";
            var round = FormattableString.Invariant($"Round {view.Round} · Your turn");
            return remaining.HasValue ? round + FormattableString.Invariant($" · {Math.Ceiling(remaining.Value / 1000):0} s") : round;
        }

        private void ApplyAlphaCampaignPortraits(VisualElement presentation, CoopNativeView view)
        {
            if (!IsAlphaCampaignView(view)) return;
            var seat = view.You;
            var name = presentation.Q<Label>("coop-seat-label-" + seat);
            name.text = $"{alphaPet.name} · Lv {alphaPet.level} · {Title(alphaPet.element, "Pet")}";
            var health = presentation.Q<ProgressBar>("coop-seat-health-" + seat);
            health.title = $"{alphaPet.name} · {view.Own.Health}/{view.Own.MaxHealth} HP";
            health.tooltip = health.title;
            var member = presentation.Q(CoopNativePresentation.SeatPrefix + seat);
            member.Insert(1, new Label($"{view.Own.Health}/{view.Own.MaxHealth} HP"));
            presentation.Q("coop-seat-contribution-" + seat)?.RemoveFromHierarchy();
            if (alphaPetPortrait != null)
            {
                var portrait = new Image { sprite = alphaPetPortrait, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
                portrait.style.height = 134;
                member.Add(portrait);
            }

            var opponent = presentation.Q<Label>(CoopNativePresentation.BossName);
            var enemy = view.BossState;
            var title = Title(view.BossId, "Opponent");
            opponent.text = title + $" · {enemy.Health}/{enemy.MaxHealth} HP" +
                (enemy.Phase > 1 ? $" · Phase {enemy.Phase}" : "") + (enemy.Shield > 0 ? $" · Shield {enemy.Shield}" : "");
        }

        private static string Title(string id, string fallback) => string.IsNullOrEmpty(id) ? fallback :
            CultureInfo.InvariantCulture.TextInfo.ToTitleCase(id.Replace('-', ' '));
    }
}
