/** Paints Brick by Brick's land, blossom tree, houses and crew on spare cores (src/shared/paint/ahead.ts). */
import { serve } from '../../shared/paint/serve';
import { CREW_PAINTS } from './crewArt';
import { paintHouse } from './houseView';
import type { Camera } from './layout';
import { TREE, renderSpringTree } from './springArt';
import { buildWorld } from './world';

const on = () => true;
serve({
  ...CREW_PAINTS,
  house: paintHouse,
  world: (cam: Camera) => buildWorld(cam, on),
  tree: (A: number, sd: number) => renderSpringTree(TREE, A, sd, async () => {}, on),
});
