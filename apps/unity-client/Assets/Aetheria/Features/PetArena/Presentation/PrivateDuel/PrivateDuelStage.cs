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
        private const float FadeSeconds = .12f;
        private readonly VisualElement host = new() { name = "private-duel-stage" };
        private readonly VisualElement stageRoot;
        private CombatCutIn cutIn;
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
            stageRoot = mount;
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
        }

        public void BindTamers(string playerName, Sprite playerAvatar, Sprite rivalAvatar)
        {
            var visibleName = string.IsNullOrWhiteSpace(playerName) ? "You" : playerName.Trim();
            left.BindTamer(visibleName, playerAvatar);
            right.BindTamer("CPU rival", rivalAvatar);
        }

        public void BindActors(PrivateDuelActorArt leftActor, PrivateDuelActorArt rightActor)
        {
            leftActor?.RequireUsableBinding();
            rightActor?.RequireUsableBinding();
            ResetPresentation();
            left.BindBase(leftActor);
            right.BindBase(rightActor);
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
            left.SetForm(view.Own.Form);
            right.SetForm(opponent.Form);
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
            shownSeconds = view.TurnRemainingMs.HasValue ? Math.Ceiling(view.TurnRemainingMs.Value / 1000d) : null;
            PresentTurn();
            foreach (var ability in view.Abilities)
            {
                var button = content.Q<Button>(CoopNativePresentation.ActionPrefix + ability.Kind);
                var art = left.Art?.Find(PrivateDuelPose.Skill, ability.Id)?.SampleImpact(0);
                if (button == null) continue;
                if (art == null)
                {
                    button.tooltip = "Development fallback · Skill animation pending";
                    continue;
                }
                var icon = new Image { sprite = art, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
                icon.AddToClassList("private-duel-skill-icon");
                button.AddToClassList("private-duel-skill");
                button.Insert(0, icon);
            }
            ShowStats(view);
        }

        private void PresentTurn()
        {
            if (turnLabel == null || renderedView == null) return;
            string text;
            PrivateDuelSide? acting = null;
            if (activeBeat is { } beat && beat.Pose is not (PrivateDuelPose.Victory or PrivateDuelPose.Defeat))
            {
                acting = beat.Source;
                var who = beat.Source == PrivateDuelSide.Left ? "Your move" : "CPU rival's move";
                var action = boardMotion.IsPlaying ? "Matching jewels" : beat.Pose switch
                {
                    PrivateDuelPose.Normal => source.DisplayName + " attacks",
                    PrivateDuelPose.Skill => source.DisplayName + " uses " + source.SkillTitle(beat.SkillId) +
                        (clip == null ? " · Animation pending" : ""),
                    _ => "Resolving"
                };
                text = who + " · " + action;
            }
            else if (renderedView.Terminal)
            {
                text = activeBeat.HasValue || !IsPlaying
                    ? renderedView.Phase == "won" ? "Victory" : "Defeat"
                    : "Resolving turn";
            }
            else if (renderedView.Phase == "ready") text = "Get ready";
            else if (IsPlaying) text = "Resolving turn";
            else if (shownSeconds == 0) text = "Waiting for the next turn";
            else
            {
                acting = renderedView.ActiveSeat == renderedView.You ? PrivateDuelSide.Left : PrivateDuelSide.Right;
                var who = acting == PrivateDuelSide.Left ? "Your turn" : "CPU rival's turn";
                text = "Round " + renderedView.Round + " · " + who + (shownSeconds.HasValue ? " · " + shownSeconds.Value + " s" : "");
            }

            if (turnLabel.text != text) turnLabel.text = text;
            turnLabel.EnableInClassList("private-duel-turn-own", acting == PrivateDuelSide.Left);
            turnLabel.EnableInClassList("private-duel-turn-rival", acting == PrivateDuelSide.Right);
            left.SetTurnActive(acting == PrivateDuelSide.Left);
            right.SetTurnActive(acting == PrivateDuelSide.Right);
        }

        public void PlayReceipt(CoopNativeView before, CoopNativeView after, IReadOnlyList<PrivateDuelBeat> verifiedBeats)
        {
            if (before == null || after == null || renderedView == null || before.Epoch != after.Epoch ||
                after.Epoch != renderedView.Epoch || after.Version != renderedView.Version ||
                after.Version <= before.Version || after.Version - before.Version != 1 ||
                playedReceipt == (after.Epoch, after.Version) || verifiedBeats == null || verifiedBeats.Count == 0)
                return;
            playedReceipt = (after.Epoch, after.Version);
            ShowStats(before);
            foreach (var beat in verifiedBeats) beats.Enqueue(beat);
            center.SetEnabled(false);
            if (!after.Terminal) host.Add(returnBoard);
            PresentTurn();
        }

        public void Tick(float unscaledDelta, double? remainingMilliseconds, bool reducedMotion, bool vfxEnabled)
        {
            this.reducedMotion = reducedMotion;
            var seconds = remainingMilliseconds.HasValue ? Math.Ceiling(remainingMilliseconds.Value / 1000) : (double?)null;
            if (shownSeconds != seconds)
            {
                shownSeconds = seconds;
                PresentTurn();
            }
            left.Idle(unscaledDelta, reducedMotion);
            right.Idle(unscaledDelta, reducedMotion);
            // The authoritative deadline can expire while this client is resuming a turn.
            if (remainingMilliseconds <= 0 && renderedView?.Terminal != true)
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
                PresentTurn();
            }
            if (!showJewelFeedback)
            {
                showJewelFeedback = true;
                PresentJewelFeedback(activeBeat.Value, vfxEnabled);
            }
            if (clip == null)
            {
                ShowActionStats(activeBeat.Value);
                if (activeBeat.Value.Pose == PrivateDuelPose.Skill) playSound?.Invoke(PrivateDuelSound.Skill);
                if (activeBeat.Value.Pose == PrivateDuelPose.Victory) playSound?.Invoke(PrivateDuelSound.Victory);
                if (activeBeat.Value.Pose == PrivateDuelPose.Defeat) playSound?.Invoke(PrivateDuelSound.Defeat);
                EndBeat();
                if (beats.Count == 0) RestoreBoard();
                return;
            }
            combatAge += unscaledDelta;
            beatAge += unscaledDelta;
            SetBoard(reducedMotion ? 1f : 1f - Mathf.Clamp01(combatAge / FadeSeconds));
            // Give the wind-up and follow-through screen time on the same receipt clock.
            var isAttack = clip.Pose is PrivateDuelPose.Normal or PrivateDuelPose.Skill;
            var pace = isAttack ? 1.55f : 1f;
            var contactAt = clip.Contact * pace;
            var sourceTime = reducedMotion ? clip.Contact : beatAge / pace;
            source.Show(clip.Sample(sourceTime, false));
            var reaction = activeBeat.Value.TargetReacts;
            if (!contact && (reducedMotion || beatAge >= contactAt))
            {
                contact = true;
                // The card narrates the charge; the committed impact stays visible.
                cutIn?.Dispose();
                cutIn = null;
                ShowActionStats(activeBeat.Value);
                var action = activeBeat.Value.Action;
                if (action != null && reaction)
                    target.ShowImpact(action.Damage, action.ShieldDamage);
                if (reaction) playSound?.Invoke(PrivateDuelSound.Impact);
                if (activeBeat.Value.StatusCue) playSound?.Invoke(PrivateDuelSound.Status);
                else if (clip.Pose == PrivateDuelPose.Victory) playSound?.Invoke(PrivateDuelSound.Victory);
                else if (clip.Pose == PrivateDuelPose.Defeat) playSound?.Invoke(PrivateDuelSound.Defeat);
            }
            var impactAge = beatAge - contactAt;
            if (contact && hit != null) target.Show(hit.Sample(reducedMotion ? hit.Contact : impactAge, false));
            var duration = reducedMotion ? .28f : Mathf.Max(clip.Duration * pace, hit == null ? 0 : contactAt + hit.Duration);
            if (isAttack) PresentStrike(vfxEnabled, reducedMotion, contactAt, duration);
            if (beatAge < duration) return;
            if (clip.Pose is PrivateDuelPose.Victory or PrivateDuelPose.Defeat)
            {
                source.Hold(clip.Sample(clip.Duration, false));
                if (hit != null) target.Hold(hit.Sample(hit.Duration, false));
            }
            EndBeat();
            if (beats.Count == 0)
            {
                restoreBoard = true;
                beatAge = 0;
            }
        }

        private void PresentStrike(bool vfxEnabled, bool reduced, float contactAt, float duration)
        {
            var normal = clip.Pose == PrivateDuelPose.Normal;
            var recipient = clip.ImpactOnOpponent ? target : source;
            var elapsed = beatAge - contactAt;
            var recovery = Mathf.InverseLerp(contactAt, duration, beatAge);
            var travel = Mathf.InverseLerp(contactAt * .32f, contactAt, beatAge);
            var direction = source.Direction;
            if (!reduced)
            {
                if (normal)
                {
                    var reach = source.OffsetTo(target) - Vector2.right * direction * source.ArtWidth * .58f;
                    var step = contact ? 1f - Mathf.SmoothStep(0, 1, recovery) : Mathf.SmoothStep(0, 1, travel);
                    var lift = Mathf.Sin(step * Mathf.PI) * source.ArtWidth * .17f;
                    source.Displace(reach * step + new Vector2(0f, -lift));
                }
                if (contact && activeBeat.Value.TargetReacts)
                    target.Displace(Vector2.right * direction * target.ArtWidth * .13f * Mathf.Sin(recovery * Mathf.PI));
            }
            else
            {
                source.Displace(Vector2.zero);
                target.Displace(Vector2.zero);
            }
            if (!vfxEnabled)
            {
                recipient.ShowEffect(null);
                return;
            }

            // Opposing spells cross the gap before impact. Buffs and heals stay at the caster.
            if (!contact && (reduced || normal || !clip.ImpactOnOpponent || travel <= 0f)) return;
            var offset = Vector2.zero;
            if (!contact)
                offset = recipient.OffsetTo(source) * (1f - travel) * .92f;
            else if (normal)
                offset.x = -direction * target.ArtWidth * .3f;
            var size = normal ? .82f : 1f;
            if (!normal && !reduced)
                size = contact ? Mathf.Lerp(1.18f, 1.38f, recovery) : Mathf.Lerp(.78f, 1.14f, travel);
            var alpha = reduced || !contact ? 1f : 1f - Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(.52f, 1f, recovery));
            recipient.ShowEffect(clip.SampleImpact(Mathf.Max(0, elapsed)), offset, size, direction, alpha);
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

        private void ShowStats(CoopNativeView view)
        {
            if (view?.DuelEffects.Count != 2) return;
            var opponent = view.Participants[1 - view.You];
            left.ShowParticipantStats(view.Own, view.DuelEffects[view.You]);
            right.ShowParticipantStats(opponent, view.DuelEffects[opponent.Seat]);
        }

        private void ShowActionStats(PrivateDuelBeat beat)
        {
            var hud = beat.Action?.HudAfter;
            if (hud == null) return;
            int own = renderedView.You;
            left.ShowParticipantStats(renderedView.Own, hud[own].Effects, hud[own]);
            right.ShowParticipantStats(renderedView.Participants[1 - own], hud[1 - own].Effects, hud[1 - own]);
        }

        private void RestoreBoard()
        {
            restoreBoard = false;
            combatAge = beatAge = 0;
            if (center != null)
            {
                DisplayBoard(renderedView?.Board);
                ShowStats(renderedView);
                PresentTurn();
                SetBoard(1);
                center.SetEnabled(true);
            }
            returnBoard.RemoveFromHierarchy();
        }

        public void Dispose()
        {
            ResetPresentation();
            cutIn?.Dispose();
            cutIn = null;
            host.RemoveFromHierarchy();
        }

        private void Mount(VisualElement content)
        {
            host.Clear();
            host.Add(content);
            turnLabel = content.Q<Label>(CoopNativePresentation.TurnName);
            turnLabel?.AddToClassList("private-duel-turn");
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
            var layoutViewport = renderedView == null ? viewport : viewport - new Vector2(0, 20);
            BattleScreenLayout.Size(host, layoutViewport, fillViewport: false);
            var boardHeight = center[0].style.height.value.value;
            const float turnAndActionSpace = 104f;
            const float bottomInset = 16f;
            var boardArea = viewport.y - (renderedView == null ? bottomInset : turnAndActionSpace);
            var top = Mathf.Max(14f, (boardArea - boardHeight) * .5f);
            center.parent.style.paddingTop = top;
            left.Panel.style.top = top;
            right.Panel.style.top = top;
            var poseHeight = Mathf.Clamp(boardHeight * .52f, 200, 290);
            left.SetStageHeight(poseHeight);
            right.SetStageHeight(poseHeight);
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
            if (beat.Pose is PrivateDuelPose.Victory or PrivateDuelPose.Defeat)
                ShowStats(renderedView);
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
            if (clip != null && clip.Pose is (PrivateDuelPose.Normal or PrivateDuelPose.Skill))
            {
                if (clip.Pose == PrivateDuelPose.Normal) source.Panel.BringToFront();
                else if (clip.ImpactOnOpponent) target.Panel.BringToFront();
            }
            showJewelFeedback = false;
            beatAge = 0;
            PresentUltimateCard(beat);
            if (beat.BoardMotion == null)
            {
                DisplayBoard(beat.BoardAfter);
                PresentTurn();
                return;
            }
            SetBoard(1);
            DisplayBoard(beat.BoardBefore);
            var clears = 0;
            if (!reducedMotion && boardMotion.Play(host, beat.BoardBefore, beat.BoardMotion,
                () => playSound?.Invoke(clears++ == 0 ? PrivateDuelSound.Match : PrivateDuelSound.Cascade)))
                playSound?.Invoke(PrivateDuelSound.Swap);
            else
            {
                DisplayBoard(beat.BoardAfter ?? renderedView.Board);
                if (reducedMotion) playSound?.Invoke(PrivateDuelSound.Match);
            }
            PresentTurn();
        }

        // The receipt already committed the Ultimate. The card is presentation
        // only and never gates the board, the beat clock or the resolution.
        private void PresentUltimateCard(PrivateDuelBeat beat)
        {
            if (beat.Action?.Action != "ultimate" || stageRoot == null) return;
            var pet = renderedView.Participants[beat.Action.Seat];
            var element = CoopNativePresentation.PetElement(pet.PetId);
            var actor = beat.Source == PrivateDuelSide.Left ? left : right;
            var ability = CoopNativePresentation.ActionName("ultimate");
            if (pet.Seat == renderedView.You && renderedView.Abilities != null)
            {
                foreach (var entry in renderedView.Abilities)
                    if (entry.Kind == "ultimate") ability = CoopNativePresentation.AbilityTitle(renderedView, "ultimate", entry);
            }
            else if (!string.IsNullOrEmpty(beat.SkillId))
            {
                var prefix = pet.PetId + "-";
                var name = beat.SkillId.StartsWith(prefix, StringComparison.Ordinal) ? beat.SkillId.Substring(prefix.Length) : beat.SkillId;
                if (name.Length > 0) ability = char.ToUpperInvariant(name[0]) + name.Substring(1).Replace('-', ' ');
            }
            cutIn?.Dispose();
            var detail = element == null ? $"Lv {pet.Level}" : $"Lv {pet.Level} · {CoopNativePresentation.ElementName(element)}";
            var combatant = !string.IsNullOrWhiteSpace(actor.DisplayName) ? actor.DisplayName
                : !string.IsNullOrWhiteSpace(pet.Name) ? pet.Name : pet.PetId;
            cutIn = CombatCutIn.Show(stageRoot, CombatCutInCatalog.Ultimate(
                combatant, ability, element,
                detail, null, actor.IdleSprite, pet.Rank), reducedMotion);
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
                if (clip.Pose is PrivateDuelPose.Normal or PrivateDuelPose.Skill) host.AddToClassList("private-duel-attacking");
                source.Posing = true;
                target.Posing = hit != null;
                if (clip.Pose == PrivateDuelPose.Normal) playSound?.Invoke(PrivateDuelSound.Attack);
                if (clip.Pose == PrivateDuelPose.Skill)
                {
                    var cue = source.Art.PetId switch {
                        "water-foamcurl" => PrivateDuelSound.WaterSkill,
                        "ghost-bellshade" => PrivateDuelSound.GhostSkill,
                        _ => PrivateDuelSound.Skill
                    };
                    playSound?.Invoke(cue);
                }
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
                source.Displace(Vector2.zero);
                source.Posing = false;
                source.ShowEffect(null);
            }
            if (target != null)
            {
                target.ShowImpact(0, 0);
                target.Displace(Vector2.zero);
                target.Posing = false;
                target.ShowEffect(null);
            }
            host.RemoveFromClassList("private-duel-attacking");
            activeBeat = null;
            source = target = null;
            clip = hit = null;
            contact = false;
        }

        private sealed class Actor
        {
            public readonly VisualElement Panel;
            public PrivateDuelActorArt Art;
            private PrivateDuelActorArt baseArt;
            private int form;
            public Sprite IdleSprite => Art?.Find(PrivateDuelPose.Idle)?.Sample(0, false);
            public bool Posing;
            private readonly bool facingRight;
            private readonly Label name = new();
            private readonly Label tamer = new() { enableRichText = false };
            private readonly Image tamerAvatar = new() { scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
            private readonly VisualElement identity = new(), vitals = new(), resources = new();
            private readonly Label mana = new(), rage = new();
            private readonly VisualElement pose = new() { pickingMode = PickingMode.Ignore };
            private readonly Label health = new() { name = "private-duel-health" };
            private readonly Label impactLabel = new() { pickingMode = PickingMode.Ignore };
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
                identity.AddToClassList("private-duel-identity");
                tamer.AddToClassList("private-duel-tamer");
                tamerAvatar.AddToClassList("private-duel-avatar");
                vitals.AddToClassList("private-duel-vitals");
                resources.AddToClassList("private-duel-resources");
                health.AddToClassList("private-duel-health-value");
                status.AddToClassList("private-duel-stats");
                healthBar.AddToClassList("private-duel-health-bar");
                shadow.AddToClassList("private-duel-contact-shadow");
                pose.AddToClassList("private-duel-pose");
                sprite.AddToClassList("private-duel-actor-art");
                effect.AddToClassList("private-duel-effect");
                pose.Add(shadow);
                pose.Add(sprite);
                pose.Add(effect);
                impactLabel.AddToClassList("private-duel-impact");
                impactLabel.style.display = DisplayStyle.None;
                pose.Add(impactLabel);
                identity.Add(tamerAvatar);
                identity.Add(tamer);
                vitals.Add(identity);
                vitals.Add(name);
                vitals.Add(health);
                vitals.Add(healthBar);
                resources.Add(ResourceChip("mana", mana));
                resources.Add(ResourceChip("rage", rage));
                vitals.Add(resources);
                vitals.Add(status);
                Panel.Add(vitals);
                Panel.Add(pose);
                BindTamer(facingRight ? "You" : "CPU rival", null);
                AttachArt();
            }

            public string DisplayName => Art != null ? Art.DisplayName : facingRight ? "Your Pet" : "Rival Pet";

            public void BindTamer(string visibleName, Sprite avatar)
            {
                tamer.text = visibleName;
                tamer.tooltip = visibleName;
                tamerAvatar.sprite = avatar;
                tamerAvatar.style.display = avatar == null ? DisplayStyle.None : DisplayStyle.Flex;
            }

            public void SetTurnActive(bool active) => vitals.EnableInClassList("private-duel-vitals-active", active);
            public void SetStageHeight(float height) => pose.style.height = height;

            private static VisualElement ResourceChip(string kind, Label value)
            {
                var chip = new VisualElement();
                chip.AddToClassList("private-duel-resource");
                var art = FunctionalGemArt.Get(kind);
                if (art != null)
                {
                    var icon = new Image { sprite = art, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
                    icon.AddToClassList("private-duel-resource-icon");
                    chip.Add(icon);
                }
                chip.Add(value);
                return chip;
            }

            public string SkillTitle(string skillId)
            {
                if (string.IsNullOrEmpty(skillId)) return "a skill";
                var prefix = Art?.PetId + "-";
                var name = skillId.StartsWith(prefix, StringComparison.Ordinal) ? skillId.Substring(prefix.Length) : skillId;
                return name.Replace('-', ' ');
            }

            public void BindBase(PrivateDuelActorArt binding)
            {
                baseArt = Art = binding;
                form = 0;
                AttachArt();
            }

            public void SetForm(int stage)
            {
                if (stage == form || baseArt == null) return;
                form = stage;
                var authored = stage == 0 ? baseArt
                    : Resources.Load<PrivateDuelActorArt>($"Arena8Art/Pets/{baseArt.PetId}/Form{stage}/Actor");
                if (authored != null)
                {
                    authored.RequireUsableBinding();
                    if (authored.PetId != baseArt.PetId) throw new InvalidOperationException("Invalid form art identity.");
                }
                Art = authored ?? baseArt;
                AttachArt();
                if (authored == null) name.text += " · Form artwork pending";
            }

            private void AttachArt()
            {
                if (Art == null)
                    name.text = facingRight ? "Left Pet art pending" : "Right Pet art pending";
                else name.text = Art.DisplayName;
                identity.style.display = Art == null ? DisplayStyle.None : DisplayStyle.Flex;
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
                resources.style.display = health.style.display;
                status.style.display = string.IsNullOrEmpty(details) ? DisplayStyle.None : DisplayStyle.Flex;
            }

            public void ShowParticipantStats(CoopNativeView.Participant participant, CoopNativeView.DuelEffect duelEffect, CoopNativeView.DuelHud hud = null)
            {
                var details = new List<string>();
                mana.text = "MP " + (hud?.Mana ?? participant.Mana);
                rage.text = "Rage " + (hud?.Rage ?? participant.Rage);
                var hp = hud?.Health ?? participant.Health;
                var shield = hud?.Shield ?? participant.Shield;
                if (shield > 0) details.Add(CombatStatusText.Shield(shield));
                foreach (var effect in hud?.Statuses ?? participant.Statuses)
                    details.Add(CombatStatusText.WithTurns(effect.Kind, effect.Turns));
                if (duelEffect.ArmorBreakPm > 1000) details.Add(CombatStatusText.Name("armor-break"));
                if (duelEffect.CurseTurns > 0)
                    details.Add(CombatStatusText.Name("curse") + " · " + CombatStatusText.Turns(duelEffect.CurseTurns));
                if (duelEffect.DotTurns > 0)
                    details.Add(CombatStatusText.Name("damage-over-time") + " · " + duelEffect.DotDamage +
                        " × " + CombatStatusText.Turns(duelEffect.DotTurns));
                if (duelEffect.ChillReductionPm > 0) details.Add(CombatStatusText.Name("chill"));
                if (participant.Form > 0) details.Insert(0, CombatStatusText.Form(participant.Form));
                healthBar.highValue = participant.MaxHealth;
                healthBar.value = hp;
                ShowStats("HP " + hp + " / " + participant.MaxHealth, string.Join(" · ", details));
            }

            public void ShowImpact(uint damage, ulong shieldDamage)
            {
                var shield = shieldDamage > 0 ? "Shield −" + shieldDamage : "";
                impactLabel.text = damage == 0 ? shield : "−" + damage + (shield.Length == 0 ? "" : "  " + shield);
                impactLabel.style.display = impactLabel.text.Length > 0 ? DisplayStyle.Flex : DisplayStyle.None;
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

            public float Direction => facingRight ? 1f : -1f;
            public float ArtWidth => Mathf.Min(sprite.layout.width, sprite.layout.height);
            public Vector2 OffsetTo(Actor other) =>
                sprite.parent.WorldToLocal(other.sprite.parent.worldBound.center) - sprite.parent.contentRect.center;

            public void Displace(Vector2 offset) =>
                sprite.style.translate = new Translate(offset.x, offset.y);

            public void ShowEffect(Sprite frame, Vector2 offset = default, float size = 1f, float direction = 1f, float alpha = 1f)
            {
                if (shownEffect != frame)
                {
                    shownEffect = frame;
                    effect.style.backgroundImage = new StyleBackground(frame);
                }
                if (frame == null) return;
                effect.style.translate = new Translate(offset.x, offset.y);
                effect.style.scale = new Scale(new Vector3(direction * size, size, 1));
                effect.style.opacity = alpha;
            }
        }
    }
}
