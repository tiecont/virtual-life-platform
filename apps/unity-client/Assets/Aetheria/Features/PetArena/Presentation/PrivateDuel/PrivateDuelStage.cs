using System;
using System.Collections.Generic;
using System.Linq;
using Aetheria.Networking;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // Receives committed data from the private duel route. The layout review has no session.
    public sealed partial class PrivateDuelStage : IDisposable
    {
        private const double InputReserveMilliseconds = 3000;
        private const float FadeSeconds = .12f;
        private const float MaxCombatSeconds = 2.65f;
        private static readonly string[][] LayoutReviewRows =
        {
            new[] { "mana", "heart", "shield", "rage", "frost", "sword", "astral", "mana" },
            new[] { "sword", "nature", "rage", "shield", "mana", "heart", "frost", "rage" },
            new[] { "heart", "shield", "special", "sword", "rage", "nature", "heart", "shield" },
            new[] { "rage", "frost", "mana", "nature", "sword", "heart", "mana", "frost" },
            new[] { "shield", "mana", "astral", "heart", "special", "mana", "sword", "nature" },
            new[] { "nature", "sword", "heart", "frost", "shield", "rage", "shield", "heart" },
            new[] { "frost", "special", "shield", "rage", "heart", "nature", "mana", "sword" },
            new[] { "mana", "shield", "sword", "astral", "rage", "frost", "nature", "shield" }
        };

        private readonly VisualElement host = new() { name = "private-duel-stage" };
        private readonly CoopBoardMotion boardMotion = new();
        private readonly CoopJewelHudEffects jewelFeedback = new();
        private readonly Queue<PrivateDuelBeat> beats = new();
        private readonly Action<int> select;
        private readonly Action<string> cast;
        private readonly Action<PrivateDuelSound> playSound;
        private readonly Actor left = new(PrivateDuelSide.Left);
        private readonly Actor right = new(PrivateDuelSide.Right);
        private readonly Button returnBoard;
        private VisualElement center;
        private Label turnLabel;
        private double? shownSeconds;
        private CoopNativeView renderedView;
        private (long epoch, ulong version)? playedReceipt;
        private Actor source, target;
        private PrivateDuelBeat? activeBeat;
        private PrivateDuelActorArt.Clip clip, hit;
        private bool restoreBoard, contact, showJewelFeedback, reducedMotion;
        private float beatAge, combatAge;
        public bool IsPlaying => activeBeat.HasValue || beats.Count > 0 || restoreBoard;

        public PrivateDuelStage(VisualElement mount, Action<int> select, Action<string> cast, Action<PrivateDuelSound> playSound = null)
        {
            if (mount == null) throw new ArgumentNullException(nameof(mount));
            this.select = select ?? throw new ArgumentNullException(nameof(select));
            this.cast = cast ?? throw new ArgumentNullException(nameof(cast));
            this.playSound = playSound;
            host.AddToClassList("private-duel");
            if (Resources.Load<Texture2D>("BattleBackdrops/tideglass-lagoon") is { } backdrop)
                host.style.backgroundImage = new StyleBackground(backdrop);
            CampaignLocale.ApplyFont(host);
            foreach (var path in new[] { "Wave1", "FunctionalTiles/FunctionalGemStates", "PrivateDuel" })
                if (Resources.Load<StyleSheet>(path) is { } sheet) host.styleSheets.Add(sheet);
            returnBoard = new Button(ResetPresentation) { name = "private-duel-return-board", text = "Return to board" };
            returnBoard.AddToClassList("battle-return-board");
            host.RegisterCallback<GeometryChangedEvent>(_ => Size());
            mount.Add(host);
            ShowLayoutReview();
        }

        public void BindActors(PrivateDuelActorArt leftActor, PrivateDuelActorArt rightActor)
        {
            leftActor?.RequireUsableBinding();
            rightActor?.RequireUsableBinding();
            ResetPresentation();
            left.Art = leftActor;
            right.Art = rightActor;
            left.AttachArt();
            right.AttachArt();
        }

        public void ShowLayoutReview()
        {
            ResetPresentation();
            renderedView = null;
            playedReceipt = null;
            var review = BattleScreenLayout.Stage();
            var boardCenter = BattleScreenLayout.Center("coop-board");
            var board = boardCenter[0];
            board.AddToClassList("functional-gem-board");
            for (var index = 0; index < CoopNativeView.Cells; index++)
            {
                var kind = LayoutReviewRows[index / 8][index % 8];
                var tile = new Button { tooltip = kind, focusable = false };
                tile.AddToClassList("coop-functional-tile");
                tile.AddToClassList("functional-gem-cell");
                var icon = new VisualElement { pickingMode = PickingMode.Ignore };
                icon.AddToClassList("functional-gem-art");
                icon.style.backgroundImage = new StyleBackground(FunctionalGemArt.Get(kind));
                tile.Add(icon);
                BattleScreenLayout.AddCell(board, tile, index);
            }
            review.Add(boardCenter);
            Mount(review);
            left.ShowStats(null, null);
            right.ShowStats(null, null);
        }

        public void Render(CoopNativeView view, bool inputAvailable, int selected = -1)
        {
            if (view == null) throw new ArgumentNullException(nameof(view));
            if (!view.IsPrivateDuel || !view.IsFunctionalBoard || view.Participants.Count != 2)
                throw new ArgumentException("The private duel stage requires two admitted Pets and the functional board.", nameof(view));
            var opponent = view.Participants[1 - view.You];
            if (left.Art != null && !string.Equals(left.Art.PetId, view.Own.PetId, StringComparison.Ordinal) ||
                right.Art != null && !string.Equals(right.Art.PetId, opponent.PetId, StringComparison.Ordinal))
                throw new InvalidOperationException("A duel visual binding does not match its admitted Pet.");
            if (renderedView != null && renderedView.Epoch != view.Epoch) playedReceipt = null;
            ResetPresentation();
            renderedView = view;
            var content = CoopNativePresentation.Build(view, cell =>
            {
                if (IsPlaying) return;
                if (selected < 0 || !view.CanSwap(selected, cell)) playSound?.Invoke(PrivateDuelSound.Select);
                select(cell);
            }, action => { if (!IsPlaying) cast(action); }, selected, inputAvailable);
            var stage = content.Q("battle-stage");
            stage.Q("coop-opponents")?.RemoveFromHierarchy();
            stage.Q("coop-seats")?.RemoveFromHierarchy();
            Mount(content);
            left.ShowParticipantStats(view.Own, view.DuelEffects[view.You]);
            right.ShowParticipantStats(opponent, view.DuelEffects[opponent.Seat]);
        }

        public void PlayReceipt(CoopNativeView before, CoopNativeView after, IReadOnlyList<PrivateDuelBeat> verifiedBeats)
        {
            if (before == null || after == null || renderedView == null || before.Epoch != after.Epoch ||
                after.Epoch != renderedView.Epoch || after.Version != renderedView.Version ||
                after.Version <= before.Version || after.Version - before.Version != 1 ||
                playedReceipt == (after.Epoch, after.Version) || verifiedBeats == null || verifiedBeats.Count == 0)
                return;
            playedReceipt = (after.Epoch, after.Version);
            foreach (var beat in verifiedBeats) beats.Enqueue(beat);
            center.SetEnabled(false);
            host.Add(returnBoard);
        }

        public void Tick(float unscaledDelta, double? remainingMilliseconds, bool reducedMotion, bool vfxEnabled)
        {
            this.reducedMotion = reducedMotion;
            var seconds = remainingMilliseconds.HasValue ? Math.Ceiling(remainingMilliseconds.Value / 1000) : (double?)null;
            if (turnLabel != null && shownSeconds != seconds)
            {
                turnLabel.text = CoopNativePresenter.TurnLabel(renderedView, remainingMilliseconds);
                shownSeconds = seconds;
            }
            left.Idle(unscaledDelta, reducedMotion);
            right.Idle(unscaledDelta, reducedMotion);
            if (remainingMilliseconds <= InputReserveMilliseconds)
            {
                if (IsPlaying) ResetPresentation();
                return;
            }
            jewelFeedback.Update(unscaledDelta, 1, reducedMotion);
            if (restoreBoard)
            {
                beatAge += unscaledDelta;
                if (reducedMotion || beatAge >= FadeSeconds) RestoreBoard();
                else SetBoard(Mathf.Clamp01(beatAge / FadeSeconds));
                return;
            }
            if (!activeBeat.HasValue)
            {
                if (beats.Count == 0) return;
                BeginNext();
            }
            if (boardMotion.IsPlaying)
            {
                if (reducedMotion) boardMotion.Clear();
                else boardMotion.Update(unscaledDelta, 1);
                if (boardMotion.IsPlaying) return;
                DisplayBoard(activeBeat.Value.BoardAfter ?? renderedView.Board);
            }
            if (!showJewelFeedback)
            {
                showJewelFeedback = true;
                PresentJewelFeedback(activeBeat.Value, vfxEnabled);
            }
            if (clip == null)
            {
                if (activeBeat.Value.Pose == PrivateDuelPose.Victory) playSound?.Invoke(PrivateDuelSound.Victory);
                if (activeBeat.Value.Pose == PrivateDuelPose.Defeat) playSound?.Invoke(PrivateDuelSound.Defeat);
                EndBeat();
                if (beats.Count == 0) RestoreBoard();
                return;
            }
            combatAge += unscaledDelta;
            beatAge += unscaledDelta;
            SetBoard(reducedMotion ? 1f : 1f - Mathf.Clamp01(combatAge / FadeSeconds));
            var sourceTime = reducedMotion ? clip.Contact : beatAge;
            source.Show(clip.Sample(sourceTime, false));
            var reaction = activeBeat.Value.TargetReacts;
            if (!contact && (reducedMotion || beatAge >= clip.Contact))
            {
                contact = true;
                if (reaction) playSound?.Invoke(PrivateDuelSound.Impact);
                else if (clip.Pose == PrivateDuelPose.Victory) playSound?.Invoke(PrivateDuelSound.Victory);
                else if (clip.Pose == PrivateDuelPose.Defeat) playSound?.Invoke(PrivateDuelSound.Defeat);
            }
            if (contact && hit != null) target.Show(hit.Sample(reducedMotion ? hit.Contact : beatAge - clip.Contact, false));
            var effectTarget = reaction ? target : source;
            effectTarget.ShowEffect(vfxEnabled && !reducedMotion ? clip.SampleImpact(beatAge - clip.Contact) : null);
            var duration = reducedMotion ? .28f : Mathf.Max(clip.Duration, hit == null ? 0 : clip.Contact + hit.Duration);
            if (combatAge < MaxCombatSeconds && beatAge < duration) return;
            if (clip.Pose is PrivateDuelPose.Victory or PrivateDuelPose.Defeat)
            {
                source.Hold(clip.Sample(clip.Duration, false));
                if (hit != null) target.Hold(hit.Sample(hit.Duration, false));
            }
            EndBeat();
            if (combatAge >= MaxCombatSeconds) beats.Clear();
            if (beats.Count == 0)
            {
                restoreBoard = true;
                beatAge = 0;
            }
        }

        public void ResetPresentation()
        {
            boardMotion.Clear();
            jewelFeedback.Clear();
            beats.Clear();
            EndBeat();
            left.Restore();
            right.Restore();
            RestoreBoard();
        }

        private void RestoreBoard()
        {
            restoreBoard = false;
            combatAge = beatAge = 0;
            if (center != null)
            {
                DisplayBoard(renderedView?.Board);
                SetBoard(1);
                center.SetEnabled(true);
            }
            returnBoard.RemoveFromHierarchy();
        }

        public void Dispose()
        {
            ResetPresentation();
            host.RemoveFromHierarchy();
        }

        private void Mount(VisualElement content)
        {
            host.Clear();
            host.Add(content);
            turnLabel = content.Q<Label>(CoopNativePresentation.TurnName);
            shownSeconds = null;
            var stage = content.Q("battle-stage") ?? content;
            stage.Add(left.Panel);
            stage.Add(right.Panel);
            center = stage.Q("battle-center");
            Size();
        }

        private void Size()
        {
            var viewport = host.contentRect.size;
            if (center == null || viewport.x <= 0 || viewport.y <= 0) return;
            BattleScreenLayout.Size(host, viewport, fillViewport: false);
            var boardHeight = center[0].style.height.value.value;
            const float turnAndActionSpace = 104f;
            const float bottomInset = 16f;
            var boardArea = viewport.y - (renderedView == null ? bottomInset : turnAndActionSpace);
            var top = Mathf.Max(14f, (boardArea - boardHeight) * .5f);
            center.parent.style.paddingTop = top;
            left.Panel.style.top = top;
            right.Panel.style.top = top;
        }

        private void SetBoard(float opacity)
        {
            center.style.opacity = opacity;
            var size = Mathf.Lerp(.93f, 1f, opacity);
            center.style.scale = new Scale(new Vector3(size, size, 1));
        }

        private void BeginNext()
        {
            var beat = beats.Dequeue();
            activeBeat = beat;
            source = beat.Source == PrivateDuelSide.Left ? left : right;
            target = beat.Source == PrivateDuelSide.Left ? right : left;
            clip = beat.Pose.HasValue ? source.Art?.Find(beat.Pose.Value, beat.SkillId) : null;
            var response = beat.Pose switch {
                PrivateDuelPose.Victory => PrivateDuelPose.Defeat,
                PrivateDuelPose.Defeat => PrivateDuelPose.Victory,
                _ when beat.TargetReacts => (PrivateDuelPose?)PrivateDuelPose.Hit,
                _ => null
            };
            hit = response.HasValue && clip != null ? target.Art?.Find(response.Value) : null;
            showJewelFeedback = false;
            beatAge = 0;
            if (beat.BoardMotion == null)
            {
                DisplayBoard(beat.BoardAfter);
                return;
            }
            SetBoard(1);
            DisplayBoard(beat.BoardBefore);
            var clears = 0;
            if (!reducedMotion && boardMotion.Play(host, beat.BoardBefore, beat.BoardMotion,
                () => playSound?.Invoke(clears++ == 0 ? PrivateDuelSound.Match : PrivateDuelSound.Cascade)))
                playSound?.Invoke(PrivateDuelSound.Swap);
            else DisplayBoard(activeBeat.Value.BoardAfter ?? renderedView.Board);
        }

        private void DisplayBoard(IReadOnlyList<CoopNativeView.Tile> board)
        {
            if (board == null || center == null) return;
            for (var index = 0; index < board.Count; index++)
            {
                var cell = center.Q<Button>(CoopNativePresentation.CellPrefix + index);
                var icon = cell?.Q("coop-functional-icon");
                if (icon == null) continue;
                var tile = board[index];
                icon.style.backgroundImage = new StyleBackground(FunctionalGemArt.Get(tile?.Kind));
                var badge = cell.Q<Label>("coop-tile-multiplier");
                if (tile?.Multiplier > 1 && badge == null)
                {
                    badge = new Label("×" + tile.Multiplier) { name = "coop-tile-multiplier", pickingMode = PickingMode.Ignore };
                    badge.AddToClassList("coop-tile-multiplier");
                    badge.AddToClassList("functional-gem-multiplier");
                    cell.Add(badge);
                }
                if (badge == null) continue;
                badge.style.display = tile?.Multiplier > 1 ? DisplayStyle.Flex : DisplayStyle.None;
                if (tile?.Multiplier > 1) badge.text = "×" + tile.Multiplier;
            }
        }

        private void PresentJewelFeedback(PrivateDuelBeat beat, bool vfxEnabled)
        {
            if (clip != null)
            {
                source.Posing = true;
                target.Posing = hit != null;
                if (clip.Pose == PrivateDuelPose.Normal) playSound?.Invoke(PrivateDuelSound.Attack);
                if (clip.Pose == PrivateDuelPose.Skill) playSound?.Invoke(PrivateDuelSound.Skill);
            }
            if (beat.JewelFeedback == null || beat.JewelFeedback.Count == 0) return;
            if (beat.JewelFeedback.Any(effect => effect.Kind == "chill-armed" || effect.Kind == "nature-cleanse"))
                playSound?.Invoke(PrivateDuelSound.Status);
            if (!vfxEnabled) return;
            jewelFeedback.Attach(host);
            jewelFeedback.Play(beat.JewelFeedback, renderedView.Version, _ => { }, effect =>
                effect.Kind == "sword-damage" || effect.Kind == "chill-armed" ? target.Panel : source.Panel);
        }

        private void EndBeat()
        {
            if (source != null)
            {
                source.Posing = false;
                source.ShowEffect(null);
            }
            if (target != null)
            {
                target.Posing = false;
                target.ShowEffect(null);
            }
            activeBeat = null;
            source = target = null;
            clip = hit = null;
            contact = false;
        }

        private sealed class Actor
        {
            public readonly VisualElement Panel;
            public PrivateDuelActorArt Art;
            public bool Posing;
            private readonly bool facingRight;
            private readonly Label name = new();
            private readonly Label health = new() { name = "private-duel-health" };
            private readonly Label status = new() { name = "private-duel-status" };
            private readonly ProgressBar healthBar = new() { lowValue = 0, focusable = false, pickingMode = PickingMode.Ignore };
            private readonly VisualElement shadow = new() { pickingMode = PickingMode.Ignore };
            private readonly VisualElement sprite = new() { pickingMode = PickingMode.Ignore };
            private readonly VisualElement effect = new() { pickingMode = PickingMode.Ignore };
            private Sprite shown, shownEffect, held;
            private PrivateDuelActorArt.Clip idle;
            private float idleAge;

            public Actor(PrivateDuelSide side)
            {
                facingRight = side == PrivateDuelSide.Left;
                var panelName = facingRight ? CoopNativePresentation.SeatPrefix + "0" : "coop-opponents";
                Panel = BattleScreenLayout.Side(panelName, facingRight ? "battle-player-side" : "battle-enemy-side");
                Panel.AddToClassList("private-duel-side");
                name.AddToClassList("private-duel-name");
                health.AddToClassList("private-duel-stats");
                status.AddToClassList("private-duel-stats");
                healthBar.AddToClassList("private-duel-health-bar");
                shadow.AddToClassList("private-duel-contact-shadow");
                var pose = new VisualElement { pickingMode = PickingMode.Ignore };
                pose.AddToClassList("private-duel-pose");
                sprite.AddToClassList("private-duel-actor-art");
                effect.AddToClassList("private-duel-effect");
                pose.Add(shadow);
                pose.Add(sprite);
                pose.Add(effect);
                Panel.Add(name);
                Panel.Add(health);
                Panel.Add(healthBar);
                Panel.Add(status);
                Panel.Add(pose);
                AttachArt();
            }

            public void AttachArt()
            {
                if (Art == null)
                    name.text = facingRight ? "Left Pet art pending" : "Right Pet art pending";
                else name.text = Art.DisplayName;
                shadow.style.display = Art == null ? DisplayStyle.None : DisplayStyle.Flex;
                var sign = Art == null || Art.SourceFacesRight == facingRight ? 1f : -1f;
                sprite.style.scale = new Scale(new Vector3(sign, 1, 1));
                idle = Art?.Find(PrivateDuelPose.Idle);
                Restore();
            }

            public void ShowStats(string hp, string details)
            {
                health.text = hp ?? "";
                status.text = details ?? "";
                health.style.display = string.IsNullOrEmpty(hp) ? DisplayStyle.None : DisplayStyle.Flex;
                healthBar.style.display = health.style.display;
                status.style.display = string.IsNullOrEmpty(details) ? DisplayStyle.None : DisplayStyle.Flex;
            }

            public void ShowParticipantStats(CoopNativeView.Participant participant, CoopNativeView.DuelEffect duelEffect)
            {
                var details = new List<string> { "MP " + participant.Mana, "Rage " + participant.Rage };
                if (participant.Shield > 0) details.Add("Shield " + participant.Shield);
                foreach (var effect in participant.Statuses) details.Add(effect.Kind + " " + effect.Turns);
                if (duelEffect.ArmorBreakPm > 1000) details.Add("Armor break");
                if (duelEffect.CurseTurns > 0) details.Add("Curse " + duelEffect.CurseTurns);
                if (duelEffect.DotTurns > 0) details.Add("Periodic damage " + duelEffect.DotDamage + " × " + duelEffect.DotTurns);
                if (duelEffect.ChillReductionPm > 0) details.Add("Chill");
                healthBar.highValue = participant.MaxHealth;
                healthBar.value = participant.Health;
                ShowStats(participant.Health + " / " + participant.MaxHealth, string.Join(" · ", details));
            }

            public void Idle(float elapsed, bool reduced)
            {
                if (idle == null || Posing || held != null) return;
                idleAge = (idleAge + elapsed) % idle.Duration;
                Show(idle.Sample(reduced ? 0 : idleAge, true));
            }

            public void Hold(Sprite pose)
            {
                held = pose;
                Show(pose);
            }

            public void Restore()
            {
                held = null;
                Posing = false;
                idleAge = 0;
                Show(idle?.Sample(0, true));
                ShowEffect(null);
            }

            public void Show(Sprite pose)
            {
                if (shown == pose) return;
                shown = pose;
                sprite.style.backgroundImage = new StyleBackground(pose);
            }

            public void ShowEffect(Sprite frame)
            {
                if (shownEffect == frame) return;
                shownEffect = frame;
                effect.style.backgroundImage = new StyleBackground(frame);
            }
        }
    }
}
