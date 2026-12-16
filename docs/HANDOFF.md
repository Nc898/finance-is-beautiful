# Handoff, 2026-12-02

For the next session picking up this repo (cloud or local).

**First read `docs/QUALITY_BAR.md` in full.** It holds the owner's standard for concept, art, motion, phones and
process. Then read this file, the spec of the demo you are touching (`docs/*_SPEC.md`), `docs/NOTES.md` (decisions
log, design tokens, the shared modules) and `docs/TESTING.md`.

Do not start a new demonstration, or change an existing demo's concept, unless the owner has chosen it.

## What this is

"Finance is beautiful": a landing page (`/`) listing hand-painted Canvas 2D demonstrations of money ideas. Vite +
vanilla TypeScript, Vitest unit tests, Playwright browser tests. Demos (`src/landing/catalog.ts`, previews in
`demos.ts`):

| Demo | Page | Source | Spec |
|---|---|---|---|
| Time to Grow | `time-to-grow.html` | `src/scene`, `src/app` | `APP_SPEC.md` |
| Against the Current | `against-the-current.html` | `src/river` | `RIVER_SPEC.md` |
| Nip It in the Bud | `nip-it-in-the-bud.html` | `src/vine` | `VINE_SPEC.md` |
| On a Roll | `on-a-roll.html` | `src/snow` | `SNOW_SPEC.md` |
| Brick by Brick | `brick-by-brick.html` | `src/brick` | `BRICK_SPEC.md` |
| Low-Hanging Fruit | `low-hanging-fruit.html` | `src/orchard` | `ORCHARD_SPEC.md` |
| Bread and Butter | `bread-and-butter.html` | `src/bread` | `BREAD_SPEC.md` |
| Weather the Storm | `weather-the-storm.html` | `src/storm` | `STORM_SPEC.md` (data, math, controls) and `STORM_VOYAGE_SPEC.md` (the picture) |

The landing page groups them by topic ("Investing", "Loans and debt", "Prices and inflation"). There is also an
About page (`about.html`, `src/about`).

The figures in six of the demos are played by one shared cast of twelve, dealt at random on each visit
(`src/shared/cast`, `docs/CAST_SPEC.md`). `?cast=<number>` in the address fixes who appears.

**The site is live** at https://finance-is-beautiful.vercel.app. Vercel builds every push to `master` (and gives
every other pushed branch a preview address); a push is live within about 30 s. Vite's hashed files go to
`dist/bundle/`, cached for a year by `vercel.json`. The development harness pages are built only with
`vite build --mode harness`.

```bash
npm install
npm run dev                 # Vite dev server (the owner's usual port: npx vite --port 5180)
npm run typecheck
npm test                    # Vitest (764 tests)
npx playwright test         # browser tests: 870 in four projects; the config starts its own server on :5190
```

## State of `master` at handoff

Head is the commit that adds this file, on top of `fd70838`, which is pushed and live (the owner said "merge and push
live" on 2026-12-02; `master` was fast-forwarded from `weather-the-storm`, 74 commits). Verified at `fd70838`:
production build clean (all ten pages), type check clean, 739 unit tests pass. Browser tests, run in parts during the
work: the whole `mobile` project (218) and the whole `reduced-motion` project (216) pass, and on `desktop` the specs
these changes touch (phone, a11y, river, vine, storm, landing) pass. **The full suite (870 tests) has not been run end
to end since Weather the Storm was added**; it takes well over two hours on this laptop. Checked on the live site at
phone size: the landing title fits, Weather the Storm loads with no errors, Play folds the panel.

Branches: `weather-the-storm` is merged (keep it until the owner says otherwise). The owner's stash on it,
`town: hide-the-roads attempt (rejected)`, is theirs: leave it.

## Done since the last handoff (Nov 13 to Dec 2)

### Weather the Storm (new, the eighth demo)

Diversification with real market history: each boat is one of the 49 US industries (Kenneth French data library,
monthly since July 1969; CPI from FRED; `scripts/fetch-storm-data.mjs` writes `src/storm/engine/data.ts`), all
amounts in today's dollars. Built in two phases:

1. **The harbor (Nov 13 to 19):** a harbor town (remade from aerial photos of Mousehole and Staithes), a fleet of named
   boats, the fishermen, lightning on any industry that lost 20% in a month (224 strikes since 1969, 40 in October
   1987), the reader's choice of fleet size, start year and industries. The owner then judged it unclear (2026-11-23,
   quoted in QUALITY_BAR section 4: no destination, no comparison, bad periods understated).
