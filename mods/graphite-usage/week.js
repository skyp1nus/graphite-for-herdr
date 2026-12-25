// The week of the limit as the chart draws it: the reading, the forecast, the lines and where the
// labels go. Nothing here touches the app: it runs under node (page.test.mjs).
import { activeTime, chartForecast, localMidnight, nextLocalMidnight, pace, verdict, WEEK_MS, HOUR_MS } from "./pace.js";
import { clock, dayWord, long, pastDay, pastStamp } from "./words.js";

// A reading older than this is out of date: no forecast is made from it.
export const STALE_MS = 6 * 3_600_000; // as in graphite-side and graphite-bar
// A run-out time is said to 10 minutes, as the sidebar says it.
const STEP = 600_000;
const JITTER = 3 * HOUR_MS;

const lerp = (pts, t) => {
  if (!pts.length) return 0;
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; return b > a ? x + (y - x) * Math.max(0, t - a) / (b - a) : y; }
  }
  return pts[pts.length - 1][1];
};

// The used part up to the reading: [[time, [top of each band, the ones under it included]]]. What
// weekView() adds after its last reading is its guess, so the curve ends at the reading.
function traceOf(w, at, pct) {
  const bands = w.tops.length, out = [];
  let i = 0;
  for (; i < w.times.length && w.times[i] < at; i++) out.push([w.times[i], w.tops.map((b) => b[i])]);
  const end = w.tops.map((b) => lerp(w.times.map((t, k) => [t, b[k]]), at));
  const total = end[bands - 1];
  out.push([at, end.map((v, b) => (total > 0 ? v * pct / total : b === bands - 1 ? pct : 0))]);
  return out;
}

// w: weekView() of Claude. read: graphite-data's reading (`graphite.week`), used while it is newer
// than the collection's. → { state: "none" | "ok" | "tight" | "over" | "out", stale, ... }
export function weekModel(w, read, now, schedule = null) {
  const live = read && read.pct != null && read.at && read.resets > now ? read : null;
  if (live && (!w || w.none || live.resets - w.end > JITTER)) {
    const start = live.resets - WEEK_MS;
    w = { start, end: live.resets, now, at: live.at, pct: live.pct, top: [], times: [start, live.at], tops: [[0, live.pct]], cost: 0, restarts: [] };
  }
  if (!w || w.none || w.end <= now) return { state: "none", reset: w?.stale ?? w?.end ?? null };
  const { start, end } = w;
  let at = Math.min(w.at, now), pct = w.pct;
  const trace = traceOf(w, Math.max(start, at), pct);
  // A rise too big for the time since is an idle session's old reading put back after a reset.
  if (live && live.at > at + 1000 && Math.abs(live.resets - end) < JITTER && live.pct >= pct && live.pct - pct <= 3 + 30 * (live.at - at) / HOUR_MS) {
    const last = trace[trace.length - 1][1];
    trace.push([live.at, last.map((v, b) => (pct > 0 ? v * live.pct / pct : b === last.length - 1 ? live.pct : 0))]);
    at = live.at; pct = live.pct;
  }
  const time = activeTime(end - WEEK_MS, end, undefined, schedule);
  const p = pace(pct, end, now, WEEK_MS, undefined, schedule);
  const { even, projection } = chartForecast(time, pct, now, start, p);
  const out = p.state === "out";
  const stale = !out && now - at > STALE_MS;
  const runsOutAt = p.runsOutAt ? Math.min(end, Math.max(now, Math.round(p.runsOutAt / STEP) * STEP)) : null;
  // When it ran out: the first full reading after the last one that was not.
  let outAt = null;
  if (out) for (const [t, v] of trace) { if (v[v.length - 1] < 99.99) outAt = null; else outAt ??= t; }
  const forecast = out || stale ? null : [[at, pct], ...projection.map(([t, v], i) => (i === projection.length - 1 && runsOutAt ? [runsOutAt, 100] : [Math.max(at, t), v]))];
  const nights = [];
  for (let i = 1; i < even.length; i++) if (even[i][1] === even[i - 1][1] && even[i][0] > even[i - 1][0]) nights.push([even[i - 1][0], even[i][0]]);
  // Points used before a reset inside the week cost money too.
  const spent = pct + (w.restarts ?? []).reduce((a, r) => a + (r[1] ?? 0), 0);
  return {
    state: out ? "out" : verdict(p).level, stale, at, pct, start, end, now, top: w.top, trace, even: time.even(stale ? at : now), line: even, nights, forecast,
    projected: p.projected ?? null, runsOutAt, outAt: out ? outAt ?? at : null, dryFrom: stale ? null : out ? outAt ?? at : runsOutAt,
    rate: out ? null : p.rate * time.dayMs, budget: p.budgetPerDay ?? null, first: time.firstDay(now),
    onePercent: spent >= 5 && w.cost > 0 ? w.cost / spent : null,
  };
}

