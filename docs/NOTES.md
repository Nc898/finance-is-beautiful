# Time to Grow — working notes

## Environment & orchestration
- Coordinator: Opus 5.5 (`claude-opus-5-5`, stated in coordinator system prompt).
- Workers: Agent tool `model: "sonnet"`. Verified by a probe subagent that reported `claude-sonnet-5-5` from its own system prompt.
- Toolchain: Node 24.13, npm 11.8, Vite 8.3 (Rolldown — note `build.rolldownOptions`), Vitest 5.0, TypeScript 7.0, Playwright 1.63 (npx).
- Plugins/skills inspected: `frontend-design` (installed, used for art/type direction), `design:accessibility-review` (installed). Playwright MCP plugin is not enabled; Playwright CLI + the built-in browser pane cover browser testing, so no install needed. Deque Axe plugin optional — `@axe-core/playwright` npm package used instead.

## Sources
- Investor.gov compound interest calculator (SEC) — monthly contributions, annual rate, compounding frequency: https://www.investor.gov/financial-tools-calculators/calculators/compound-interest-calculator
- Future value of an ordinary annuity (end-of-period payments), FV = PMT·((1+i)^n − 1)/i: https://math.libretexts.org/Courses/Las_Positas_College/Math_for_Liberal_Arts/08:_Consumer_Mathematics/8.04:_Annuities , https://ecampusontario.pressbooks.pub/businessmathtextbook/chapter/11-2-future-value-of-annuities/
- Decision: the brief specifies an *effective* annual return, so monthly rate = (1+r)^(1/12) − 1 (not r/12). Investor.gov uses a nominal rate ÷ compounding periods; we document the difference.
- Canvas 2D (`globalCompositeOperation`, `OffscreenCanvas`/offscreen `<canvas>`, `drawImage`): MDN Canvas API docs.

## Default case, independently computed (closed form)
- i = 1.06^(1/12) − 1 ≈ 0.0048675506
- A: n = 480 → FV ≈ $381,5xx, contributed $96,000
- B: n = 360 → FV ≈ $194,9xx, contributed $72,000
- Difference ≈ $186,6xx, of which $24,000 is extra contributions.

## Reference analysis → visual language
1. Painterly green canopy: dab-built texture, upper-right light, modeled bark (tan light / dark shadow), root flare, ground shadow.
2. Pencil tree: asymmetry, heavy gnarled trunk, foliage masses with dark undersides, branches through gaps, hatched ground.
3. Ink tree: fine leaf marks at cluster edges, highlight line along branches, forked trunk.
4. Warm watercolor: translucent gold/orange/coral washes, paper-white holes, branches peeking, splatter.
5. Multicolor: restrained sky-blue/coral specks, green ground wash.
6. Layered green: tiered clumps (light yellow-green tops, deep green undersides), Y-forks into each clump.

Synthesis: ink-drawn skeleton (outline + brown wash + highlight + hatching) under tiered translucent watercolor clumps with broken dab edges and paper gaps; warm accents in a minority of clumps; rare sky-blue specks; soft ground wash with a faint cut-away soil band for roots.

## Design tokens
- Paper `#FBF6EA`, paper shade `#EFE5CF`, sepia ink `#2F2A22`, muted ink `#6B6152`
- Fresh green `#7DB343`, emerald `#1E7F5C`, golden `#F0B429`, coral `#EC7357`, sky `#4A9AD4`, bark `#6B4A2F`
- Type: Libre Caslon Display (title only), Libre Caslon Text italic (captions, specimen labels), Figtree Variable (UI, tabular numerals). Self-hosted via @fontsource.
- Tree identity never by color alone: letter + label text ("A · planted at 25") + marker shape.
- Signature: botanical-plate captions (specimen labels with leader lines) and the age timeline drawn as a plate scale bar beneath the ground.

## Tree mapping (trust)
- Shared scale S = max(final balance A, final balance B, $25,000), computed once per input set; animated smoothly when inputs change, constant during playback.
- maturity = clamp(√(balance / S), 0, 1). Tree linear size ∝ maturity ⇒ illustrated area ∝ balance. Monotonic, identical for both trees. Disclosed as illustrative, not a literal dollar scale.

