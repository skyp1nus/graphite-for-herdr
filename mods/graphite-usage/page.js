// What the page shows under the week: the collection made small, and its rows, bars and calendar.
// Nothing here touches the app: it runs under node (page.test.mjs).
import { burning, DAY_MS, prepare, rangeView, RANGES, shiftDay, weekView, yearView } from "./reduce.js";
import { pastDay, date, clock, weekday, tok, MONTHS } from "./words.js";

export { RANGES };
export const SNAPSHOT_V = 1;
// The projects that spent in the last hour: more than any week has colors for.
const RECENT_MOST = 24;

// The collector's document as the page's snapshot. rest(): a pause between the steps, so one long
// step does not hold up the other mods.
export async function reduce(doc, now, rules, prices, rest = async () => {}) {
  const data = prepare([{ machine: null, doc }], now, rules, prices);
  await rest();
  const week = weekView(data, now, "claude");
  // The colors go to the projects that used the week's limit first, then to the biggest ones.
  const claims = week.none ? week.top : week.pts.filter(([, v]) => v >= 1).slice(0, 4).map(([k]) => k);
  const ranges = {};
  for (const r of RANGES) { ranges[r.id] = rangeView(data, r.id, null, now, claims); await rest(); }
  const recent = data.hasRecent ? burning(data.recent, RECENT_MOST, ["claude"]).claude.rows : null;
  const year = yearView(data, now);
  const used = new Set([...claims, ...(week.top ?? []), ...(recent ?? []).map((r) => r.p)]);
  for (const r of Object.values(ranges)) { for (const p of r.projects) used.add(p.key); for (const s of r.biggest) used.add(s.p); }
  const projects = {};
  for (const k of used) if (data.projects[k]) projects[k] = data.projects[k];
  return { v: SNAPSHOT_V, at: now, week, claims, ranges, year, projects, recent };
}

// A snapshot this page kept, or agent-usage's (its version 6) in the same shape. → null: neither.
export function adopt(s) {
  if (!s?.ranges?.week || !s.year) return null;
  if (s.v === SNAPSHOT_V && s.week) return s;
  if (s.v !== 6 || !s.weeks?.claude) return null;
  return { v: SNAPSHOT_V, at: s.at, week: s.weeks.claude, claims: s.claims ?? [], ranges: s.ranges, year: s.year, projects: s.projects ?? {}, recent: s.recent?.claude?.rows ?? null, borrowed: true };
}

// Every project once, in the order they take colors and made-up letters.
export function order(snap) {
  const keys = new Set(snap.claims);
  for (const id of ["week", "all", "month", "day"]) for (const p of snap.ranges[id]?.projects ?? []) keys.add(p.key);
  for (const k of snap.week.top ?? []) keys.add(k);
  for (const r of Object.values(snap.ranges)) for (const s of r.biggest) keys.add(s.p);
  return [...keys];
}

// ---------------------------------------------------------------- the bars

// Lines at round amounts for bars as high as `most` in `room` px: { px (of one token), lines }.
export function scale(most, room = 192) {
  const full = room / 1.0667;
  if (!(most > 0)) return { px: 0, lines: [] };
  const unit = 10 ** Math.floor(Math.log10(most) - 1);
  for (const step of [1, 2, 2.5, 5, 10, 20, 25, 50, 100].map((k) => k * unit)) {
    const n = Math.max(1, Math.ceil(most / step / 1.0667 - 1e-9));
    if (n <= 3) return { px: full / (n * step), lines: Array.from({ length: n }, (_v, i) => (i + 1) * step) };
  }
}

// One bar, the top part first: [{ seg, h }], 2 px between the parts. Parts too thin to see are left out.
export function stack(bar, px) {
  const out = [];
  for (let s = bar.segs.length - 1; s >= 0; s--) {
    const h = bar.segs[s] * px;
    if (h >= 0.3) out.push({ seg: s, h: Math.max(out.length ? 2 : 3, h - (out.length ? 2 : 0)) });
  }
  return out;
}

