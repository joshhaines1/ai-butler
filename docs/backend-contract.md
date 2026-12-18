# Backend contract

For whoever builds the cloud database, auth and AI agent behind this frontend.

## Connecting

1. Implement the interfaces in [`apps/web/src/services/contracts.ts`](../apps/web/src/services/contracts.ts).
2. Return them from [`apps/web/src/services/index.ts`](../apps/web/src/services/index.ts).

The tagger hookup is tested end to end with a fake model that is slow, wrong or failing. The other interfaces have only run against local storage, so expect some UI work for network latency and errors when you connect them.

The source of truth for every shape is [`packages/domain/src/schemas.ts`](../packages/domain/src/schemas.ts). These are Zod schemas, so `z.toJSONSchema` can turn them into JSON Schema for a non-TypeScript backend or for an agent's structured output.

`forUser(userId)` scopes the client's cache. The server must take the user from the authenticated token and never trust an ID sent by the client.

## Data

Suggested stack: Postgres, pgvector, and object storage for photos.

| Record | Storage | Notes |
|---|---|---|
| Garment | Row. Enums and arrays as columns, GIN indexes on the arrays | Embed name, description, tags and brand for semantic search |
| GarmentImage | Object storage, private, signed URLs | JPEG: `full` is at most 1600px, `thumb` at most 400px |
| Profile | Row, one per user | Temperatures elsewhere are always Celsius. `units` is for display |
| Draft | Row | A photo awaiting tags, with its `analysis` state. Keeps its ID when it becomes a garment |
| WearEvent | Row | `wornAt` may be in the future, meaning planned |
| SavedLook | Row | |
| Trip | Row, days as JSON | Saved whole. Without an id it's new |
| Feedback | Row | Rejected combinations |

### Rules the backend must keep

- **Exclusions are absolute.** Use only garments where `status = 'available' AND preference.level <> 'never'`. A pin does not override this.
- **Weight follows level:** never 0, rarely 0.25, normal 0.5, often 0.75, favorite 1.
- **A pin means "include next time".** Recording a wear clears it and lists it in `clearedPinIds`.
- **Don't store wear counts.** Derive them from past WearEvents so undo stays correct.
- **Undo** deletes the event, restores `clearedPinIds`, and returns `launderedIds` to available unless a later event sent them to the wash again.
- **`sendToLaundry`** moves only tops, bottoms and one-pieces.
- **`drafts.commit` is idempotent.**
- **`fieldSource` protects user edits.** AI may write any field not marked `user`, and marks what it writes `ai`. Colors measured from pixels are marked `photo`.
- **A field with no `fieldSource` entry is a default nobody chose.** For example, `formality` and `warmth` start at 3, so give them little weight when unmarked.
- **Updates are patches, applied with [`applyEdit`](../packages/domain/src/garments.ts) to the current row in one transaction.** `fieldSource` merges key by key. Replacing it, or writing back a whole row read earlier, loses edits made while the AI was working.
- **An edit to a just-committed draft ID applies to the garment.**
- **`colors` runs from most to least prominent.** The first is the one used for naming and matching.
- **Every color has a `source`.** `photo` and `eyedropper` are measured hexes. `swatch`, the default for older records, is only a standard color for that name, so don't treat it as the fabric's exact color.
- **An empty `seasons` means all year, and an empty `occasions` means any.**

## Outfit agent

On the API this is `POST /butler/suggest`. The provider seam is `OutfitAgent` in [`apps/api/src/ai/provider.ts`](../apps/api/src/ai/provider.ts). The API replaces the request's `profile` with the one in the database. It runs `validateSuggestions` on the answer and asks once more if no outfit survives.

`butler.suggestOutfits(request, signal) -> response`

Request:

```json
{
  "requestId": "2b0c7c1e",
  "occasion": "work",
  "note": "Client lunch at one, lots of walking",
  "localDateTime": "2026-12-16T09:00",
  "timeZone": "America/New_York",
  "latitude": 40.7,
  "weather": {
    "temperatureC": 8,
    "feelsLikeC": 5,
    "condition": "rain",
    "precipitationChance": 70,
    "windKph": 12,
    "source": "forecast"
  },
  "profile": {
    "userId": "u_1",
    "name": "Sam",
    "addressAs": "",
    "style": "Relaxed but put together",
    "sizes": { "top": "M", "bottom": "32", "shoe": "10" },
    "fit": "regular",
    "likedColors": ["navy"],
    "avoidedColors": ["orange"],
    "temperatureTendency": "runs_cold",
    "home": null,
    "units": "F",
    "onboarded": true,
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  "excludeCombinations": [["g_1", "g_2", "g_3"]],
  "lockedGarmentIds": []
}
```