## Decisions log
- Canvas 2D single scene canvas + DOM overlay for labels/controls (crisp accessible text). Expensive watercolor clump sprites pre-rendered once into offscreen canvases; per frame only skeleton paths + drawImage.
- Vanilla TypeScript, no UI framework: UI is small; the scene loop is the hard part.
- Slice review 1 (art director): mechanics PASS (determinism, backward scrub), art FAIL — branch-anchored foliage made young trees look damaged (bare pole) and the mature crown tiered/conifer-like. Redirected to a crown-space foliage model (clumps in normalized dome coordinates, envelope a function of maturity only), layer order back-masses → skeleton → mid → front-lit so limbs show through gaps, crown-scale light modeling, clean (non-multiplied) warm glazes, dry-brush broken ink contours, static background layer, baked sprite atlas.
- UI worker started in parallel with the art rework: the scene contract is stable and the UI is independent of art internals.
- Phase 2 / polish reviews: removed interior crown holes after they exposed torn-looking limb stubs (P1); thickened mature trunk and lifted crown edge to expose the Y-fork (P2); roots reduced to a delicate cut-away (P3); seedling roots strictly below ground (P4); loupe retargeted to the fork (P5).
- Layout: stable scene insets (caption band + label band) so the camera never jumps; world band tightened to 615/−80 so a mature tree is ≥ 270 px at 1280×720.
- Final pass: each tree's contributed/modeled-growth split is live from planting (fills the reserved band on mobile and shows growth overtaking contributions); ResizeObserver work coalesced into one rAF pass.

# The collection: shared decisions (2026-11 to 12)

## Canvases and the GPU (`src/storm/scene/cpu.ts`, Weather the Storm)
- `makeCanvas`: a canvas the CPU can read (`willReadFrequently`), for paintings that are read back (paper grain, the
  shore mask). `makeDrawCanvas`: a GPU canvas, for anything drawn every frame. `toGpu` / `partToGpu`: a GPU copy of a
  finished painting. A CPU canvas drawn into the page is uploaded to the GPU at every draw: at 2x the sky, waves, sea
  marks and veil came to about 12 million pixels a frame that way, and the page ran at 23 fps.
- Never paint a cache and draw it in the same frame (each one stalls the GPU). Measure on the integrated Intel GPU
  (TESTING.md).

## The return-visit cache (`src/storm/scene/artCache.ts`)
- IndexedDB `fib-storm-art`, one store `art`, read once per page (`getAll`). Each copy is the canvases' exact pixels,
  gzipped (`CompressionStream`), with the plain data painted alongside them. The round trip `getImageData` →
  `putImageData` returns the same bytes, transparent pixels included.
- Keyed by `artKey(name, size)` and by a hash of every file under `src` (`tools/sourceHash.mjs`, injected by
  `vite.config.ts` as `__STORM_ART__`): any code change paints fresh, and old copies are cleared. Off in development
  unless `localStorage['storm-art-cache'] = '1'`.
- `keepValue` / `restoreValue` / `paintedOnce` keep any value made of numbers, strings, arrays, plain objects and
  canvases (a sprite set, a boat), keeping shared parts shared; a canvas that lived on the GPU is put back there.
  Copies are written after the page shows, in idle time, a band at a time: compressing a whole 26 MB canvas at once
  dropped frames.
- **What a cache must also restore** (each was a real bug, found by comparing frames):
  - painting's side effects: painting a town also registered its chimneys for smoke (`HARBOR_LIFE`), and painting a
    breakwater set its lighthouse's position (now worked out from the harbor's shape, `headLight`);
  - restoring everything at once: restoring is async, so a restore that interleaved with the background painting of
    other boats waited half a second behind it.
- **Not cached:** the waves. They live on the GPU, and reading some thirty of them back to keep them dropped a frame
  now and then on the first visit, for 0.1 s saved.
