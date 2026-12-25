// The page's words and numbers. Nothing here touches the app: it runs under node (page.test.mjs).
import { tokens, DAY_MS } from "./reduce.js";
import { formatBudget, formatRate, localMidnight, HOUR_MS } from "./pace.js";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const pad = (n) => String(n).padStart(2, "0");
export const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const weekday = (ms) => WEEKDAYS[new Date(ms).getDay()];
export const date = (ms) => { const d = new Date(ms); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const daysApart = (a, b) => Math.round((localMidnight(a) - localMidnight(b)) / DAY_MS);

// "today", "tomorrow", "Thursday"; with `on`, "on Thursday". Over a week away, the date.
export function dayWord(ms, now, on = false) {
  const d = daysApart(ms, now);
  return d === 0 ? "today" : d === 1 ? "tomorrow" : (on ? "on " : "") + (Math.abs(d) < 8 ? weekday(ms) : date(ms));
}
// A day of the past: its weekday while that is clear, else its date.
export const pastDay = (ms, now) => (daysApart(now, ms) < 7 ? weekday(ms) : date(ms));

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// "2 days 23 hours", "5 hours", "2 hours 20 minutes", "40 minutes".
export function long(ms) {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 180) {
    const h = Math.floor(m / 60);
    return [h && count(h, "hour"), (m % 60 || !h) && count(m % 60, "minute")].filter(Boolean).join(" ");
  }
  const h = Math.round(ms / HOUR_MS), d = Math.floor(h / 24);
  return [d && count(d, "day"), h % 24 && count(h % 24, "hour")].filter(Boolean).join(" ");
}
// "23 hours ago", "3 days ago": one unit.
export function ago(ms) {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${count(m, "minute")} ago`;
  const h = Math.round(ms / HOUR_MS);
  return h < 48 ? `${count(h, "hour")} ago` : `${count(Math.round(ms / DAY_MS), "day")} ago`;
}

export const tok = (n) => tokens(n ?? 0).replace("k", "K");
const commas = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const money = (v) => (!(v > 0) ? "" : v >= 9.995 ? `$${commas(v)}` : v < 0.005 ? "under $0.01" : `$${v.toFixed(2)}`);
export const share = (f) => (!(f > 0) ? "" : f < 0.01 ? "under 1%" : `${Math.round(f * 100)}%`);
// A part of the week's limit, in points.
export const points = (v) => (v < 0.5 ? "under 1%" : `${Math.round(v)}%`);
export const perHour = (v) => (!(v > 0) ? "" : v < 0.05 ? "now under 0.1% an hour" : `now ${v < 10 ? v.toFixed(1) : Math.round(v)}% an hour`);
export function change(prev) {
  if (!prev) return "";
  const n = Math.round(Math.abs(prev.change) * 100);
  return n < 1 ? "same as before" : `${prev.change < 0 ? "down" : "up"} ${n}%`;
}

// The page's one sentence and the line under it, for weekModel()'s reading.
export function hero(m, now) {
  if (m.state === "none") return m.reset
    ? { one: `Claude’s week started again ${dayWord(m.reset, now, true)} at ${clock(m.reset)}`, two: "The limits have not been read since. Claude Code saves them when an agent answers." }
    : { one: "The weekly limit has not been read yet", two: "Claude Code tells the limit only to its status line. Set that up once, as this layout's README says, and the limit comes with an agent's next answer." };
  const reset = `${dayWord(m.end, now, true)} at ${clock(m.end)}`;
  if (m.state === "out") return { one: `Claude is out until ${dayWord(m.end, now)} at ${clock(m.end)}`, two: `The weekly limit is used up. It resets in ${long(m.end - now)}.` };
  if (m.stale) return {
    one: `Limits were last read ${ago(now - m.at)}`,
    two: `The forecast from ${pastStamp(m.at, now)} is out of date, so it is hidden. Read the limits again to see where Claude is now.`,
  };
  const over = m.state === "over", budget = m.budget != null ? `${over ? "" : "up to "}${formatBudget(m.budget)}% a day would last` : null;
  const use = m.first ? `The ${formatRate(m.pct)}% so far counts as a whole day’s use` : `You use ${formatRate(m.rate)}% a day`;
  const rate = `${use}${budget ? `, and ${budget}` : ""}.`;
  if (over) return { one: `Claude runs out ${dayWord(m.runsOutAt, now)} at ${clock(m.runsOutAt)}`, two: `${long(m.end - m.runsOutAt)} before the reset ${reset}. ${rate}` };
  if (!(m.pct > 0)) return { one: "Nothing of the weekly limit is used yet", two: `The limit resets ${reset}.` };
  return { one: `Claude is heading for ${Math.round(m.projected)}%`, two: `That is by the reset ${reset}. ${rate}` };
}
// "Wednesday 23:49", "today 14:20".
export const pastStamp = (ms, now) => (daysApart(now, ms) === 0 ? `today ${clock(ms)}` : `${pastDay(ms, now)} ${clock(ms)}`);
export function paceWords(m) {
  const d = Math.round(m.pct - m.even), n = Math.abs(d);
  return n < 1 ? "on even pace" : `${count(n, "point")} ${d > 0 ? "over" : "under"} even pace`;
}
// A session named by its file, "one-sign-in", as words.
export function sessionTitle(s) {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "Untitled session";
  return /^[a-z0-9]+(-[a-z0-9]+)+$/.test(t) ? t[0].toUpperCase() + t.slice(1).replace(/-/g, " ") : t;
}
