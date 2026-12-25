// Where you have been, for Back and Forward: a place is a tab, { space, tab, pane }, or the usage
// page, { page: "usage" }. A tab comes back to the pane left in it. No app calls: history.test.mjs.
const MOST = 100;
// A step runs several commands in turn; what shows between them is not a visit.
const ARRIVE = 700;
export const is = (a, b) => Boolean(a && b) && (a.page ?? null) === (b.page ?? null) && (a.tab ?? null) === (b.tab ?? null);
const open = (place, tabs) => place.page === "usage" || tabs.has(place.tab);

export const create = (saved) => {
  const list = (v) => (Array.isArray(v) ? v.filter((p) => p?.page === "usage" || (p?.space && p.tab)).slice(-MOST) : []);
  return { past: list(saved?.past), here: null, next: [], since: 0 };
};

// What shows now. True when something to keep has changed.
export function follow(h, now, at) {
  if (!now || at - h.since < ARRIVE) return false;
  if (is(h.here, now)) {
    if (!now.pane || h.here.pane === now.pane) return false;
    h.here = { ...h.here, pane: now.pane };
    return true;
  }
  if (h.here) h.past = [...h.past, h.here].slice(-MOST);
  h.here = now;
  h.next = [];
  return true;
}

// The place before (-1) or after (1), or null. `tabs`: the ids of the tabs there are; closed ones are passed over.
const seek = (h, way, tabs) => (way < 0 ? h.past : h.next).findLastIndex((p) => open(p, tabs) && !is(p, h.here));
export const can = (h, tabs) => ({ back: seek(h, -1, tabs) >= 0, ahead: seek(h, 1, tabs) >= 0 });
export function step(h, way, tabs, at) {
  const [from, to] = way < 0 ? ["past", "next"] : ["next", "past"], i = seek(h, way, tabs);
  if (i < 0) return null;
  const place = h[from][i];
  if (h.here) h[to] = [...h[to], h.here].slice(-MOST);
  h[from] = h[from].slice(0, i);
  h.here = place;
  h.since = at;
  return place;
}
