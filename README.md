# Zimbo Eats

A campus-first food marketplace for Zimbabwe. Student and home cooks sell plates to students and deliver them to hostels, gates and libraries, or the buyer collects. The launch campus is **CUT (Chinhoyi)**, with MSU, UZ, BUSE and others to follow. Restaurants and corporates come in phase 2.

## Docs
| Path | Purpose |
|---|---|
| `BRIEF.md` | Original master brief (v1, restaurant-led). The pivot is recorded in `docs/02-…` |
| `docs/01-prd.md` | PRD v0.1 (needs a v0.2 refresh for the pivot) |
| `docs/01b-open-decisions.md` | Decisions, both open and resolved |
| `docs/02-campus-pivot-and-research.md` | Pivot, competitor research and differentiators |
| `docs/04-launch-checklist.md` | **What's left before going live** |
| `PROGRESS_LOG.md` | Running log |
| `app/` | PWA prototype |

## Run the prototype
```bash
cd app
pnpm install
pnpm dev        # http://localhost:5173
```
- Open `/` as a buyer. Open `/cook` in a **second tab** to act as a cook (switch cook in the header). The two tabs stay in sync.
- All data is **demo data in your browser's localStorage**. Use **Me → Reset demo data** to start over.
- Cooks only show as open inside their serving hours (e.g. Rudo Bakes runs 07:00–22:00).

## Deploy
Vercel, with **Root Directory = `app`** (`app/vercel.json` holds build, SPA routing and security headers). Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; leave them unset for a demo-data build.

## Current stage
Supabase backend, riders, live tracking and cook photos are built (dev project `zimbo-eats-dev`). **Next:** see `docs/04-launch-checklist.md`.
