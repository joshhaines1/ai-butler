# AI Butler: overview

A web app that keeps a photographed closet, suggests outfits for the occasion, weather, date and time, and packs for multi-day trips. It has a React frontend, a Node API, a Postgres database and Claude for the AI features.

## How it fits together

```
Browser ──> Cloudflare Pages    the web app (static files)
   │
   ├──────> Supabase Auth       sign-in
   │
   └──────> Cloud Run           the API
              ├──> Supabase Postgres and Storage   closet data and photos
              ├──> Claude (Anthropic API)          outfit ideas and photo tagging
              └──> Supabase Auth keys              checks who is calling

Browser ──> Open-Meteo          weather and city search
```

## Where it's deployed

| Piece | Host | Address | How it updates |
|---|---|---|---|
| Web app | Cloudflare Pages | https://ai-butler-bby.pages.dev | Automatically, on every push to `main` |
| API | Google Cloud Run (`us-east4`) | https://butler-api-6detlp235a-uk.a.run.app | **Manually**, with `scripts/deploy-api.sh` |
| Database, sign-in, photos | Supabase (`us-east-1`) | https://qaxkkhpgxcmybtpcizhq.supabase.co | **Manually**, with `supabase db push` |

## Deploying changes

### Web app: automatic

Cloudflare Pages is connected to the GitHub repository (`joshhaines1/ai-butler`). Merging or pushing to `main` makes Cloudflare build the app and publish it. There is nothing to run.

The `VITE_*` settings (Supabase address, publishable key, API address) are built into the files, so changing one in Cloudflare needs a new build.

Cloudflare does not wait for the GitHub tests to pass, so check them before merging.

### API: manual

Pushing to `main` does **not** update the API. From an up-to-date checkout, run:

```sh
scripts/deploy-api.sh
```

The script:

1. Does any one-time Google Cloud setup that is still needed.
2. Builds the Docker image on Cloud Build, so Docker isn't needed locally.
3. Deploys that image to Cloud Run.
4. Calls `/health` to confirm the API can reach the database.

It uploads the files on your machine, including uncommitted changes, so check your branch first.

Run it after changing `apps/api`, `packages/domain`, dependencies or `apps/api/cloudrun.env.yaml`. `packages/domain` is shared, so a change there needs both deploys: push to `main` for the web app and run the script for the API.

Setup, rollback and troubleshooting are in [docs/deploy-cloud-run.md](docs/deploy-cloud-run.md).

### Database: manual

Schema changes live in `supabase/migrations/`. Apply them before deploying code that depends on them:

```sh
supabase db push
```

There is a GitHub Actions workflow that can do this on pushes to `main`, but it is not switched on (its `SUPABASE_PROJECT_REF` variable isn't set).

## Tech stack

**TypeScript** is used for the web app, the API and the shared rules. The database is written in **SQL**, the deploy script in **Bash**, and styling uses **CSS** with Tailwind.

| Area | Tools |
|---|---|
| Web app (`apps/web`) | React 19, Vite, Tailwind CSS, React Router, TanStack Query, Radix UI, installable as a PWA |
| API (`apps/api`) | Node, Hono, Drizzle ORM, Zod, `jose` for token checks |
| Shared (`packages/domain`) | Data schemas, outfit scoring rules, color logic |
| Data | Supabase: Postgres, Auth and Storage |
| AI | Claude Sonnet for outfit suggestions, Claude Haiku for photo tagging |
| Testing | Vitest, Playwright, GitHub Actions |
| Build and hosting | npm workspaces, Docker, Cloud Build, Cloud Run, Cloudflare Pages |

## Why these choices

- **One language, one repository.** The web app and API share the same schemas and rules, so they can't easily disagree about what a garment or outfit is.
- **React and Vite.** The app is interactive and runs in the browser, so it builds to plain static files with no web server to manage.
- **Cloudflare Pages.** Static files are cheap to host, served over HTTPS (needed for the camera and offline install), and deploy straight from GitHub.
- **A separate API.** The Anthropic key and database password stay on the server, and rate limits there cap what one account can spend on AI.
- **Cloud Run.** It runs an ordinary Docker container and stops when idle, so light use usually stays in the free tier. The catch is a second or two of delay on the first request after a quiet spell.
- **`us-east4` region.** It is next to the database, which the API queries on every request.
- **Supabase.** Postgres, sign-in and photo storage in one service. Row-level security in the database keeps each user's closet private.
- **Hono.** A small, fast TypeScript web framework that suits a container that starts on demand.
- **Two Claude models.** Suggestions need more judgment (Sonnet). Tagging runs once per photo, so it uses the cheaper Haiku. Without a model, suggestions fall back to built-in rules.

## Learn more

- [README.md](README.md): running it locally, testing and AI costs
- [docs/backend-contract.md](docs/backend-contract.md): how the frontend and backend talk
- [DESIGN.md](DESIGN.md): the visual design system
