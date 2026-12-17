# AI Butler

A responsive web app that keeps a photographed closet and suggests outfits for the occasion, weather, date and time.

The backend is being built (see [docs/backend-contract.md](docs/backend-contract.md)). The app runs in one of three modes, chosen by environment variables in `apps/web`:

| Mode | Set | Accounts | Closet and photos |
|---|---|---|---|
| Demo (default) | nothing | Local profiles, no security | This browser (IndexedDB) |
| Accounts only | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase Auth | This browser |
| Full backend | those and `VITE_API_URL` | Supabase Auth | The API: Postgres and Storage |

In the full-backend mode, reads and safe-to-repeat writes are retried through brief outages, reads wait while the device is offline, and a banner says changes won't save until it reconnects. An ended session returns to sign-in with a message.

The outfit agent and the vision tagger are still stand-ins in every mode. Export and import aren't available in the full-backend mode yet.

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
| Butler | Scoring rules. Ignores the free-text note | `apps/web/src/services/mock/butler.ts` |
| AI guesses (type, warmth and so on) | Not connected, and the UI says so | `apps/web/src/services/mock/tagger.ts` |
| Color | Real. Measured from the photo's pixels | `packages/domain/src/color.ts` |
| Weather | Real, from Open-Meteo | `apps/web/src/services/weather/openMeteo.ts` |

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

## Before launching publicly

- Replace sign-in. The current one protects nothing.
- Open-Meteo's free tier is for non-commercial use and requires attribution. Review its terms.
- `heic-to` bundles libheif, which is LGPL. Review the license obligations.
- `package.json` overrides `glob` under `workbox-build` to clear audit advisories. Remove the override once workbox updates.