const spanTo = (at, days) => { const a = new Date(at), b = new Date(shiftDay(at, days)); return a.getMonth() === b.getMonth() ? `${a.getDate()} to ${b.getDate()} ${MONTHS[b.getMonth()]}` : `${date(a)} to ${date(b)}`; };
export function barName(rv, i) {
  const at = rv.bars[i].at;
  return rv.unit === "hour" ? `${weekday(at)}, ${clock(at)}` : rv.unit === "week" ? spanTo(at, 6) : `${weekday(at)} ${date(at)}`;
}
// The names under the bars, as many as fit `col` px apart; the last bar always has one.
export function barTicks(rv, col) {
  const n = rv.bars.length, name = (at) => (rv.unit === "hour" ? clock(at) : n <= 7 ? weekday(at).slice(0, 3) : `${new Date(at).getDate()} ${MONTHS[new Date(at).getMonth()].slice(0, 3)}`);
  const every = Math.max(1, Math.ceil((rv.unit === "hour" ? 56 : n <= 7 ? 26 : 44) / col));
  return rv.bars.map((b, i) => ((n - 1 - i) % every === 0 ? name(b.at) : ""));
}

// ---------------------------------------------------------------- the lists

export function projectRows(rv, projects, most, open = false) {
  const list = rv.projects.filter((p) => p.T > 0 || p.cost > 0);
  const seen = new Map();
  for (const p of list) { const n = projects[p.key]?.name; seen.set(n, (seen.get(n) ?? 0) + 1); }
  const row = (p) => ({ key: p.key, T: p.T, cost: p.cost, share: p.share, mark: seen.get(projects[p.key]?.name) > 1 ? projects[p.key]?.dim || projects[p.key]?.parent || "" : "" });
  // One left over is shown as itself, not as "1 more".
  const folds = list.length > most + 1, rows = list.slice(0, folds && !open ? most : list.length).map(row), more = list.slice(rows.length);
  return { rows, folds, more: more.length ? { n: more.length, T: more.reduce((a, p) => a + p.T, 0), cost: more.reduce((a, p) => a + p.cost, 0), share: more.reduce((a, p) => a + (p.share ?? 0), 0) } : null };
}
export const sessionRows = (rv, now, most = 4) => rv.biggest.slice(0, most).map((s, i) => ({ n: i + 1, key: s.p, title: s.title, day: pastDay(s.last, now), tok: s.tok, cost: s.cost }));

export function modelRows(rv, most = 5) {
  const list = [...(rv.claude ?? []), ...(rv.other ?? [])].sort((a, b) => b.T - a.T);
  const main = list.filter((m) => m.share >= 0.01).slice(0, most), rest = list.slice(main.length);
  return { rows: rest.length === 1 ? [...main, ...rest] : main, more: rest.length > 1 ? { n: rest.length, share: rest.reduce((a, m) => a + m.share, 0), small: rest.every((m) => m.share < 0.01) } : null };
}
export const tokenWords = ([input, output, write, read]) => `${tok(read)} cache read, ${tok(write)} cache write, ${tok(output)} output, ${tok(input)} input`;

// The calendar from the week of the first use, Monday first: columns of { step (0..5, null: outside), name }.
// Weeks that do not fit `most` columns are left out, the oldest first.
export function heat(year, most) {
  const { days } = year.records;
  if (!days) return [];
  const today = Math.round((year.today - year.first) / DAY_MS), from = today - days + 1;
  const last = Math.floor(today / 7), first = Math.max(Math.floor(from / 7), last - most + 1);
  return Array.from({ length: last - first + 1 }, (_c, c) => Array.from({ length: 7 }, (_r, r) => {
    const i = (first + c) * 7 + r;
    if (i < from || i > today) return { step: null, name: "" };
    const v = year.vals[i];
    const say = !v ? "no use" : v[0] > 0 ? tok(v[0]) : v[2] ? `${v[2]} messages` : "";
    return { step: Math.max(0, year.steps[i]), name: [date(shiftDay(year.first, i)), say].filter(Boolean).join(", ") };
  }));
}