// What each project has of the week, the biggest first; the rest summed as key null.
// recent: the last hour's rows of the collection, or null when they are old.
export function legend(m, recent) {
  if (m.state === "none") return [];
  const last = m.trace[m.trace.length - 1][1];
  const hour = new Map((recent ?? []).map((r) => [r.p, r.cost60 ?? 0]));
  const rate = (c) => (m.onePercent && c > 0 ? c / m.onePercent : 0);
  const items = last.map((v, b) => ({ key: m.top[b] ?? null, v: v - (b ? last[b - 1] : 0), rate: rate(hour.get(m.top[b]) ?? 0) }));
  const rest = items[items.length - 1];
  if (rest.key === null) rest.rate = rate([...hour].filter(([k]) => !m.top.includes(k)).reduce((a, x) => a + x[1], 0));
  return items.filter((x) => x.v >= 0.5 || x.rate >= 0.05).sort((a, b) => (a.key === null) - (b.key === null) || b.v - a.v);
}

// The chart at an hour of the week: { time, used, bands: [[key, v]], forecast (or "out"), even }.
export function inspect(m, t) {
  const out = { time: t, used: null, bands: [], forecast: null, even: lerp(m.line, t) };
  if (t <= m.at) {
    const at = m.trace[0][1].map((_v, b) => lerp(m.trace.map(([x, v]) => [x, v[b]]), t));
    out.used = at[at.length - 1];
    for (let b = at.length - 1; b >= 0; b--) { const v = at[b] - (b ? at[b - 1] : 0); if (v >= 0.5) out.bands.push([m.top[b] ?? null, v]); }
  } else if (m.dryFrom && t >= m.dryFrom) out.forecast = "out";
  else if (m.forecast) out.forecast = lerp(m.forecast, t);
  return out;
}

// ---------------------------------------------------------------- geometry, px of a w by h plot

export const scales = (m, w, h) => ({ x: (t) => (t - m.start) / (m.end - m.start) * w, y: (v) => h - Math.max(0, Math.min(100, v)) / 100 * h });

// Points a straight line goes through anyway are left out.
export function simplify(pts) {
  const out = [];
  for (const p of pts) {
    while (out.length >= 2) {
      const [a, b] = [out[out.length - 2], out[out.length - 1]];
      const span = p[0] - a[0];
      if (span <= 0 || Math.abs(a[1] + (p[1] - a[1]) * (b[0] - a[0]) / span - b[1]) > 0.1) break;
      out.pop();
    }
    out.push(p);
  }
  return out;
}

export function geometry(m, w, h) {
  const { x, y } = scales(m, w, h);
  const n = m.trace[0][1].length;
  const edge = (b) => m.trace.map(([t, v]) => [x(t), y(b < 0 ? 0 : v[b])]);
  const thick = (b, i) => m.trace[i][1][b] - (b ? m.trace[i][1][b - 1] : 0);
  const bands = [], seams = [];
  for (let b = 0; b < n; b++) {
    if (!m.trace.some((_t, i) => thick(b, i) > 0.2)) { bands.push(null); continue; }
    bands.push([...simplify(edge(b)), ...simplify(edge(b - 1)).reverse()]);
    if (!b) continue;
    // The gap between this band and the ones under it, only where both are there.
    let run = [];
    const flush = () => { if (run.length > 1) seams.push(simplify(run)); run = []; };
    m.trace.forEach(([t, v], i) => { if (thick(b, i) > 0.3 && v[b - 1] > 0.3) run.push([x(t), y(v[b - 1])]); else flush(); });
    flush();
  }
  return { bands, seams, top: simplify(edge(n - 1)), pace: simplify(m.line.map(([t, v]) => [x(t), y(v)])), forecast: m.forecast ? simplify(m.forecast.map(([t, v]) => [x(t), y(v)])) : null };
}

// A text's width before it is drawn: enough to keep labels apart.
export const textW = (s, size) => Math.ceil(s.length * size * 0.55);