- **Testing traps:** in development, a page that imports a module the scene also imports can get a second copy of it
  after an edit (Vite's timestamps): restart the server, or test in the storm page itself. `__STORM_ART__` exists only
  in pages Vite transforms.

## Phones (`src/shared/bleed.ts`, `src/styles/phone.css`, every demo's `main.ts`)
- `--bleed-below` (phones held upright: `max(120px, 100lvh - 100svh + 80px)`) makes `#scene` taller than the stage.
  `Bleed` adds it to the scene's bottom inset, so the camera frames exactly what it did, and the canvas grows only
  downward, so every position the scene reports is unchanged.
- `--edge-top`, in each demo's stylesheet, is the page background on a phone: Safari fills the strip under the clock
  with it. Sampled from each scene's top edge at the start.
- `stowLoader()` takes the faded loading screen out of the page (Safari coloured the strip from it).
- `.stage` clips at its sides (`overflow-x: clip`) and opens below (`overflow-y: visible`); `body` doesn't scroll.

## Reduced motion and rebuilds (`onRebuilt`)
- Under reduced motion the loops of Against the Current, Nip It in the Bud, On a Roll, Brick by Brick,
  Low-Hanging Fruit, Bread and Butter and Weather the Storm draw only on a change. A scene rebuild that lands later
  (new size, new insets) moved every anchor, but the labels kept the old places. Each scene now calls `onRebuilt`
  when a rebuild is in place, and each page invalidates its loop.

## Landing and intro
- `heroGeometry(w, h, dpr, clear)`: the grove's crowns sit at 37% of the hero, or below the subtitle when the text
  reaches lower (phones). The hero lays out again once the web fonts are in.
- The intro focuses its button without scrolling, and the card starts at its top; its height follows `100dvh`.

## Scene builds (`src/shared/yieldTask.ts`, `src/shared/settledLayout.ts`, 2026-11-13)
- Every demo's build yields with `yieldTask()` (`scheduler.yield()`, or a MessageChannel task), never
  `setTimeout(r, 0)`: nested zero timeouts are clamped to 4 ms, which left 0.6 to 0.75 s of idle time in each of the
  slower builds.
- Bread and Butter and Weather the Storm start their build after `settledLayout()` (the web fonts in, then a frame), so
  the insets the labels set are final and the scene is painted once. A build started earlier was thrown away when the
  labels grew a few pixels (1.5 s in Bread and Butter). The other demos don't wait yet.
- What the first frame doesn't need is painted after the page shows (the grocer's extra head views, the fishermen's
  in-between views and hoods, the coast's far tiles in idle time).

## Painting on the spare cores (`src/shared/paint`, 2026-12-15)
- On a Roll, Brick by Brick and Low-Hanging Fruit hand paintings that stand on their own (the landscape, the trees,
  each view of each person) to web workers while the page paints the rest. `ahead.ts` is the page's side and
  `serve.ts` the worker's; each demo has a small `*.worker.ts` naming what it can paint. Without workers, or with one
  that fails, the page paints everything itself, as before.
- A painting given to a worker must depend on its arguments alone (plain values, its own seeded `Rand`).
- **Time a demo before and after moving its landscape.** A worker paints in ordinary memory, where big soft washes
  and thousands of stamps cost several times what they cost on the graphics card. Moving the landscapes of Against the
  Current (its clouds) and Nip It in the Bud (its leaves and grass) made both slower, and Time to Grow gained nothing,
  so those three still paint on the page. (Moving only their people was not tried.)
- `scheduler.yield()` carries on before messages are read, so workers stood idle until the page was done. While they
  paint, `yieldTask()` queues with the messages instead (`letMessagesIn`).
- A worker's canvas smooths edges a shade differently (under 0.2% of the picture's pixels, edges only).
- A page that is less busy shows up races: Brick by Brick measured its labels' band before the labels had their width
  and cut them off at the bottom. The band and the width now settle together (`applyInsets`), before anything is painted.

## Time to Grow's ground (2026-11-13, the owner: "add more detail in the watercolor (ground, grass,...)")
- The meadow was brought up to the newer demos' finish: grass clumps and flowers, soil strata and stones in the
  cut-away, a far meadow and hedge, a weathered fence, painterly grass blades, and a broken turf edge with clods and
  rootlets (`4de1f97`, `3a3704c`).
