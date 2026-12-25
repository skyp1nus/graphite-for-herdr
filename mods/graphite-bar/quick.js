// The quick actions popup (graphite-quick): where it opens and whether it is open. No app calls: quick.test.mjs.
export const MOD = "graphite-quick";
// px at zoom 1: the popup's box, the button's width, the box's top, the bar's right padding, the least left of the box.
export const BOX = { width: 360, height: 420 };
const BUTTON = 34, TOP = 54, PAD = 8, EDGE = 12;

// Under the button, the right edges in line. In window px: `side` what is left of the bar, `bar` its
// width, `end` the width of the group at its right end, which starts with the button.
export function boxAt({ side, bar, end, zoom }) {
  const right = side + bar - end - (PAD - BUTTON) * zoom;
  return { x: Math.round(Math.max(EDGE * zoom, right - BOX.width * zoom)), y: Math.round(TOP * zoom) };
}

// `status`: what `herdr-app status` prints.
export function isUp(status) {
  try { return JSON.stringify(JSON.parse(status).overlays ?? []).includes(MOD); } catch { return false; }
}
