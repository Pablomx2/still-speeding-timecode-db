# Still Speeding LLC — Camera Audio & Timecode Database

A fast, offline-ready (PWA) reference for camera timecode inputs, audio inputs, frame rates, and multi-cam rig planning with printable PDF pull sheets.

## Project Structure

- `data/cameras.json` — Single source of truth for all camera specs (`verified` date + `cameras` array).
- `data/brands.json` — Brand-level preferred TC settings & mixer notes.
- `data/cables.json` — Connector-to-cable mapping rules for the rig planner and PDF pull list.
- `index.html`, `assets/styles.css`, `js/` — Zero-build static frontend (no runtime CDN dependencies).
- `sw.js`, `manifest.webmanifest` — Offline PWA support for use on set without cell service.
- `scripts/validate.mjs` — Validates JSON integrity, duplicate models, cable mappings, and search rules.

## Adding or Updating a Camera

1. Open `data/cameras.json` and add (or edit) an entry in `cameras`:

```json
{
  "brand": "Sony",
  "model": "FX6",
  "tc": "BNC",
  "audio": "(2x) 3-pin XLR (+48V)",
  "fps": "23.98 · 24 · 25 · 29.97 · 30 · 50 · 59.94 · 60 · 120 · 240"
}
```

Optional fields:
- `"pulldown24": true` — flags cameras whose menu shows `"24p"` while recording `23.976`.
- `"fpsNote": "..."` — custom frame-rate caveat.
- `"tcSettings": { "run": "...", "sync": "...", "regen": "...", "note": "..." }` — per-camera override of `data/brands.json`.

2. Update `"verified"` (display date) and `"lastChecked"` (`YYYY-MM-DD`) at the top of `data/cameras.json`, and add a line to the Update Log below.
3. Run the validator before committing:

```bash
node scripts/validate.mjs
```

## Local Preview

```bash
python3 -m http.server 8743
```

Then open `http://localhost:8743`.

## Update Log

- **2026-12-28** (`142` cameras) — Added Panasonic LUMIX SHX1 (AU-SHX1), Nikon Z70, Fujifilm X-T6, and Insta360 X6.
- **2026-10** (`138` cameras) — Verified connector data; added Sony FX5, GoPro MISSION 1 / PRO, Panasonic LUMIX S1II.
