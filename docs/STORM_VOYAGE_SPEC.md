# Weather the Storm: the voyage (spec, approved by the owner 2026-11-23)

A redesign of Weather the Storm's scene. The data, the engine, the panel, the start year and the industry picker stay.
What changes is the picture: the boats leave the harbor and sail a course along the coast, and **how far a boat has
sailed is what it is worth**. Once approved, this replaces the Scene, labels and notes sections of `STORM_SPEC.md`.

**The owner's choices** (2026-11-23, each from offered options, all four the recommended one):
- **Why:** the demo did not meet the bar for readability and ease of understanding. Bad periods looked understated,
  the diversification lesson was not obvious, there was no destination and no comparison of two.
- **Direction:** "The voyage" (over keeping the harbor with a comparison added, or distance as time).
- **The comparison:** your portfolio in one lane, the whole market in the other. (2026-11-27, the owner's choice in
  review: the market is ONE big ship, not a convoy of 49: the convoy crowded into a mass. See "The market's ship".)
  The slider and the picks stay.
- **The course:** a buoy at every doubling, and two harbors as destinations: $100,000 and $1 million.
- **The spread:** the range box (portfolios your size: worst, median, best). (The ghost sails that also showed it were
  removed on 2026-11-28; see "Ghost sails (removed)".)
- **Home port:** the harbor town, with the camera following the boats along the coast.

## The lesson (one sentence)
One boat can race ahead or be driven far back, but a convoy of many keeps close to the market, and most lone boats
finish behind it.

## What the picture must make obvious (from the data, $10,000 put to sea in June 1969, today's dollars)
- **Every** industry, and the market itself, was driven back behind home port at some point (1974, after inflation).
  The market's worst: $4,730, one doubling behind home. Software's worst: $132, more than six doublings behind.
- 27 of the 49 industries lost more than 70% from their best at some point; Coal and Software lost 99%.
- At the end, a single industry can be anywhere from just past home ($10,545) to past the $1 million harbor
  ($4,778,869), and 36 of the 49 finish behind the market ($417,119).
- Ten industries: the worst portfolio still finishes past the $80,000 buoy, and the range narrows around the
  market. Twenty: the worst finishes past the $160,000 buoy, and 56% finish behind the market.

## The course (the picture is the math)
- **Position:** a boat's distance along the course is `d = log2(value / $10,000)` doublings from home port. World x =
  `HOME_X + d × LEAGUE`, one shared scale for every boat in both lanes (`LEAGUE` = 300 world px a doubling, to be
  tuned in geom.ts).
- **Buoys:** one at every doubling ahead of home: $20k, $40k, $80k, $160k, $320k, $640k, $1.28M, $2.56M, $5.12M. Each is
  painted with its amount, small, in ink on a board.
- **Behind home:** the course runs back along the coast too, with a stake on the rocks at every halving: $5,000,
  $2,500, $1,250, $625, $312, $156, $78. Room from 7 doublings behind to 9.5 ahead (the data needs -6.5 to +8.9 over
  every start year: Coal from 2008 to March 2020, and Tobacco from 1969).
- **The destinations:** the $100,000 harbor at d = 3.32 and the $1 million harbor at d = 6.64, two towns on the coast
  ahead, each with a breakwater and a light.
- **Why doublings:** a 50% fall is always exactly one buoy back, at $20k or at $2M, and a doubling is one buoy forward.
  Said once on the page: "Each buoy is a doubling. A fall of half is one buoy back."
- **Moves:** a boat's position follows the money at every moment (the month's value, eased within the month as now).
  The steepest month of any industry is 0.78 doublings either way. A boat moves forward under sail. It is driven back
  by a headwind gale: hove to, sails backed and reefed, bow into the seas, drifting astern with spray over the bow.
  Never sliding sideways and never sailing backward under full sail.

## The two lanes
- **Your lane (nearer)** and **the market's lane (just behind it)**, both running along the course at the same scale.
  They sit close enough in depth that a boat is the same size in either (no perspective shrink between them). The buoy
  line spans both, so you read both lanes against the same buoys.
- **Your convoy:** your n boats sail in a tight formation centered on your portfolio's position. They pool their catch,
  so the convoy moves as one (buy and hold, equal shares at the start: the convoy's position is the portfolio's
  value). One industry is a lone boat. Each boat keeps its name.
- **The market's ship** (2026-11-27, replacing the market's convoy): one three-masted sailing ship in the far lane, in
  the boats' ink and wash, labeled "The market", with a line of 49 small pennants dressed between its masts (one per
  industry) and the market's flag at the mainmast head, exactly at the market's position on the course. Its size shows
  that it carries all 49 industries, never more money: both lanes start at $10,000 and position stays the only measure
  of value (said on the page: "One ship carries all 49 industries."). It takes the market's weather and the damage
  stages by the market's own fall (torn sails at 20%, the fore and mizzen topmasts down at 50%, as in 1974), is driven
  back hove to as the boats are, and has its own squall. Nothing tows it.
