# Tenderfoot

Funding and tender finder for Pakistani NGOs, development organisations and consultancies: discover current notices, check them against your organisation profile, track applications, prepare drafts with AI, and compare spending with results.

## Deploy (Vercel)
1. Put every file in the repo root (keep the `api` folder), push to GitHub.
2. Import the repo in Vercel. Framework Preset: **Other**. Leave build settings empty.
3. For AI drafting, add Environment Variables in Vercel (Settings > Environment Variables), then redeploy:
   - `ANTHROPIC_API_KEY` (required for the AI button)
   - `ACCESS_CODE` (recommended: a shared passcode so strangers cannot spend your API credit)
   - `ANTHROPIC_MODEL` (optional, default `claude-haiku-5-5`)
4. Check `https://<your-site>/api/live?debug=1` to see whether the live sources are working.

## What it does
- **Discover**: search and filter notices, transparent 0-100 match score with per-criterion reasons (never says "eligible"), source links, verified/unverified flags, manual entry.
- **Pipeline**: save notices, move them through nine statuses, export CSV and a calendar file (.ics) with 3-day reminders.
- **Calendar, Analytics, Alerts preview**: deadlines by month, counts by donor and sector, success rate, rule-based alert preview.
- **Application assistant**: rule-based extraction offline; AI drafting (summary, checklist and gaps, EOI, concept note, work plan) through `api/assist.js`, which separates extracted facts from suggestions and uses `[PLACEHOLDERS]` instead of inventing experience.
- **Spend vs results**: compare budget spent with results delivered.
- **Backup and restore** of your saved items and profile (JSON) from the Profile tab.

## Data
- `api/live.js` reads, server-side and cached for 30 minutes: the World Bank Procurement Notices API (open, CC BY 4.0) and PPRA EPMS public tender lists (HTML parsed, best effort).
- `feed.json` is the curated list (UNDP, UN, grants, aggregator finds). Edit it to add or remove notices. Fields: `dd` deadline (YYYY-MM-DD), `pd` published, `src` official link, `src2` secondary link, `v` 1 = seen on an official portal.
- Profile, saved items and statuses live in each visitor's browser (`localStorage`). Use Backup to move them.

## Not included (needs outside services)
User accounts and shared team workspaces, a database, scheduled email or SMS alerts, file upload and PDF reading, and crawlers for UNGM, ADB, UNDP and EU portals (none has an open API for this). A typical next step is Supabase (auth and database) plus a scheduled job and an email service such as Resend.
