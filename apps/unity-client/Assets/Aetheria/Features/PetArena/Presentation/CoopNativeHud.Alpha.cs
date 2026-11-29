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
        private Texture2D alphaPetPortrait, alphaOpponentPortrait;
        private string alphaOpponentId;

        internal void ConfigureAlphaCampaign(Wave1Pet pet)
        {
            alphaPet = pet;
            alphaPetPortrait = AlphaCampaignPortraits.Race(pet?.petId);
            alphaOpponentId = null;
            alphaOpponentPortrait = null;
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
                member.Add(Portrait(alphaPetPortrait));
                member.Add(new Label("Race portrait"));
            }

            var opponent = presentation.Q<Label>(CoopNativePresentation.BossName);
            var enemy = view.BossState;
            var title = Title(view.BossId, "Opponent");
            opponent.text = title + $" · {enemy.Health}/{enemy.MaxHealth} HP" +
                (enemy.Phase > 1 ? $" · Phase {enemy.Phase}" : "") + (enemy.Shield > 0 ? $" · Shield {enemy.Shield}" : "");
            if (view.BossId != alphaOpponentId)
            {
                alphaOpponentId = view.BossId;
                alphaOpponentPortrait = AlphaCampaignPortraits.Warden(alphaOpponentId);
            }
            if (alphaOpponentPortrait != null) opponent.parent.Add(Portrait(alphaOpponentPortrait));
        }

        private static Image Portrait(Texture2D texture)
        {
            var image = new Image { image = texture, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
            image.style.height = 134;
            return image;
        }

        private static string Title(string id, string fallback) => string.IsNullOrEmpty(id) ? fallback :
            CultureInfo.InvariantCulture.TextInfo.ToTitleCase(id.Replace('-', ' '));
    }
}