2. **The voyage (Nov 23 to Dec 1, `STORM_VOYAGE_SPEC.md`):** the boats sail a course along the coast and **how far a
   boat has sailed is what it is worth** (a buoy at every doubling, harbors at $100,000 and $1 million). Your
   portfolio sails as a convoy in the near lane; the market as one big ship in the far lane. Waves set out from the
   picture's edge timed to each industry's fall, ride under the other boats of the row and roll on; damage stages and
   towing; lightning from a storm cell that gathers at the top of the picture before the bolt; the near rain moves with
   the land.

Then, on the owner's requests:

- **Frame rate** ("wave frame rate needs to be worked on during movement"): finished paintings drawn every frame are
  copied to GPU canvases (`src/storm/scene/cpu.ts` `toGpu`), and a cache is never painted and drawn in the same frame.
  The loop runs at 60 fps and drops to 30 while a frame's own work is over 10 ms (`src/storm/app/loop.ts`). On the
  owner's integrated GPU (Intel Iris Xe) it still runs at about 21 to 27 fps at 2x: see the open items.
- **Loading from the landing page:** the build's laps are logged in development (`storm build …`, `storm fleet …`,
  `storm coast …`); the paper grain (`granulate`) is byte-identical and 12% faster.
- **Return visits** (`src/storm/scene/artCache.ts`): every painting the scene makes at load is kept in the visitor's own
  browser (IndexedDB, gzipped exact pixels, about 31 MB at 2x) and restored next time. A return visit is ready in about
  2.2 s instead of 5 to 12 s. See NOTES.md for how it works and its traps.
- **The landing entry:** a still baked from the current scene in the 1974 storm (`scripts/bake-storm-preview.mjs`), and
  a shorter summary, both the owner's choice.

### The whole site on phones (Dec 1, before the owner shared the link)

- **Landing:** the title broke off a phone's edge; below 780 px it now sits on two lines sized to the screen, and the
  grove's crowns stay below the subtitle (`hero.ts`, `backdrop.ts` `heroGeometry(..., clear)`). Desktop unchanged.
- **Every demo:**
  - The intro card opens at its title (focusing its button had scrolled the title away).
  - Pressing Play folds the panel away on a phone (`setPanel(false)` in each `app/ui.ts`; focus moves to the toggle).
  - The scene fills the phone's screen: the canvas runs 120 px or more below the stage, under Safari's floating
    toolbar (`src/shared/bleed.ts`, `src/styles/phone.css`). The strip under the iPhone's clock takes each scene's
    top-edge colour (`--edge-top`); the faded loading screen is removed from the page (`stowLoader`), since Safari
    took the strip's colour from it. Measured on the owner's iPhone (402×874, Safari 27); see QUALITY_BAR section 8.
  - With reduced motion, labels follow a scene rebuild (`onRebuilt`): Nip It in the Bud's two labels lay on top of
    each other on phones, on the live site too.
- **Tests:** `tests/e2e/phone.spec.ts`; `reopenPanel(page)` in `helpers.ts` for tests that use the panel after Play.

### Smaller (Nov 13)

Bread and Butter: produce aisles beside the counter, the month on the flip board. Time to Grow: a detailed meadow
ground (grass clumps, flowers, soil strata, stones, a hedge, a weathered fence, painterly blades). All demos: faster
scene builds (`23337de`: `yieldTask` instead of clamped zero timeouts; Bread and Butter builds once, after
`settledLayout`; see NOTES.md, "Scene builds").

### Languages (branch `languages`, not yet pushed)
- The site asks for a language on the first visit, and the landing page's menu changes it: English and Spanish now,
  built for ten. Read [LANGUAGES.md](LANGUAGES.md) before you add or change any words: every sentence goes through the
  phrase lists, and `tests/i18n` fails when a list lacks one.
- The Spanish needs a fluent reader.

### Data to late 2026 (Dec 15)
- Bread and Butter runs to November 2026 and Weather the Storm to October 2026, the latest each source had.
- **Due in January 2027:** pay for the last quarter of 2026 (Bread and Butter holds the third quarter's figure until
  then, and says so on the page), December's prices, and the storm's November returns. Run
  `node scripts/fetch-bread-data.mjs` and `node scripts/fetch-storm-data.mjs`, then update the figures the tests and
  specs pin. The storm's library rewrites its past with every release (STORM_SPEC.md), so its old totals move too.

### The loading screen (Dec 15, branch `loading-messages`)

The owner asked for changing, page-specific messages that make the wait feel shorter, like status updates; they need not
match what is being done. `LOADER_LINES` in `src/shared/loaderHtml.ts` holds each page's lines (5 to 7, just under a second
each, the last one stays), with their Spanish in the page's phrase list. It is CSS alone, so the lines keep their pace
while the page is busy painting. A new page needs its own entry there (`tests/i18n` and `languages.spec.ts` check it).