- **Towing:** a boat in your convoy whose own industry is battered (see damage) is taken in tow by its neighbor, a line
  visible between them. So a convoy keeps its wrecks with it: the cause is on screen. A lone boat has no one to tow it.
- **A boat taken out goes home** (2026-11-28, the owner: "can boats that are removed go back to the port instead of
  just off the screen"): it turns for home port and sails back toward it. When home port is in the picture it sails
  into the harbor mouth and passes in behind the breakwater out of sight; when it is not, it sails off the picture's
  left edge, the way home, never ahead or out the far side. Its name goes with it.
- **With 49 industries** your convoy sails level with the market's ship. **With none** (Clear selection) your
  lane is empty until you tick industries.

## Ghost sails (removed)
- **Removed** (2026-11-28, the owner: "i think we have to get rid of the ghost ships"). They needed repair three times:
  stacked into a white cloud, read as something wrong in the water, then needed a caption to say what they were. A
  picture that has to be captioned is not carrying the lesson. The range box alone shows the spread of portfolios your
  size, and its narrowing as industries are added is tested (`tests/storm/voyage.test.ts`). If the narrowing is ever
  missed in the scene, the lighter way back is two small marks on the course for the worst and best of your size.

## Damage (how hard a boat has been hit)
From each boat's own fall from its best (its industry's drawdown), blended continuously, the same at the same month
every time, so scrubbing rebuilds it exactly:
- **Under 20%:** sound, as the boats are now.
- **20% and over:** torn sail, patched. Water shipped.
- **50% and over:** the mast is down: a stump and a jury rig. Listing.
- **80% and over:** decks awash, low in the water, barely making way. In a convoy, under tow.
- **Recovery:** repaired in stages as it climbs back toward its best (new canvas, the mast restepped).
- **No sinking:** no industry went to zero (Coal and Software came back from 1% of their best). The intro already says
  a single company can sink. Lightning still strikes a boat in a month its industry falls 20% or more.

## Waves (2026-11-27, the owner's idea, each choice the recommended option)
"Bigger waves hit boats harder and correspond to stronger market/industry crashes."
- **The lane's sea** runs with that lane's own portfolio's month (Convoy.squall: its monthly fall over SQUALL_FALL): the
  market ship's lane with the market's, your lane with your portfolio's. A month that falls raises a sea of breaking
  waves rolling in against the boats, their height in proportion to the fall; a month that rises brings only a calm,
  following sea and a fair wind. So waves always mean a hit.
- **Each boat's own wave**: in a month its own industry falls, a wave sized by that fall (CourseBoat.fall) strikes it.
  One boat takes its industry's whole blow; ten boats each take their own, some hard and some barely, while the convoy
  moves with the average. The market ship meets the market's own wave.
- **A hit knocks it about**: the boat pitches and rolls hard, green water comes over the bow, spray flies, and it is
  set back, by exactly the month's fall (the course's x is still the money). Damage stays tied to the fall from its
  best, as before; a wave does not add damage of its own.
