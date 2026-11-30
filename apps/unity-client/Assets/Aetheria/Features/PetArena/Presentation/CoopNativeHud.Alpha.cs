using System;
using System.Collections.Generic;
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
        private CoopNativeView alphaDisplayedView;
        private string alphaPetContact, alphaEnemyContact;
        private float alphaContactUntil;

        internal void ConfigureAlphaCampaign(Wave1Pet pet)
        {
            alphaPet = pet;
            alphaPetPortrait = AlphaCampaignPortraits.Race(pet?.petId);
            alphaOpponentId = null;
            alphaOpponentPortrait = null;
            alphaDisplayedView = null;
            alphaContactUntil = 0;
        }

        private bool IsAlphaCampaignView(CoopNativeView view) =>
            alphaPet != null && view.RulesetId == CoopNativeView.FunctionalSoloRuleset &&
            view.Participants.Count == 1 && view.Own.PetId == alphaPet.petId;

        private string BattleTurnLabel(CoopNativeView view, double? remaining)
        {
            if (!IsAlphaCampaignView(view)) return CoopNativePresenter.TurnLabel(view, remaining);
            if (view.Terminal) return view.Phase == "won" ? "Victory" : "Defeat";
            if (view.Phase == "ready") return "Ready to fight";
            if (session?.HasTransportFault == true) return "Connection interrupted";
            var round = FormattableString.Invariant($"Round {view.Round} · Turn {view.Turn}");
            if (remaining == 0 || view.ActiveSeat != view.You) return round + " · Waiting for the next turn";
            round += " · Your turn";
            return remaining.HasValue ? round + FormattableString.Invariant($" · {Math.Ceiling(remaining.Value / 1000):0} s") : round;
        }

        private void ApplyAlphaCampaignPortraits(VisualElement presentation, CoopNativeView view)
        {
            var alpha = IsAlphaCampaignView(view);
            var documentRoot = document.rootVisualElement;
            documentRoot.EnableInClassList("alpha-battle-ui", alpha);
            if (!alpha) return;
            var actions = presentation.Q("coop-actions");
            actions.AddToClassList("alpha-ability-tray");
            actions.AddToClassList("alpha-campaign-actions");
            foreach (var ability in view.Abilities)
            {
                var button = actions.Q<Button>(CoopNativePresentation.ActionPrefix + ability.Kind);
                if (button == null) continue;
                var cost = new List<string>(2);
                if (ability.Mana > 0) cost.Add(ability.Mana + " MP");
                if (ability.Rage > 0) cost.Add(ability.Rage + " Rage");
                var level = view.Own.SkillLevels[view.SlotForAbility(ability.Kind)];
                var price = cost.Count == 0 ? "Free" : string.Join(" + ", cost);
                button.text = CoopNativePresentation.AbilityTitle(view, ability.Kind, ability) + $"\nLv {level} · {price}";
                if (ability.Cooldown > 0) button.text += "\n" + CampaignLocale.Format("battle.action.cooldown", "Cooldown {0}", ability.Cooldown);
            }
            var sheet = Resources.Load<StyleSheet>("AlphaBattle");
            if (sheet != null && !documentRoot.styleSheets.Contains(sheet)) documentRoot.styleSheets.Add(sheet);

            var turn = presentation.Q<Label>(CoopNativePresentation.TurnName);
            turn.EnableInClassList("alpha-turn-ready", view.Phase == "ready");
            turn.EnableInClassList("alpha-turn-won", view.Phase == "won");
            turn.EnableInClassList("alpha-turn-lost", view.Phase == "lost");
            UpdateAlphaContact(view);

            var seat = view.You;
            var own = view.Own;
            var member = presentation.Q(CoopNativePresentation.SeatPrefix + seat);
            SetAlphaCombatant(member, alphaPet.element);
            var displayName = string.IsNullOrWhiteSpace(alphaPet.name) ? Title(own.PetId, "Your Pet") : alphaPet.name;
            var name = member.Q<Label>("coop-seat-label-" + seat);
            name.text = displayName;
            name.enableRichText = false;
            name.AddToClassList("alpha-combat-name");

            var player = AlphaPlayerPresentation.Current;
            var tamer = new VisualElement();
            tamer.AddToClassList("alpha-tamer");
            var avatar = player.Portrait();
            if (avatar != null)
            {
                var image = new Image { sprite = avatar, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
                image.AddToClassList("alpha-tamer-avatar");
                tamer.Add(image);
            }
            tamer.Add(AlphaLabel(string.IsNullOrWhiteSpace(player.displayName) ? "You" : player.displayName, "alpha-tamer-name"));
            member.Insert(0, tamer);
            member.Insert(2, AlphaLabel($"Lv {own.Level} · {Title(alphaPet.element, "Pet")}" +
                (own.Form > 0 ? " · " + CombatStatusText.Form(own.Form) : ""), "alpha-combat-detail"));

            var health = member.Q<ProgressBar>("coop-seat-health-" + seat);
            SetAlphaHealth(member, health, own.Health, own.MaxHealth);
            var resources = member.Q<Label>("coop-seat-resources-" + seat);
            resources.text = $"Mana {own.Mana}     Rage {own.Rage}" +
                (own.Shield > 0 ? "\n" + CombatStatusText.Shield(own.Shield) : "") +
                (own.UltimateReady ? "\nUltimate ready" : "");
            resources.AddToClassList("alpha-combat-resources");
            member.Q("coop-seat-contribution-" + seat)?.RemoveFromHierarchy();

            var opponent = presentation.Q<Label>(CoopNativePresentation.BossName);
            var enemy = view.BossState;
            var enemyPanel = opponent.parent;
            var element = OpponentElement(view.BossId);
            SetAlphaCombatant(enemyPanel, element);
            var scout = view.BossId?.EndsWith("-regular", StringComparison.Ordinal) == true;
            opponent.text = Title(scout ? view.BossId.Substring(0, view.BossId.Length - "-regular".Length) + "-scout" : view.BossId, "Opponent");
            opponent.AddToClassList("alpha-combat-name");
            enemyPanel.Insert(0, AlphaLabel(scout ? "Scout encounter" : "Warden encounter", "alpha-combat-role"));
            enemyPanel.EnableInClassList("alpha-combat-form-two", enemy.Phase >= 2);
            // The Alpha card owns the form line; the generic fallback label stays out.
            enemyPanel.Q("coop-boss-form")?.RemoveFromHierarchy();
            enemyPanel.Insert(2, AlphaLabel((element == null ? "" : Title(element, "") + " · ") +
                CombatStatusText.Form(enemy.Phase) +
                (enemy.Shield > 0 ? " · " + CombatStatusText.Shield(enemy.Shield) : ""), "alpha-combat-detail"));
            SetAlphaHealth(enemyPanel, enemyPanel.Q<ProgressBar>(CoopNativePresentation.BossName + "-meter"), enemy.Health, enemy.MaxHealth);
            var telegraph = enemyPanel.Q<Label>("coop-telegraph");
            if (!view.Terminal && view.PendingAttack != null && telegraph != null)
            {
                var attack = view.PendingAttack;
                var timing = attack.Remaining == 1 ? "In 1 turn" : $"In {attack.Remaining} turns";
                telegraph.text = $"Incoming attack\n{timing} · {attack.Damage} base damage each\nTarget: " +
                    (attack.Targets == 1 ? displayName : $"{attack.Targets} targets");
                telegraph.enableRichText = false;
                telegraph.AddToClassList("alpha-telegraph");
                member.EnableInClassList("alpha-combat-targeted", attack.Targets == 1);
            }
            else telegraph?.RemoveFromHierarchy();

            if (view.BossId != alphaOpponentId)
            {
                alphaOpponentId = view.BossId;
                // Regular encounters use their element until a finished canonical Scout portrait is available.
                alphaOpponentPortrait = view.BossId switch
                {
                    "cinder-terraces-regular" => Resources.Load<Texture2D>("WaveD4/Icons/element_fire"),
                    "tideglass-lagoon-regular" => Resources.Load<Texture2D>("WaveD4/Icons/element_water"),
                    _ => AlphaCampaignPortraits.Warden(view.BossId)
                };
            }
            AddAlphaPortrait(presentation.Q("coop-seats"), alphaPetPortrait, null);
            AddAlphaPortrait(presentation.Q("coop-opponents"), alphaOpponentPortrait, scout ? Title(element, "Element") : null, scout);
            AddAlphaContact(member, alphaPetContact);
            AddAlphaContact(enemyPanel, alphaEnemyContact);
        }

        private void UpdateAlphaContact(CoopNativeView view)
        {
            var before = alphaDisplayedView;
            if (ReferenceEquals(before, view)) return;
            alphaDisplayedView = view;
            if (before?.Version == view.Version && before.Epoch == view.Epoch && before.BossId == view.BossId) return;
            alphaContactUntil = 0;
            if (before == null || before.Epoch != view.Epoch || before.BossId != view.BossId ||
                before.Version + 1 != view.Version || session?.State?.ReceiptId == null) return;

            var damage = view.Own.Contribution.Damage;
            var healing = view.Own.Contribution.Healing;
            var playerChanges = new List<string>(2);
            if (before.Own.Health > view.Own.Health) playerChanges.Add($"−{before.Own.Health - view.Own.Health} HP");
            if (healing > before.Own.Contribution.Healing) playerChanges.Add($"+{healing - before.Own.Contribution.Healing} healed");
            alphaPetContact = string.Join(" · ", playerChanges);
            alphaEnemyContact = damage > before.Own.Contribution.Damage
                ? $"{damage - before.Own.Contribution.Damage} damage dealt"
                : view.BossState.Health < before.BossState.Health
                    ? $"−{before.BossState.Health - view.BossState.Health} HP"
                    : "";
            alphaContactUntil = Time.unscaledTime + 2f;
        }

        private void AddAlphaContact(VisualElement panel, string text)
        {
            var remaining = alphaContactUntil - Time.unscaledTime;
            if (remaining <= 0 || string.IsNullOrEmpty(text)) return;
            var tag = AlphaLabel(text, "alpha-combat-contact");
            panel.Add(tag);
            tag.schedule.Execute(tag.RemoveFromHierarchy).StartingIn(Mathf.CeilToInt(remaining * 1000));
        }

        private static void SetAlphaHealth(VisualElement panel, ProgressBar bar, uint hp, uint max)
        {
            var text = $"{hp} / {max} HP";
            bar.title = text;
            bar.tooltip = text;
            bar.AddToClassList("alpha-combat-health");
            panel.Insert(panel.IndexOf(bar), AlphaLabel(text, "alpha-combat-hp"));
        }

        private static void SetAlphaCombatant(VisualElement panel, string element)
        {
            panel.AddToClassList("alpha-combat-card");
            if (element is "fire" or "water" or "ground") panel.AddToClassList("alpha-combat-" + element);
        }

        private static void AddAlphaPortrait(VisualElement side, Texture2D texture, string caption, bool sigil = false)
        {
            if (texture == null) return;
            var art = new VisualElement { pickingMode = PickingMode.Ignore };
            art.AddToClassList("alpha-combat-art");
            var image = new Image { image = texture, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
            image.AddToClassList(sigil ? "alpha-combat-sigil" : "alpha-combat-portrait");
            art.Add(image);
            if (caption != null) art.Add(AlphaLabel(caption, "alpha-combat-caption"));
            side.Add(art);
        }

        private static Label AlphaLabel(string text, string className)
        {
            var label = new Label(text) { enableRichText = false, pickingMode = PickingMode.Ignore };
            label.AddToClassList(className);
            return label;
        }

        private static string OpponentElement(string opponent) => opponent switch
        {
            "cinder-terraces-regular" or "cinder-terraces-warden" => "fire",
            "tideglass-lagoon-regular" or "tideglass-lagoon-warden" => "water",
            _ => null
        };

        private static string Title(string id, string fallback) => string.IsNullOrEmpty(id) ? fallback :
            CultureInfo.InvariantCulture.TextInfo.ToTitleCase(id.Replace('-', ' '));
    }
}
