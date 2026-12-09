using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Aetheria.PetArena.Infrastructure;
using UnityEngine;
using UnityEngine.UIElements;

namespace Aetheria.PetArena.Presentation
{
    public sealed partial class CoopWorldEntry
    {
        private Task<Wave1PlayerProfile> alphaProfileWrite;

        private void AddAvatarSettings(VisualElement body)
        {
            var row = new VisualElement { name = "alpha-avatar-settings" };
            row.style.flexDirection = FlexDirection.Row;
            row.style.alignItems = Align.Center;
            var face = new Image { name = "alpha-avatar-preview", scaleMode = ScaleMode.ScaleToFit, pickingMode = PickingMode.Ignore };
            face.style.width = 36;
            face.style.height = 36;
            face.style.flexShrink = 0;
            face.style.marginRight = 5;
            var displayName = new TextField("Name") { name = "alpha-avatar-name" };
            displayName.style.flexGrow = 1;
            displayName.style.minWidth = 110;
            displayName.labelElement.style.minWidth = 44;
            var palettes = new List<string>(AlphaPlayerPresentation.AvatarPalettes);
            var palette = new DropdownField(null, palettes, 0, PaletteCaption, PaletteCaption)
                { name = "alpha-avatar-palette", tooltip = "Avatar palette" };
            palette.style.width = 144;
            palette.style.flexShrink = 0;
            var save = new Button { name = "alpha-avatar-save", text = "Save" };
            save.style.flexShrink = 0;
            var status = new Label { name = "alpha-avatar-status" };
            status.style.whiteSpace = WhiteSpace.Normal;

            row.Add(face);
            row.Add(displayName);
            row.Add(palette);
            row.Add(save);
            body.Add(row);
            body.Add(status);

            Wave1PlayerProfile profile = null;
            string pendingName = null, pendingPalette = null, requestId = null;
            var busy = false;

            void Status(string message)
            {
                status.text = message;
                status.style.display = string.IsNullOrEmpty(message) ? DisplayStyle.None : DisplayStyle.Flex;
            }

            void Controls()
            {
                var ready = profile != null && !busy;
                displayName.SetEnabled(ready);
                palette.SetEnabled(ready);
                save.SetEnabled(ready && (displayName.value.Trim() != profile.displayName || palette.value != profile.avatarKey));
            }

            void SetProfile(Wave1PlayerProfile value)
            {
                if (value == null || string.IsNullOrWhiteSpace(value.displayName) || !palettes.Contains(value.avatarKey))
                    throw new InvalidOperationException("The player profile was unavailable.");
                profile = value;
                AlphaPlayerPresentation.Current.Remember(value);
                displayName.SetValueWithoutNotify(value.displayName);
                palette.SetValueWithoutNotify(value.avatarKey);
                face.sprite = AlphaPlayerPresentation.Portrait(value.avatarKey);
            }

            async Task Load()
            {
                Status("Loading player profile…");
                Controls();
                try
                {
                    if (alphaProfileWrite is { } write)
                    {
                        try { await write; }
                        catch (Exception) { }
                    }
                    var value = await api.GetPlayerProfile(lifetime.Token);
                    if (body.panel == null) return;
                    SetProfile(value);
                    Status(null);
                }
                catch (OperationCanceledException) { }
                catch (Exception)
                {
                    if (body.panel != null) Status("Could not load your profile. Reopen Settings to retry.");
                }
                finally { if (body.panel != null) Controls(); }
            }

            async Task Save()
            {
                if (profile == null || busy || alphaProfileWrite != null) return;
                var name = displayName.value.Trim();
                var avatar = palette.value;
                if (name.Length == 0)
                {
                    Status("Enter a display name.");
                    return;
                }
                if (requestId == null || pendingName != name || pendingPalette != avatar)
                {
                    requestId = Guid.NewGuid().ToString();
                    pendingName = name;
                    pendingPalette = avatar;
                }
                busy = true;
                Controls();
                Status("Saving player profile…");
                try
                {
                    alphaProfileWrite = api.UpdatePlayerProfile(name, avatar, requestId, lifetime.Token);
                    var updated = await alphaProfileWrite;
                    requestId = null;
                    SetProfile(updated);
                    Status("Profile saved.");
                }
                catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
                catch (Wave1ApiException error)
                {
                    Status(error.Status == 422
                        ? "Use 2–24 letters, numbers, spaces, periods, hyphens or underscores for your name."
                        : error.Message);
                }
                catch (Exception) { Status("Could not confirm the profile update. Select Save to retry."); }
                finally
                {
                    alphaProfileWrite = null;
                    busy = false;
                    Controls();
                }
            }

            displayName.RegisterValueChangedCallback(_ => { Status(null); Controls(); });
            palette.RegisterValueChangedCallback(change =>
            {
                face.sprite = AlphaPlayerPresentation.Portrait(change.newValue);
                Status(null);
                Controls();
            });
            save.clicked += () => _ = Save();
            _ = Load();
        }

        private static string PaletteCaption(string key) =>
            string.IsNullOrEmpty(key) ? string.Empty : char.ToUpperInvariant(key[0]) + key.Substring(1);
    }
}
