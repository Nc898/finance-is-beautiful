# The cast

One set of people, shared by every demo that has figures. Asked for by the owner on 2026-12-15: "I think we should
create some more character models of different races/ethinicities to use in current/future demos."

## His choices (2026-12-15)

- **Where:** all demos, now and future.
- **Who:** different ethnicities, women and men, all about the age the figures are now.
- **Who stands on which side:** "lets do different on each visit im sure we can make it load fine". The cast is dealt
  afresh on each visit, so no group is always the one who pays more or saves less.
- **The grocer** in Bread and Butter stays as he is.
- He sees a sheet of the cast before any demo changes.

Before the cast, every figure had one of a few near-identical light skins, brown or grey hair, and read as a man.

## The people

Twelve, a woman and a man from each of six backgrounds (`src/shared/cast/people.ts`). The names are working names for
us; they are not shown on the site.

| | Woman | Man |
|---|---|---|
| Black | Amara: long box braids | Marcus: close-cropped hair, short beard |
| East Asian | Mei: straight black bob | Kenji: short straight black hair |
| South Asian | Priya: long plait over one shoulder | Harjit: turban, full beard |
| Latino | Lucia: loose dark waves | Mateo: dark curls, moustache |
| Middle Eastern | Leila: headscarf | Omar: short dark hair, short beard |
| White | Anna: auburn, in a bun (high when bareheaded, low under a hat) | Tom: short brown hair |

## Rules

- **The same storybook face for everyone.** Small dark dabs for eyes, a soft brow, a small nose, rosy cheeks. People
  differ by skin, hair, beard and small changes of nose and mouth. Nobody gets an exaggerated feature.
- **Clothes come from the job, never from the background.** A picker is dressed as a picker. The only exceptions are the
  headscarf and the turban, which take their side's accent colour, so a side still reads by its colour.
- **A turban is never under a hat.** It takes the place of the job's hat. Hats go over a headscarf. In Weather the Storm
  the smock's hood goes up over either (cut fuller over a turban), with long hair tucked in.
- **Each skin has its own light, shade, blush and lip colour.** The old heads had one skin's blush and shadow written
  into the painting, which turns grey or orange on another.
- **Dealing** (`src/shared/cast/deal.ts`): everyone in a scene is someone different, and the two sides of a comparison
  are from different backgrounds. The deal is fixed while the page is open, so scrubbing still rebuilds the same picture.
  `?cast=<number>` fixes it for tests and the preview bakes.
- **Nobody is cloned.** Brick by Brick has eight of the lender's carters on the road at once, so it takes the whole cast:
  two builders, two bricklayers, eight carters. A house's nth cart always has the same person at it.
- **No names and no "he" or "she" in the demos' copy.** The person changes from visit to visit.

## How it fits the demos

The walking figures (Nip It in the Bud, On a Roll, Brick by Brick, Low-Hanging Fruit, Weather the Storm) were copied from
one another and share one head solid. `src/shared/cast/head.ts` paints any of the twelve on it, at any angle; each demo
then paints its own hat on top and takes the hands' and arms' skin from the person. Against the Current's rowers have the
same head at their own size, seen from the side. The demos' own older heads are gone from the code.

Women have their own build (`src/shared/cast/shape.ts`): narrower shoulders, a waist, fuller hips, slimmer arms and
shins, at the men's height. Each garment is measured once, on the man, and `womansTorso` works out hers from it, with one
number for how loosely that garment hangs (a tied apron shows the waist, a winter jacket or a smock only hints at it).
Limbs are the same paintings drawn narrower, so only torsos are painted again. Always clothed, never exaggerated.

Loading: the head and the bare skin depend on the person, and the torso on whether they are a woman or a man; the other
clothes are painted once for everyone in the same job.
Brick by Brick paints some of each head's sixteen views before the page shows and the rest just after. Weather the Storm
saves the clothes and the people apart, so a return visit with new people still finds the clothes.

Development pages: `cast-test.html` (every head, every side), `cast-figures-test.html` (walking), `cast-outfits-test.html`
(everyone in every job's hat).

Status (2026-12-15): he approved the twelve ("Yes, use them"), saw them in the demos, and asked for them to go live
("Yes, push both", with the river's phone labels).

The women's build was his request the same day ("change the body shape for women"). He asked for it to go live with the Bread and Butter touch-ups and the faster
loading ("Yes, all three").

Known weak points: Priya's plait shows a faint double near its tip at some angles when zoomed in; at some angles the far
forearm is cut in a hard step where it passes behind the body (women and men alike).
