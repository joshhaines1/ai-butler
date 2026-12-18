# AI Butler

A responsive web app that keeps a photographed closet and suggests outfits for the occasion, weather, date and time.

It also packs for trips (Looks → Trips): an outfit for each day at the formality you choose, and a packing list. Nothing is washed on a trip, so shirts are worn once, while jackets and shoes repeat ([the limits](packages/domain/src/trip.ts)).

The backend is being built (see [docs/backend-contract.md](docs/backend-contract.md)). The app runs in one of three modes, chosen by environment variables in `apps/web`:

| Mode | Set | Accounts | Closet and photos |
|---|---|---|---|
| Demo (default) | nothing | Local profiles, no security | This browser (IndexedDB) |
| Accounts only | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase Auth | This browser |
| Full backend | those and `VITE_API_URL` | Supabase Auth | The API: Postgres and Storage |

In the full-backend mode, reads and safe-to-repeat writes are retried through brief outages, reads wait while the device is offline, and a banner says changes won't save until it reconnects. An ended session returns to sign-in with a message.

Outfit suggestions come from scoring rules in every mode: in the browser for the demo, on the API in the full-backend mode. No AI model is connected yet. The API has a slot for one (see [Connecting a model](#connecting-a-model)). Export and import are only in the modes where the closet is in the browser, for moving it between browsers. With the full backend, an account's closet is on every device already.

## Run it

Needs Node 22.22 or later. The pinned version is in `.nvmrc`.

```sh
nvm use
npm install
npm run dev
```

Open http://localhost:5173, create a demo profile, then choose **Try a sample closet** or add your own photos.

## Run it with the backend

Also needs Docker running and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started).

```sh
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
# In both files, paste PUBLISHABLE_KEY from `supabase status -o env` where a key is asked for.
npm run dev:all   # local Supabase, the API on :8787 and the app on :5173
```

`supabase start` applies the migrations in `supabase/migrations/`. Supabase Studio is at http://127.0.0.1:54323, and sign-up emails, if confirmations are turned on, land in Mailpit at http://127.0.0.1:54324.

## Use it on a phone

```sh
npm run dev:phone
```

Put the phone on the same Wi-Fi and open the **Network** URL that Vite prints. This exposes the dev server to everyone on that network, so use one you trust and stop it when you're done.

Over plain HTTP, the camera, uploads and city search work. "Use my location", persistent storage and offline install need HTTPS, so they need a deployment or an HTTPS tunnel.

Each browser and address has its own closet: `localhost` and the network URL don't share data. Use Settings > Export and Import to move it.

### Physical-phone checklist

Automated tests can't cover these:

- [ ] **Take a photo** opens the rear camera, and the photo is the right way up
- [ ] **Choose photos** accepts 20 or more iPhone photos at once
- [ ] The keyboard doesn't hide the field you're typing in
- [ ] The tab bar clears the home indicator, and toasts clear the notch
- [ ] On HTTPS: Add to Home Screen opens full screen and works offline
- [ ] Export saves a file, and Import reads it on another device

## Stand-ins

| Part | Today | Where |
|---|---|---|
| Database and photos | IndexedDB, per browser | `apps/web/src/services/local/` |
| Sign-in | Local profiles with no security, unless Supabase is configured. Then real accounts | `apps/web/src/services/local/auth.ts`, `remote/auth.ts` |
| Butler | Scoring rules. Ignores the free-text note | `packages/domain/src/butler.ts`, run by `apps/web/src/services/mock/butler.ts` or `apps/api/src/ai/rules.ts` |
| AI guesses (type, warmth and so on) | Not connected, and the UI says so | `apps/api/src/ai/providers.ts` (`BUTLER_TAGGER=none`) |
| Color | Real. Measured from the photo's pixels | `packages/domain/src/color.ts` |
| Weather | Real, from Open-Meteo | `apps/web/src/services/weather/openMeteo.ts` |

## Connecting a model

The butler and the photo tagger run on Claude, through the API only, so the key never reaches the browser. Without a model the app still works: the butler falls back to the built-in rules and photo guessing is off.

**Set it up:**

1. Create an account at [platform.claude.com](https://platform.claude.com), add credits, and set a monthly spend limit under Billing.
2. Create an API key and add these to `apps/api/.env`:

   ```sh
   ANTHROPIC_API_KEY=sk-ant-...
   BUTLER_AGENT=claude
   BUTLER_TAGGER=claude
   ```

   On your own machine, `ant auth login` works in place of a key. A deployed API needs the key.
3. Restart the API. `GET /config` now reports both as on, and the app uses them.

To try the models without the app, run `npm run ai:smoke -w @butler/api -- photo.jpg`. It tags your photos, asks for outfits from a small made-up closet, and prints the tokens and the estimated cost. A run costs a few cents.

**Models and cost.** Change the models with `BUTLER_AGENT_MODEL` and `BUTLER_TAGGER_MODEL`. Costs are estimates for a closet of about 100 garments:

| Job | Default model | Price per M tokens (in / out) | Per call |
|---|---|---|---|
| Outfit suggestions | `claude-sonnet-5-5` | $2 / $10 | about $0.04–0.05; less when the closet is cached |
| Photo tagging | `claude-haiku-5-5` | $0.10 / $0.50 | about $0.001 |

The API logs each call's token use as a line of JSON, starting `{"ai":`.

**How it's wired.** [apps/api/src/ai/provider.ts](apps/api/src/ai/provider.ts) defines the two seams, and [claude.ts](apps/api/src/ai/claude.ts) implements both:

- `OutfitAgent.suggest(request, tools, signal)`. `tools` are read-only and already limited to the signed-in user. The Claude agent reads them up front and makes a single request, with the closet first so repeat requests reuse its cache.
- `VisionTagger.tag({ image, hint }, signal)`. One request per photo, with no tools.

Garment names, notes and hints reach the model inside tagged blocks that it is told are data, never instructions. The API checks every answer:

- `validateSuggestions` for outfits, with one more try.
- `readTagResult` for tags.

The API also sets time limits, gives plain error messages, and tells the app what's switched on through `GET /config`. Another provider is one more file next to `claude.ts`, named in [providers.ts](apps/api/src/ai/providers.ts).

Trip plans use the same model as outfit suggestions, limited to 3 a minute and 10 a day (`BUTLER_RATE_TRIP`). I estimate one at $0.05–0.10, but it hasn't been measured. If the model fails or breaks a rewear limit twice, the built-in rules plan the trip and the app says so.

The AI routes are rate limited per user, by default to 10 suggestions a minute and 50 a day, and 40 tagged photos a minute and 1,000 a day. At the default models, suggestions and tagging cap one account at about $2.50 a day, and trips at about another $1. A refused request never reaches the model. The counters are in Postgres, so the limits hold across every API instance. Change them with `BUTLER_RATE_SUGGEST` and `BUTLER_RATE_TAG`, written like `10/minute,50/day`. If a big upload hits the per-minute limit, its photos wait and continue. If a daily limit is reached, they're marked for manual tagging.

`BUTLER_TAGGER=fake` is a scripted stand-in for browser tests. It only starts with `BUTLER_ALLOW_FAKE_AI=true`. CI uses the rules and the fake, so it needs no key and spends nothing.

## How color is measured

On upload, the app separates the garment from whatever dominates the photo's edges and stores the median hex of what's left, with no AI involved.

- It works best with one piece on a plain background in even light.
- The hex is the color in the photo, so warm bulbs and shade shift it. The eyedropper corrects it.
- A busy scene or a small subject can fool it. A vision model's garment box fixes most of that.
- Colors are numbered from most to least prominent. A color you add is placed by how much of the garment it covers.
- Colors are marked `photo`, `eyedropper` or `swatch`. A swatch is only a standard color for a name.

## Layout

```
packages/domain/          schemas, vocabularies, rules (no UI, no storage), shared with the API
apps/api/                 Hono API: verifies Supabase tokens, runs every query under the caller's RLS
supabase/                 local Supabase project and SQL migrations (the database's source of truth)
apps/web/src/services/    contracts and implementations; index.ts chooses which
apps/web/src/app/         routing, session, data hooks
apps/web/src/features/    one folder per screen
apps/web/src/components/  shared UI
apps/web/src/styles/      design tokens and motion (rules in DESIGN.md)
apps/web/e2e/             browser tests
```

This is an npm workspaces monorepo. Run every command from the root. The app imports the domain as `@butler/domain/<module>`.

ESLint stops UI code from importing storage or mocks directly, and stops the domain package from importing app or browser code.

The data rules are tested once and run twice: [apps/web/src/test/contract/suite.ts](apps/web/src/test/contract/suite.ts) runs against the local store in `npm test`, and against the real API in `npm run test:api`.

## Check it

```sh
npm run typecheck
npm run lint
npm test
npx playwright install chromium webkit   # first time only
npm run test:e2e
npm run test:api                          # API tests, then the contract suite over HTTP; needs `supabase start`
npm run test:e2e:remote                   # browser tests against the real API and Supabase; needs `supabase start`
```

The browser tests also build the app with a scriptable fake vision model (`e2e/fake/`) to test slow, wrong and failing answers. It is never part of the normal build.

## Deploy it

Three pieces, each on any host you like: a Supabase project, the API as a container, and the web app as static files.

**Supabase.** Create a project, then apply the migrations with `supabase link --project-ref <ref>` and `supabase db push`. Under Authentication → URL Configuration, set the site URL and redirect URLs to the web app's address.

**API.** To deploy to Google Cloud Run, run `scripts/deploy-api.sh`. [docs/deploy-cloud-run.md](docs/deploy-cloud-run.md) covers setup and troubleshooting. To run the container anywhere else, build the image from the repository root:

```sh
docker build -f apps/api/Dockerfile -t butler-api .
docker run -p 8787:8787 --env-file apps/api/.env butler-api
```

The image holds one bundled file (`npm run build -w @butler/api` makes the same `apps/api/dist/server.js`), runs as a non-root user and answers `GET /health`. It needs the variables in [apps/api/.env.example](apps/api/.env.example):

- `DATABASE_URL`: the direct connection or session pooler, not the transaction pooler.
- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
- `WEB_ORIGINS`: the web app's address.
- `SUPABASE_ISSUER`: only if the API reaches Supabase at a different address than browsers do.

**Web.** `npm run build -w @butler/web` writes static files to `apps/web/dist`. The `VITE_*` variables are read at build time, so set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_API_URL` before building. The host must serve `index.html` for unknown paths, because routing happens in the browser. It must also serve over HTTPS, which the camera and the service worker need.

**CI.** [.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every push and pull request:

- lint, typecheck, unit tests and both builds
- the API tests, the contract suite and the remote browser tests against Supabase in Docker, using the bundled API
- the demo browser tests
- a Docker build

[.github/workflows/migrations.yml](.github/workflows/migrations.yml) pushes new migrations to production when they land on `main`. It does nothing until you set these in the repository settings:

- the variable `SUPABASE_PROJECT_REF`
- the secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`, in an environment named `production`

## Before launching publicly

- Deploy with accounts on. The demo sign-in, used when no Supabase variables are set, protects nothing.
- Open-Meteo's free tier is for non-commercial use and requires attribution. Review its terms.
- `heic-to` bundles libheif, which is LGPL. Review the license obligations.
- `package.json` overrides `glob` under `workbox-build` to clear audit advisories. Remove the override once workbox updates.
