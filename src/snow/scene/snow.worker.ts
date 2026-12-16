/** Paints On a Roll's land and climbers on spare cores (src/shared/paint/ahead.ts). */
import { serve } from '../../shared/paint/serve';
import type { Camera } from './geom';
import { CLIMBER_PAINTS } from './climberArt';
import { buildWorld } from './world';

serve({ ...CLIMBER_PAINTS, world: (cam: Camera) => buildWorld(cam, () => true) });
