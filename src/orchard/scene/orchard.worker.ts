/** Paints Low-Hanging Fruit's land, trees and pickers on spare cores (src/shared/paint/ahead.ts). */
import { generateTree } from '../../scene/treeModel';
import { serve } from '../../shared/paint/serve';
import { renderFarmTree } from './farmTree';
import type { Camera } from './layout';
import { paintStands } from './orchard';
import { PICKER_PAINTS } from './pickerArt';
import { buildWorld } from './world';

const on = () => true;
serve({
  ...PICKER_PAINTS,
  model: generateTree,
  stands: (A: number) => paintStands(A),
  world: (cam: Camera) => buildWorld(cam, on),
  tree: (A: number) => renderFarmTree(A, async () => {}, on),
});