## Open items, in priority order

1. **Adaptive detail for integrated GPUs** (the owner: "lets do the adaptive detail work a little later"). Weather the
   Storm draws about 970 images a frame; on Intel Iris Xe at 2x that holds 21 to 27 fps. The owner asked whether the
   site can identify the graphics card and cut the draw calls on integrated GPUs. Start by measuring
   (`--force_low_power_gpu`, TESTING.md), then propose what to drop (fewer boats drawn in full, cheaper waves) before
   building.
2. **Bread and Butter, touched up on the branch `bread-touch-ups` (2026-12-15), not yet approved:** the intro, the page
   description, the picture's spoken description and the Spanish no longer speak of a chalkboard (the owner picked the
   intro's line; the Spanish needs a fluent reader). The grocer has a shaped shoulder and folds in his sleeve, a nose
   that shows, four hand shapes (at ease, flat, gripping, pointing), and eyes, brows and nose line inked at the exact
   angle of his head, so two views of them never cross as he turns. His hands no longer come up through the till or
   show over the counter's front (both were already live).
3. **Weather the Storm's boat names overlap at 390 px** ("WholesaleComputers Aircraft" in the first months). The rule
   is labels at every width (QUALITY_BAR section 5).
4. **Weather the Storm, a load-timing quirk:** a return visit that is ready very early (about 2 s) can draw one boat a
   pixel or two lower in the water than a slower load does (seen as a settled-frame difference under reduced motion).
   Not the cache (a held-back return visit matches exactly); probably a per-boat body cache in `boatDraw.ts` built
   before something settles.
5. **The strip under the iPhone's clock** is one flat colour per demo (each scene's sky at the start). In Weather the
   Storm the sky darkens in storms but the strip stays pale. Real artwork there is possible (a page loaded scrolled
   onto a band of art above the stage: tested, Safari 27 draws it), but costs a per-demo layout change and a guard
   for tapping the clock; the owner chose the colour ("Sky colour is fine").
6. **Landing on phones:** a large empty gap between each preview and its title, on every entry. Not raised by the
   owner; ask before changing the page's layout.
7. **Carried over:**
   - **Faster loading:** On a Roll, Brick by Brick and Low-Hanging Fruit paint on the spare cores (NOTES.md, "Painting on
     the spare cores"), about 1.5 s on the laptop from 2.4 to 2.8 s. Bread and Butter and Weather the Storm, the
     slowest, are not started;
   - Nip It in the Bud still builds slowly (the owner said "Not now");
   - two draft PRs from Nov 5: #2 "A Little Off the Top" (judged a rehash, QUALITY_BAR section 12) and #1 the
     orchard short-canvas fix (`flowers.ts` `yarrow()` throws on a canvas shorter than its bands);
   - Low-Hanging Fruit's round length (30 to 43 s since the real-time walk; the owner has not said);
   - the remote branch `river-style-pass-wip`.

   Don't merge, close or delete any of these without asking.

## Conventions

- **Commit subjects:** `Demo Name: what changed, in plain words` ("All demos: …", "Landing: …" for shared work).
- **Git author:** `Nick <nlevichilds@gmail.com>`. End commit messages with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Pushing:** only when the owner asks ("merge and push live"). A push to `master` is a release. First clone the
  commit into a scratch folder and run `npm ci` and `npm run build` there, as Vercel does, and check the exit status
  directly (2026-12-15: `npx vite build` passed and the release failed, because only `npm run build` checks types).
  Then check that the live site changed: Vercel keeps serving the last good build if one fails.
- **The browser suite rewrites `docs/screens/e2e/*.png`.** Restore them (`git checkout -- docs/screens`) unless the
  change is meant to update them.
- **Shared code touches every demo:** `src/shared/*` (intro, bleed, loader), `src/styles/phone.css`, `intro.css`, and
  the per-demo copies of the app shell (`*/app/ui.ts`, `*/main.ts`). The shared gait (`climberGait.ts`) is used by
  four demos. Change shared code opt-in, or verify every demo that uses it.
- **Line endings:** the repo mixes CRLF and LF. Edit files in their own ending, and compare `git diff --stat` with
  `git diff --stat -w --ignore-cr-at-eol` before committing.
- **Screenshots** stay out of the repo (`test-results/` or a scratch folder).
- **Testing on the owner's phone:** a second dev server reachable over Wi-Fi (TESTING.md, "On a real phone"). Stop it
  when done: it serves the development site to anyone on that network.
- **Explaining decisions:** comments explain *why*, with the source when a number comes from data or a measurement
  (for example the iPhone measurements in `phone.css`, the CMU fits in `pickerFigure.ts`).