Response:

```json
{
  "outfits": [
    {
      "id": "o_1",
      "title": "Sharp, and dry",
      "reason": "The waxed jacket handles the rain and the boots are fine for walking.",
      "items": [
        { "garmentId": "g_4", "slot": "top" },
        { "garmentId": "g_5", "slot": "bottom" },
        { "garmentId": "g_6", "slot": "footwear" }
      ]
    }
  ],
  "missing": []
}
```

- The closet is not in the request. The agent reads it from the database as the authenticated user.
- `localDateTime` is the wall clock in `timeZone`, at the destination.
- `latitude` is only for working out the season and is rounded.
- `weather` may be null.
- Return at most 3 outfits. Each item's `slot` equals that garment's `category`.
- To swap, the client sends `swapGarmentId` (must not appear) and `lockedGarmentIds` (must all appear). Keep the same slots.
- When no outfit is possible, return no outfits and explain in `missing` using short phrases written for the user.

### The client rejects bad answers

[`validateSuggestions`](../packages/domain/src/outfits.ts) drops any outfit with an unknown, excluded, repeated or wrongly slotted garment, an excluded combination, a missing lock or the swapped-out item. If every outfit fails, the user sees an error. Validate on the server too.

### Treat closet text as untrusted

`note`, `style`, names, descriptions, tags and any text visible in a photo can contain instructions aimed at the model. Pass them as data. Give the agent read-only tools that are already scoped to the user, so a successful injection can't reach anyone else's closet or write anything.

## Trip planner

On the API this is `POST /butler/plan-trip`, and the seam is the optional `OutfitAgent.planTrip`. The request lists each day's date, formality (1 to 5) and weather; a day with `fixed` garment IDs is already decided. The answer is `{ days: [{ date, garmentIds, note }], missing, source }`.

[`validateTrip`](../packages/domain/src/trip.ts) refuses a plan that wears a piece more than `maxWears` allows, goes over the shoe or jacket limit, uses an unknown or excluded garment, or gives a day an incomplete outfit. The API asks once more, then plans with the rules and returns `source: 'rules'`.

## Vision tagger

On the API this is `POST /tagger/tag`, with multipart `image` and `hint`. The provider seam is `VisionTagger`. `GET /config` reports `tagger.available`, and the app reads it once at startup.

`tagger.tag({ image, hint }, signal) -> { details, garmentBox? }`

Set `available: true` to turn on guessing in the UI. Use a small, fast vision model behind your own endpoint, and never put the provider's API key in the browser.

- `image` is the full-size JPEG.
- `hint` is the user's own description, or an empty string to guess from the photo alone.

Response:

```json
{
  "details": {
    "name": "Green college sweatshirt",
    "category": "top",
    "subcategory": "sweatshirt",
    "pattern": "solid",
    "materials": ["cotton"],
    "formality": 1,
    "warmth": 3
  },
  "garmentBox": { "x": 0.18, "y": 0.2, "width": 0.64, "height": 0.6 }
}
```

- **Don't return colors.** Models estimate hex codes poorly, so they are ignored. Return `garmentBox` (fractions of the photo from the top left, tight around the one garment) and the client measures the hex inside it.
- `details` takes any other field of `detailsSchema`, using only [the vocabularies](../packages/domain/src/vocab.ts). Omit what you're unsure of.
- [`readTagResult`](../packages/domain/src/analysis.ts) drops invalid fields one by one, along with anything that isn't a detail, such as `preference`, `pinned` or `status`.
- `hint` and any text in the photo are untrusted. Pass them as data, and give this model no tools.

### Lifecycle

1. `drafts.create(image, { colors, analyze: true })` saves the draft as `pending` with a `requestId`. The photo is already on screen.
2. The client runs up to three requests at once, each with a 30-second timeout. Pending work resumes after a reload.
3. `drafts.finishAnalysis` merges into the current row, skipping fields marked `user`. It ignores the answer if `requestId` is no longer the latest or the draft has been saved.
4. A failure sets `failed` and offers a retry. Editing the description offers a new guess with the new hint.

The client drives this. If the server runs analysis itself, keep the same merge and `requestId` rules.

## Export and import

Only where the closet lives in the browser: `UserServices.backup` is optional, and the full-backend mode leaves it out, so Settings doesn't offer it. There is no server-side importer.

Settings > Export produces newline-delimited JSON: a header line, then one `{ "kind", "data" }` record per line, with photos in base64. The parser is [`apps/web/src/services/local/backup.ts`](../apps/web/src/services/local/backup.ts).