// The words on the plot: [{ id, lines, left, top, w, h, right (aligned) }]. A label that has no
// clear place is left out.
export function labels(m, w, h) {
  const { x, y } = scales(m, w, h), out = [], size = 12;
  const put = (id, lines, box) => out.push({ id, lines, ...box });
  // Beside a line at `px`: on its right, or on its left where there is no room.
  const beside = (px, lines, height, top, gap = 12) => {
    const tw = Math.max(...lines.map((l) => textW(l, size)));
    return px + gap + tw <= w ? { left: px + gap, top, w: tw, h: height } : { left: Math.max(0, px - gap - tw), top, w: tw, h: height, right: true };
  };
  if (m.dryFrom) {
    const lines = [`Out from ${dayWord(m.dryFrom, m.now)} ${clock(m.dryFrom)}`, `${long(m.end - m.dryFrom)} without Claude`];
    lines[0] = lines[0].replace("from today ", "from ");
    put("dry", lines, beside(x(m.dryFrom), lines, 34, h - 46));
  }
  if (m.stale) {
    const text = `Not read since ${pastStamp(m.at, m.now).replace("today ", "")}`, a = x(m.at), b = x(m.now), tw = textW(text, size);
    if (b - a >= 84) put("gap", [text], { left: a + 10, top: h - 12 - (tw > b - a - 20 ? 32 : 16), w: b - a - 20, h: tw > b - a - 20 ? 32 : 16, wrap: true });
    else put("gap", [text], { left: Math.max(0, Math.min(b + 10, w - tw)), top: h - 28, w: tw, h: 16 });
    put("now", ["Now"], beside(b, ["Now"], 16, 12, 10));
  }
  if (m.forecast && !m.dryFrom) {
    const text = `Heading for ${Math.round(m.projected)}%`, yy = y(m.forecast[m.forecast.length - 1][1]), tw = textW(text, size);
    put("heading", [text], { left: w - tw, top: yy >= 30 ? yy - 24 : yy + 10, w: tw, h: 16, right: true });
  }
  // "Even pace" sits by its dashed line, clear of everything else drawn.
  const even = m.line.map(([t, v]) => [x(t), y(v)]), used = m.trace.map(([t, v]) => [x(t), y(v[v.length - 1])]);
  const fc = m.forecast?.map(([t, v]) => [x(t), y(v)]);
  const tw = textW("Even pace", size), ax = x(m.at);
  const clear = (l, t) => {
    if (l < 0 || l + tw > w || t < 0 || t + 16 > h) return false;
    if (out.some((o) => l < o.left + o.w + 6 && o.left < l + tw + 6 && t < o.top + o.h + 4 && o.top < t + 20)) return false;
    for (let px = l; px <= l + tw; px += 4) {
      const e = lerp(even, px);
      if (e > t - 4 && e < t + 18) return false;
      if (px <= ax + 6 && t + 18 > lerp(used, px)) return false;
      if (fc && px > ax) { const f = lerp(fc, px); if (f > t - 4 && f < t + 20 && (!m.dryFrom || px <= x(m.dryFrom) + 6)) return false; }
    }
    return true;
  };
  for (const f of [0.83, 0.76, 0.69, 0.9, 0.62, 0.55, 0.48, 0.41, 0.34, 0.27, 0.2, 0.13, 0.06]) {
    const l = f * w, under = lerp(even, l) + 22, over = lerp(even, l + tw) - 24;
    const t = clear(l, under) ? under : clear(l, over) ? over : null;
    if (t !== null) { put("even", ["Even pace"], { left: l, top: t, w: tw, h: 16 }); break; }
  }
  return out;
}

// The day names under the plot: { left, text }, and the reset at the right end.
export function days(m, w) {
  const { x } = scales(m, w, 1), out = [];
  const reset = `Reset, ${pastName(m.end)} ${clock(m.end)}`, room = w - textW(reset, 11) - 12;
  let from = -Infinity;
  for (let d = localMidnight(m.start); d < m.end; d = nextLocalMidnight(d)) {
    const left = Math.max(0, x(Math.max(d, m.start)));
    // Not a first day cut so short that the next name would run into it.
    if (left - from < 30 || left + 26 > room || x(nextLocalMidnight(d)) - left < 30) continue;
    out.push({ left, text: pastName(d + 12 * HOUR_MS) });
    from = left;
  }
  return { names: out, reset };
}
const pastName = (ms) => pastDay(ms, ms).slice(0, 3);
