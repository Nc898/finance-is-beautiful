/**
 * A phone's scene runs on below its stage, under the browser's toolbar. Safari on an iPhone draws the page there: on
 * the owner's iPhone (402x874, Safari 27, 2026-12-01) the stage (100svh) stopped 98 css px above the screen's foot,
 * and the page's plain paper showed under the toolbar. The canvas is made taller by the bleed (styles/phone.css sets
 * --bleed-below, 0 on wide screens) and the bleed is added to the scene's bottom inset, so the camera frames exactly
 * what it framed before and the painting simply carries on below. The canvas grows only downward, so every position
 * the scene reports (labels, boats, plates) is where it was.
 */

let probe: HTMLElement | null = null;

/** the bleed below the stage now (css px) */
export function bleedBelow(): number {
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:absolute;left:0;top:0;width:0;visibility:hidden;pointer-events:none;height:var(--bleed-below, 0px)';
    document.body.appendChild(probe);
  }
  return Math.round(probe.offsetHeight);
}

/**
 * Take the loading screen out of the page once it has faded (call when the page is marked ready). Safari on an iPhone
 * colours the strip under the clock from fixed elements near the top of the page, the invisible ones too, and the
 * faded loading screen (fixed, full-screen, paper) stayed in the page: the strip was paper over the scene's sky.
 */
export function stowLoader(): void {
  // (after its fade: 0.7 s, from 0.15 s)
  window.setTimeout(() => {
    const l = document.querySelector<HTMLElement>('.loader');
    if (l) l.style.display = 'none';
  }, 1200);
}

/** a scene's insets, passed on with the bleed added below (the page measures its insets from the stage alone) */
export class Bleed<I extends { bottom: number }> {
  /** the bleed the canvas has now (css px) */
  below = 0;
  private last: I | null = null;

  constructor(private readonly send: (insets: I) => void) {}

  /** the page's insets for the scene */
  readonly insets = (i: I): void => {
    this.last = i;
    this.send({ ...i, bottom: i.bottom + this.below });
  };

  /** read the bleed again (call on a resize, before the scene's): true when it changed, and the scene has its new insets */
  measure(): boolean {
    const b = bleedBelow();
    if (b === this.below) return false;
    this.below = b;
    if (this.last) this.send({ ...this.last, bottom: this.last.bottom + b });
    return true;
  }
}
