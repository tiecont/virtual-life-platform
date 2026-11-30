using System;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    // A reusable, non-blocking combat cut-in. Ultimate activations and Boss form
    // changes share this presentation; gameplay values are always the committed
    // projection rendered by the owning HUD. The overlay never accepts input.
    public enum CombatCutInKind { Ultimate, Transformation }

    public readonly struct CombatCutInModel
    {
        public readonly CombatCutInKind Kind;
        public readonly string Eyebrow;
        public readonly string Title;
        public readonly string Subtitle;
        public readonly string Detail;
        public readonly string Element;
        public readonly string Rank;
        public readonly Color Accent;
        public readonly Texture2D Texture;
        public readonly Sprite Art;

        public CombatCutInModel(CombatCutInKind kind, string eyebrow, string title, string subtitle,
            string detail, string element, string rank = null, Texture2D texture = null, Sprite art = null)
        {
            Kind = kind;
            Eyebrow = eyebrow ?? "";
            Title = title ?? "";
            Subtitle = subtitle ?? "";
            Detail = detail ?? "";
            Element = element;
            Rank = rank ?? "";
            Accent = CombatCutInCatalog.Accent(element);
            Texture = texture;
            Art = art;
        }

        public bool HasArt => Texture != null || Art != null;
    }

    public static class CombatCutInCatalog
    {
        public const string OverlayName = "combat-cut-in";
        public const string CardName = "combat-cut-in-card";
        public const string ArtName = "combat-cut-in-art";
        public const string RankName = "combat-cut-in-rank";
        public const string EyebrowName = "combat-cut-in-eyebrow";
        public static readonly Color SignatureGold = new(1f, .82f, .42f);

        // Element accents follow the published element identities. Unknown
        // elements fall back to the neutral Aetheria highlight.
        public static Color Accent(string element)
        {
            switch (element)
            {
                case "fire": return new Color(1f, .48f, .23f);
                case "water": return new Color(.31f, .76f, 1f);
                case "electric": return new Color(1f, .83f, .3f);
                case "ghost": return new Color(.73f, .55f, 1f);
                case "ground": return new Color(.72f, .83f, .42f);
                case "light": return new Color(1f, .91f, .66f);
                default: return new Color(1f, .84f, .55f);
            }
        }

        public static string Eyebrow(CombatCutInKind kind) => kind == CombatCutInKind.Ultimate
            ? CampaignLocale.Text("battle.ultimate_skill", "Ultimate Skill")
            : CampaignLocale.Text("battle.form_change", "Form Change");

        // An S-rank Pet carries its own signature card identity: the localized
        // Signature Ultimate label and the rank badge on the admitted artwork.
        public static CombatCutInModel Ultimate(string petName, string ability, string element, string detail,
            Texture2D portrait = null, Sprite art = null, string rank = null) =>
            new(CombatCutInKind.Ultimate, IsSignature(rank)
                    ? CampaignLocale.Text("battle.signature_ultimate", "Signature Ultimate")
                    : Eyebrow(CombatCutInKind.Ultimate),
                ability, petName, detail, element, rank, portrait, art);

        public static bool IsSignature(string rank) =>
            string.Equals(rank, "S", StringComparison.OrdinalIgnoreCase);

        public static Texture2D SignatureArt(string petId, string skillId, string rank) =>
            IsSignature(rank) && !string.IsNullOrEmpty(petId) && !string.IsNullOrEmpty(skillId)
                ? Resources.Load<Texture2D>($"Arena8Art/SignatureCards/{petId}/{skillId}") : null;

        public static CombatCutInModel Transformation(string bossName, string form, string element, string detail,
            Texture2D portrait = null, Sprite art = null) =>
            new(CombatCutInKind.Transformation, Eyebrow(CombatCutInKind.Transformation), form, bossName, detail,
                element, null, portrait, art);

        // The card uses the Pet portrait when one is admitted; otherwise the
        // published element sigil keeps the identity readable without new art.
        public static Texture2D Sigil(string element) => string.IsNullOrEmpty(element)
            ? null : Resources.Load<Texture2D>("WaveD4/Icons/element_" + element);
    }

    // Builds the card once and drives a short, cancellable timeline. The owner
    // keeps no combat authority here: the receipt already committed the result.
    public sealed class CombatCutIn : IDisposable
    {
        private const float In = .18f, Hold = .72f, Out = .30f;

        private readonly VisualElement root;
        private readonly VisualElement card;
        private readonly IVisualElementScheduledItem clock;
        private readonly bool reduced;
        private readonly float startedAt;
        private readonly Action completed;
        private bool disposed;

        public VisualElement Element => root;
        public bool IsPlaying => !disposed;

        private CombatCutIn(VisualElement host, CombatCutInModel model, bool reducedMotion, Action completed)
        {
            reduced = reducedMotion;
            this.completed = completed;
            root = Build(model);
            card = root.Q(CombatCutInCatalog.CardName);
            host.Add(root);
            startedAt = Time.unscaledTime;
            Apply(reduced ? 1f : 0f, reduced ? 1f : .9f, reduced ? Vector2.zero : new Vector2(0, 26));
            clock = root.schedule.Execute(Step).Every(16);
        }

        public static CombatCutIn Show(VisualElement host, CombatCutInModel model, bool reducedMotion, Action completed = null)
        {
            if (host == null) throw new ArgumentNullException(nameof(host));
            return new CombatCutIn(host, model, reducedMotion, completed);
        }

        // Pure structure so EditMode tests and both HUDs share one layout.
        public static VisualElement Build(CombatCutInModel model)
        {
            var overlay = new VisualElement { name = CombatCutInCatalog.OverlayName, pickingMode = PickingMode.Ignore };
            overlay.style.position = Position.Absolute;
            overlay.style.left = 0;
            overlay.style.top = 0;
            overlay.style.right = 0;
            overlay.style.bottom = 0;
            overlay.style.alignItems = Align.Center;
            overlay.style.justifyContent = Justify.Center;
            overlay.style.backgroundColor = new Color(.02f, .03f, .06f, .70f);

            var card = new VisualElement { name = CombatCutInCatalog.CardName, pickingMode = PickingMode.Ignore };
            card.style.width = new Length(58, LengthUnit.Percent);
            card.style.maxWidth = 660;
            card.style.minWidth = 380;
            card.style.flexDirection = FlexDirection.Column;
            card.style.backgroundColor = new Color(.045f, .055f, .11f, 1f);
            card.style.borderTopWidth = card.style.borderBottomWidth = card.style.borderLeftWidth = card.style.borderRightWidth = 2;
            card.style.borderTopColor = card.style.borderBottomColor = card.style.borderLeftColor = card.style.borderRightColor = model.Accent;
            card.style.borderTopLeftRadius = card.style.borderTopRightRadius = 16;
            card.style.borderBottomLeftRadius = card.style.borderBottomRightRadius = 16;
            overlay.Add(card);

            var signature = CombatCutInCatalog.IsSignature(model.Rank);
            var accentBar = new VisualElement { pickingMode = PickingMode.Ignore };
            accentBar.style.height = 4;
            accentBar.style.backgroundColor = signature ? CombatCutInCatalog.SignatureGold : model.Accent;
            accentBar.style.borderTopLeftRadius = accentBar.style.borderTopRightRadius = 16;
            card.Add(accentBar);

            var body = new VisualElement { pickingMode = PickingMode.Ignore };
            body.style.flexDirection = FlexDirection.Row;
            body.style.paddingTop = 18;
            body.style.paddingBottom = 18;
            body.style.paddingLeft = 20;
            body.style.paddingRight = 20;
            card.Add(body);

            var texture = model.Texture ?? (model.Art == null ? CombatCutInCatalog.Sigil(model.Element) : null);
            VisualElement frame = null;
            if (texture != null || model.Art != null)
            {
                frame = new VisualElement { name = CombatCutInCatalog.ArtName, pickingMode = PickingMode.Ignore };
                frame.style.width = new Length(28, LengthUnit.Percent);
                frame.style.minWidth = 120;
                frame.style.height = 150;
                frame.style.marginRight = 20;
                frame.style.backgroundColor = new Color(.02f, .025f, .05f, .85f);
                frame.style.borderTopWidth = frame.style.borderBottomWidth = frame.style.borderLeftWidth = frame.style.borderRightWidth = 1;
                frame.style.borderTopColor = frame.style.borderBottomColor = frame.style.borderLeftColor = frame.style.borderRightColor =
                    new Color(model.Accent.r, model.Accent.g, model.Accent.b, .55f);
                frame.style.borderTopLeftRadius = frame.style.borderTopRightRadius = 10;
                frame.style.borderBottomLeftRadius = frame.style.borderBottomRightRadius = 10;
                frame.style.overflow = Overflow.Hidden;
                body.Add(frame);
                Image image;
                if (texture != null)
                    image = new Image { image = texture, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
                else
                    image = new Image { sprite = model.Art, scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
                image.style.flexGrow = 1;
                frame.Add(image);
            }

            VisualElement badge = null;
            if (!string.IsNullOrEmpty(model.Rank))
            {
                badge = new VisualElement { name = CombatCutInCatalog.RankName, pickingMode = PickingMode.Ignore };
                badge.style.paddingLeft = 7;
                badge.style.paddingRight = 7;
                badge.style.paddingTop = 1;
                badge.style.paddingBottom = 1;
                badge.style.borderTopLeftRadius = badge.style.borderTopRightRadius = 4;
                badge.style.borderBottomLeftRadius = badge.style.borderBottomRightRadius = 4;
                badge.style.backgroundColor = signature
                    ? new Color(CombatCutInCatalog.SignatureGold.r, CombatCutInCatalog.SignatureGold.g, CombatCutInCatalog.SignatureGold.b, .92f)
                    : new Color(model.Accent.r, model.Accent.g, model.Accent.b, .85f);
                var rank = new Label(model.Rank.ToUpperInvariant()) { enableRichText = false, pickingMode = PickingMode.Ignore };
                rank.style.fontSize = 12;
                rank.style.unityFontStyleAndWeight = FontStyle.Bold;
                rank.style.color = signature ? new Color(.12f, .09f, .03f) : Color.white;
                badge.Add(rank);
                if (frame != null)
                {
                    badge.style.position = Position.Absolute;
                    badge.style.left = 6;
                    badge.style.top = 6;
                    frame.Add(badge);
                }
            }

            var text = new VisualElement { pickingMode = PickingMode.Ignore };
            text.style.flexGrow = 1;
            text.style.justifyContent = Justify.Center;
            body.Add(text);

            var header = new VisualElement { pickingMode = PickingMode.Ignore };
            header.style.flexDirection = FlexDirection.Row;
            header.style.alignItems = Align.Center;
            text.Add(header);
            var eyebrow = Chip(model.Eyebrow, model.Accent);
            header.Add(eyebrow);
            if (badge != null && frame == null)
            {
                badge.style.marginLeft = 10;
                header.Add(badge);
            }

            var subtitle = new Label(model.Subtitle) { enableRichText = false, pickingMode = PickingMode.Ignore };
            subtitle.style.fontSize = 15;
            subtitle.style.color = new Color(.75f, .78f, .88f);
            subtitle.style.marginTop = 10;
            text.Add(subtitle);

            var title = new Label(model.Title) { name = "combat-cut-in-title", enableRichText = false, pickingMode = PickingMode.Ignore };
            title.style.fontSize = 30;
            title.style.unityFontStyleAndWeight = FontStyle.Bold;
            title.style.color = Color.white;
            title.style.marginTop = 2;
            title.style.whiteSpace = WhiteSpace.Normal;
            text.Add(title);

            if (!string.IsNullOrEmpty(model.Detail))
            {
                var detail = new Label(model.Detail) { enableRichText = false, pickingMode = PickingMode.Ignore };
                detail.style.fontSize = 14;
                detail.style.color = new Color(model.Accent.r, model.Accent.g, model.Accent.b, .92f);
                detail.style.marginTop = 8;
                text.Add(detail);
            }

            CampaignLocale.ApplyFont(overlay);
            return overlay;
        }

        private static VisualElement Chip(string text, Color accent)
        {
            var chip = new VisualElement { pickingMode = PickingMode.Ignore };
            chip.style.flexDirection = FlexDirection.Row;
            chip.style.alignSelf = Align.FlexStart;
            chip.style.paddingTop = 3;
            chip.style.paddingBottom = 3;
            chip.style.paddingLeft = 10;
            chip.style.paddingRight = 10;
            chip.style.backgroundColor = new Color(accent.r, accent.g, accent.b, .18f);
            chip.style.borderTopLeftRadius = chip.style.borderTopRightRadius = 4;
            chip.style.borderBottomLeftRadius = chip.style.borderBottomRightRadius = 4;
            var label = new Label(text.ToUpperInvariant())
            {
                name = CombatCutInCatalog.EyebrowName,
                enableRichText = false,
                pickingMode = PickingMode.Ignore,
            };
            label.style.fontSize = 11;
            label.style.unityFontStyleAndWeight = FontStyle.Bold;
            label.style.color = accent;
            chip.Add(label);
            return chip;
        }

        private void Apply(float opacity, float scale, Vector2 offset)
        {
            root.style.opacity = opacity;
            card.style.scale = new Scale(new Vector3(scale, scale, 1));
            card.style.translate = new Translate(offset.x, offset.y);
        }

        private void Step()
        {
            if (disposed) return;
            var elapsed = Time.unscaledTime - startedAt;
            if (elapsed < In)
            {
                var t = Mathf.Clamp01(elapsed / In);
                var eased = 1f - Mathf.Pow(1f - t, 3f);
                Apply(reduced ? t : eased, reduced ? 1f : Mathf.Lerp(.9f, 1f, eased),
                    reduced ? Vector2.zero : new Vector2(0, Mathf.Lerp(26f, 0f, eased)));
                return;
            }
            if (elapsed < In + Hold)
            {
                Apply(1f, 1f, Vector2.zero);
                return;
            }
            var fade = Mathf.Clamp01((elapsed - In - Hold) / Out);
            Apply(1f - fade, reduced ? 1f : Mathf.Lerp(1f, 1.04f, fade), Vector2.zero);
            if (fade >= 1f)
            {
                Dispose();
                completed?.Invoke();
            }
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            clock?.Pause();
            root.RemoveFromHierarchy();
        }
    }
}