- **One direction** (2026-11-27, the owner: "shouldn't the current be flowing towards them. the waves dont make sense
  going against the current"): the wind, the sea's drift and swell, and every wave come from the right, flowing toward
  the boats as they sail into it: clouds, rain, chimney smoke and flags all agree. A rising month is calm water, not
  a following sea.
- **A wave comes from the edge** (the owner: "the waves start from right in front of the ships instead of from the
  side of the page"): a boat's wave sets out from the picture's right edge along its own row and travels in, timed on
  the frame's look-ahead (CourseBoat.fallsAhead, Convoy.fallsAhead) to break on the boat as its month is played; its
  pace follows the clock, so at 5x it travels faster.
- **Waves ride on** (2026-11-28, the owner's choice: waves "meant for ships in the back will just pass through ships
  infront of them" and "shouldn't just stop when they hit a boat"). A boat's wave keeps its size (its own industry's
  fall), but every other boat of its row rides it as the crest passes under: lifted as it comes under the bow, the
  bow dropping as it passes astern. It breaks only on its own boat, then rolls on astern at the sea's pace, about
  half as high, lifting the boats behind, and out of the picture's left edge; the ship's waves too. A boat keeps
  six waves at most: the oldest spent one fades out to make room, never popped off the water.
- **Lightning stays** for the worst months (a fall of 20% or more), as before.
- **Lightning leaves a cloud** (2026-11-28, the owner: "the lightning doesnt strike from the clouds it strikes from the
  middle of the sky"). Each strike has its own storm cell: the squall's cloud, gathering over the struck boat for
  0.35 s before the bolt, hanging inside the top of the picture (or lower when more sky shows), in front of the land;
  the bolt leaves its dark base. Then it thins away.
  Revised 2026-11-30 (the owner: still "from the middle of the sky"; bring the clouds in "some time before"): the
  cell always hangs from the top of the picture, a dark deck whose body runs up past the frame, over its boat; it
  gathers over half a second as soon as the month ahead holds a strike (StormFrame.strikesNext), about a second
  before the bolt at 1x, and only while playing.
- **The near rain moves with the land** (2026-11-28, the owner: "rain can also move in reverse direction when scene is
  paused and pressed"). It was drawn in the sky's space, which pans a third as fast, so whenever the camera moved it
  slid back against the hills it falls in front of.
- Scrubbing places the month's sea and each boat settled; reduced motion keeps the sea's height and the boats' state,
  without the breaking motion.

## Weather
- The sky and the sea follow the market's fall from its best, as now. A lane also gets its own squall in a month its
  convoy falls hard: a dark cloud over that stretch of the course, rain from it, a gust that heels the boats under it.
- The wind turns ahead (a headwind) while a convoy is being driven back, and fair behind it while it gains.

## The coast and the home port
- One long coastline behind the lanes, the whole course long, in the demo's late-autumn palette.
- **Home port at d = 0:** the remade town (the Mousehole and Staithes layout as approved), laid out the other way
  round, so the harbor mouth opens to the right toward the course. Its plan is mirrored but its light stays from the
  upper left. The quay, the fishermen and the skipper on the wall stay; you see them when the camera is home.
- **Ahead:** cliffs, coves, fields, the $100,000 harbor (a small fishing town), more coast, the $1 million harbor (a
  larger town with a lighthouse), and a far headland.
- **Behind:** the lee shore, rocky and darker, with surf on the rocks and the halving stakes.
- Every stretch at the collection's finish at 2×: nothing repeated in a row, no tiled cliff.

## The camera
- Frames the comparison: both convoys, with a margin, eased smoothly (never cut). Zooms out as they draw apart (to a
  floor, about 0.55), in again as they close.
- **Room for every name** (2026-11-28, the owner: "the markets label is overtop one of our industries. half the
  industry boats also dont have a label/value. maybe if there isnt enough room now we should scale back the view a bit
  to make more room?"; his choices: the market's name above the masts, and boats spaced by name width). The places in
  your convoy are a name's width apart ON THE SCREEN (about 104 px) at the zoom the convoys' distance apart calls for,
  so the convoy may spread to 1.2 doublings either side of its position, and the camera frames what is actually there
  (your boats with the names under the end ones, the ship's length) with a 0.3 doubling margin. Zooming out alone was
  measured to hide more names, since the boats close up on the screen while the names keep their size.
- Measured after the change at 1440 and 1024 px wide: every name shows for up to 10 boats with the convoys together.
  Still short: a narrow window with the panel open (about 620 px of picture) and the convoys far apart, where a third
  row is too close in depth for names of two lines; and 20 or more boats anywhere. There the hover tag gives each
  boat's name and money.
- Opens on home port, the boats at the harbor mouth, all at $10,000.
- Scrubbing and reduced motion: the framing for that month at once, as everything else.

## Labels (the bottom band, as now; never overlapping at any width)
- **"The market"** sits above the ship's masthead and flag (2026-11-28; under the hull it lay on your back row).
  **"Your portfolio"** stays under your flagship's name.
- **Left, "Your portfolio"** (n industries): its value, and how far out: "3 buoys past home" or "1 buoy behind home".
- **Middle, smaller:** "Portfolios of n industries: from $X to $Y, median $Z" and the share behind the market.
- **Right, "The market as a whole":** its value and its buoys.

## Notes (upper left, by era as now, plus the voyage)
- The storms by name, as now.
- When your portfolio first passes a harbor: "Your portfolio reaches the $100,000 harbor." (the month it does).
- When it is driven behind home: "Driven back behind home: worth $X." Calm and plain, never shaming.
- At the end, by size: "One industry: from $10,545 to $4,778,869. Most finish behind the market."

## Intro and "How this is calculated"
- Intro, how to read it: "How far a boat sails is what it is worth. Each buoy is a doubling. A fall of half is one
  buoy back." Then the comparison: your portfolio against the market's ship.
- Panel: the position formula, the buoys, and the range (the 2,000 portfolios your size it counts).

## Kept as they are
The engine and data, start year, Random portfolio, Choose industries and Clear selection, the timeline, speed and
reduced motion, the boats' painting and their turning views, rain from the clouds, lightning, the fishermen at home.

## Decisions made writing the contracts (2026-11-23)
- **The view is from offshore**, a little above the water, along the coast: the land runs along the back, from the
  horizon to its shoreline, and the two lanes run through the open water in front of it, the whole course long. The
  lanes must be open water behind home too, so home port is seen from the sea: its breakwater and lighthouse face the
  viewer, the mouth opens to the right, and its quay and fishermen lie inside the breakwater (the old foreground quay
  goes). The town keeps its approved layout and painting.
- **Convoys are deep, not long.** A convoy's x is its value, so its boats form rows in depth inside their lane, every
  boat within 0.3 doublings of the convoy's position. The **flagship** sits exactly at the position and flies the
  convoy's flag; the formation is disclosed as illustrative ("the flag marks the value").
- **Boat size by convoy size, the same rule in both lanes** (`boatScale(n)`: 1.1 for a lone boat, 0.48 at 49), not
  the perspective scale, so your convoy of 49 looks exactly like the market's. (Revised 2026-11-26 in review: at one
  size for every count, 49 boats could only pile into an unreadable raft. Within 0.42 doublings of the position. Revised 2026-11-27, the owner: your boats sat too close to tell which industries
  were there; with the market one ship, your convoy may spread to 0.75 doublings, every boat and its name clear.)
- A boat is taken in tow once its mast is down (a fall of 50%).

## Contracts (committed with the spec)
- `src/storm/types.ts`: the frame gains your convoy's position, the market's, the ghosts' positions and each boat's
  damage and tow; the scene API gains the camera's framing.
- `src/storm/scene/geom.ts`: `HOME_X`, `LEAGUE`, the course's ends, the two lanes' y, the buoys, the stakes, the two
  harbors, the coast's stretches; every size a named constant.
- A parts contract for the convoy: `place(intent)`, the settled formation, damage and tow for scrubbing and reduced
  motion.

## Build (the recipe, two builders at a time)
1. **The engine and the app:** doublings, the ghosts' draws, the frame contract, labels, notes, copy, tests.
2. **The coast and the course:** the long coastline, home port turned round, the two harbors, buoys, stakes, the
   lee shore, the camera.
3. **The boats on the course (after 1):** convoys and formation, towing, the damage stages, being driven back,
   ghost sails, per-lane squalls.
Then the coordinator's review (2× crops against the sister demos, frame strips of sailing, being driven back, towing
and recovery, scrubbing) before the owner sees it.

## Risks, said plainly
- **Turning the home port round** is the largest change to approved art. If the mirrored plan does not look right,
  the fallback is to leave the town as it is and paint a second, smaller home harbor that opens to the right.
- **The coast** is a lot of new painting, about four screens long. It needs variety to avoid the cloned look.
- **Performance:** up to 98 boats and 40 ghosts. The market's convoy may need caching as one painted group while it
  holds formation.

## How the risks turned out (2026-12-02)
- **Home port turned round:** done; the town keeps its approved painting, seen from the sea, with its quay repainted
  for that view ("home's quay deck is the approved top-down painting, which reads oddly from the sea").
- **The coast:** painted in tiles along the whole course, with folded ranges, farms, cliffs and two destination
  harbors; the owner asked twice for more detail in the background land.
- **Performance:** the market became one ship (fewer boats to draw), the ghost sails were removed, and the finished
  paintings are drawn from GPU copies. On the owner's integrated GPU (Intel Iris Xe) at 2x it holds about 21 to 27
  fps with about 970 draws a frame; adaptive detail for integrated GPUs is the next step, deferred by the owner ("a
  little later").

## Loading and return visits (2026-12-01)
- The owner asked for a faster load from the landing page. A first visit builds the whole scene behind the loading
  screen (about 8 to 12 s on this laptop): the sea, home port, the coast, the sky, the ship, the boats and their
  turning views, the fishermen. The build's laps are logged in development.
- **Return visits** (the owner's choice, "Cache for return visits", then "Yes, extend it"): every painting above is
  kept in the visitor's own browser, exact pixels, and restored next time (`src/storm/scene/artCache.ts`; NOTES.md has
  how and why). A return visit is ready in about 2.2 s at 2x. Only the waves are painted each visit. The copies come
  back byte-identical, and the settled frames match a fresh paint.

## On a phone (2026-12-01, all demos)
- The canvas runs 120 px or more below the stage, under Safari's floating toolbar; the framing doesn't change.
- The strip under the iPhone's clock takes this scene's top edge (`--edge-top: #dadfdd`, the June 1969 sky). It stays
  pale when the sky darkens in a storm; the owner accepted a flat colour there.
- Play folds the panel away. Known: at 390 px some boat names in the first months run into each other.

## The landing entry (2026-12-02, the owner's choice from four moments)
- The still is the 1974 storm: the market's ship leading twenty boats out of the home port, rain over the harbor, the
  town's windows and the lighthouse lit (`scripts/bake-storm-preview.mjs`, from the real scene).
- The summary: "Owning many industries narrows the range of outcomes, and most single industries end up behind the
  market."
