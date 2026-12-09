# Aetheria Asset Dashboard

Start the local dashboard from the repository root.

```sh
docker compose --env-file .env -f infra/compose/assets.yml up -d --build
```

Open [Asset Dashboard](http://127.0.0.1:8769/). For another loopback port,
set `ASSET_DASHBOARD_PORT`. Set `ASSET_DASHBOARD_UID` and
`ASSET_DASHBOARD_GID` if your Linux account uses IDs other than 1000.

1. Filter by **Sẵn sàng** to find jobs whose approved dependencies are clear.
   An existing asset in **Duyệt để tái sử dụng** can be reviewed before
   generating a replacement. Save prompt edits first, then use **Sao chép
   prompt** in the same browser you use to upload the result. The dashboard
   records the exact prompt and reference hashes at copy time. Attach the
   listed versions in the provider conversation.
   For image jobs, use the first authorized tool that can meet the brief in
   the order Meshy, Tripo Studio, then Gemini Pro. Saved Gemini wording
   identifies the catalog's suggested route. Keep the saved prompt and pinned
   references intact when using another authorized tool. A job marked for local
   reference review sends its text prompt alone and keeps the pinned images on the workstation. Music uses Gemini
   Music and video previs uses Google Flow when the job is ready.
2. Add PNG, JPEG, WebP, WAV, MP3, OGG, MP4 or WebM up to 64 MiB. Catalog
   image jobs require PNG to keep dependent references stable. Save locally
   with **Lưu cục bộ**. The dashboard retains original bytes, provider
   filename, SHA-256, pinned input versions and the operator's provenance note.
   Enter the tool that produced the uploaded file in **Nhà cung cấp thực tế**
   and its task ID in **Nguồn và mã tác vụ**.
3. Review the current version with **Lưu quyết định**. Use owner comments
   for revision notes. The dashboard flags stale derivatives when a
   reviewed reference or their production prompt changes. A previous
   decision stays in the revision history with its original input hashes.
   **Lịch sử phiên bản** shows earlier records.
4. Use **Đồng bộ S3** only for files authorized for the configured private
   bucket. Sync verifies an exact readback and leaves the review decision
   unchanged.
5. Use **Xuất manifest** to download coverage, production status, reuse,
   review, provenance and revision data. The manifest includes private
   relative paths and owner notes.

The prior factory stays read-only. Local originals live in each asset's
`originals/` directory. The `image.<ext>` file is the current upload alias.
Catalog regeneration refreshes the baseline and keeps the owner prompt.
To return to the compiler prompt, save the current `baselinePrompt` as the
effective prompt. Older local snapshots live in `revisions/`. Provider originals and
owner reviews require their own private backup. Review source Git changes
before staging `asset.json` files that contain local edits or decisions.
