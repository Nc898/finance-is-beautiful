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
- **A turban is never under a hat.** It takes the place of the job's hat. Hats go over a headscarf.
- **Each skin has its own light, shade, blush and lip colour.** The old heads had one skin's blush and shadow written
  into the painting, which turns grey or orange on another.
- **Dealing:** everyone in a scene is someone different, and the two sides of a comparison are from different
  backgrounds. The deal is fixed while the page is open, so scrubbing still rebuilds the same picture. `?cast=<number>`
  fixes it for tests and the preview bakes.

## How it fits the demos

The walking figures (Nip It in the Bud, On a Roll, Brick by Brick, Low-Hanging Fruit, Weather the Storm) were copied from
one another and share one head solid. `src/shared/cast/head.ts` paints any of the twelve on it, at any angle; each demo
then paints its own hat on top and takes the hands' and arms' skin from the person. Against the Current's rowers have a
head of their own, seen only from the side.

Status (2026-12-15): the twelve heads are painted and wait for the owner's approval. Only Low-Hanging Fruit's painter can
dress them so far (`buildPickerSet`'s last argument), and the demo does not use it: its own pickers come out pixel for
pixel as before. `cast-test.html` shows every head from every side, `cast-figures-test.html?sheet` everyone in working
clothes (both development only).
