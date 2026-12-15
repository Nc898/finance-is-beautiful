/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { LOADER_HTML } from './src/shared/loaderHtml';
import { sourceHash } from './tools/sourceHash.mjs';
import { i18n } from './tools/i18nPlugin';

/**
 * The shared loading screen: a page that wants it puts `<!-- loader: Its Title -->` right after <body>, and the
 * markup and styles of src/shared/loaderHtml.ts are inlined there, so it shows before any script or font loads.
 */
function loaderScreen(): Plugin {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return {
    name: 'loader-screen',
    transformIndexHtml(html) {
      return html.replace(/<!--\s*loader:\s*(.*?)\s*-->/, (_m, title: string) =>
        LOADER_HTML.replace('%LOADER_TITLE%', esc(title)),
      );
    },
  };
}

export default defineConfig(({ mode }) => ({
  // (the languages first: their loader script sits after the loading screen's mark)
  plugins: [i18n(), loaderScreen()],
  // the source's hash, for Weather the Storm's return-visit copies of its paintings (tools/sourceHash.mjs)
  define: {
    __STORM_ART__: JSON.stringify(sourceHash()),
  },
  build: {
    // Vite's hashed files (scripts, styles, fonts) get their own folder so the host can cache them for a year
    // (vercel.json); the hand-named files in public/assets keep normal revalidation, so updating them is safe.
    assetsDir: 'bundle',
    rolldownOptions: {
      input: {
        main: 'index.html',
        about: 'about.html',
        timeToGrow: 'time-to-grow.html',
        againstTheCurrent: 'against-the-current.html',
        nipItInTheBud: 'nip-it-in-the-bud.html',
        onARoll: 'on-a-roll.html',
        brickByBrick: 'brick-by-brick.html',
        lowHangingFruit: 'low-hanging-fruit.html',
        breadAndButter: 'bread-and-butter.html',
        weatherTheStorm: 'weather-the-storm.html',
        // The development harnesses are served by the dev server as they are; a production build leaves them out
        // of the public site unless built with `vite build --mode harness`.
        ...(mode === 'harness'
          ? {
              riverSceneTest: 'river-scene-test.html',
              slice: 'slice.html',
              sceneTest: 'scene-test.html',
              snowSceneTest: 'snow-scene-test.html',
              snowClimberTest: 'snow-climber-test.html',
            }
          : {}),
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
}));
