// Finding and ranking, without anything of the app: match.test.mjs runs it under node.
// An item is { title, words }. How well a query finds it is a tier, best first:
//   5 the title starts with it      4 every word of it starts a word of the title
//   3 it is inside the title        2 its words start words of the title or of `words`
//   1 its words are inside them     0 its letters are in the title in order
// and inside a tier the score of Herdr's own palette (Apache-2.0, changed, see NOTICE): word starts and runs of letters count more.

const WORDY = /[\p{L}\p{N}]/u;
export const fold = (s) => String(s ?? "").toLowerCase().replace(/[’ʼ`]/g, "'").replace(/ё/g, "е");
const starts = (text, i) => i === 0 || !WORDY.test(text[i - 1]);

// `word` at the start of some word of the text.
function opens(text, word) {
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) if (starts(text, i)) return true;
  return false;
}

// The letters of `q` in order: { score, strays } or null. A stray is a letter that neither starts a
// word nor follows the one before it.
export function letters(q, text) {
  let score = 0, strays = 0, at = 0, streak = 0, first = true;
  for (const ch of q) {
    const i = text.indexOf(ch, at);
    if (i < 0) return null;
    streak = i === at && !first ? streak + 1 : 0;
    score += 1 + (starts(text, i) ? 6 : 0) + streak * 3 - Math.min(i - at, 6) * 0.3;
    if (!streak && !starts(text, i)) strays++;
    at = i + ch.length;
    first = false;
  }
  return { score: score - text.length * 0.02, strays };
}

export function match(query, item) {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return { tier: 0, score: 0 };
  const whole = terms.join(" "), tight = terms.join(""), title = fold(item.title);
  const got = letters(tight, title), score = got?.score ?? 0;
  if (title.startsWith(whole)) return { tier: 5, score };
  if (terms.every((t) => opens(title, t))) return { tier: 4, score };
  if (terms.every((t) => title.includes(t))) return { tier: 3, score };
  const all = `${title} ${fold(item.words)}`;
  if (terms.every((t) => opens(all, t))) return { tier: 2, score: 0 };
  if (terms.every((t) => t.length > 2 && all.includes(t))) return { tier: 1, score: 0 };
  // Letters strewn over a long title are chance, not a match.
  return got && got.strays < 2 ? { tier: 0, score } : null;
}

// The same keys in the other layout: Ukrainian (and the few Russian ones) and English.
const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const UK = "йцукенгшщзхїфівапролджєячсмитьбю'";
const RU = "йцукенгшщзхъфывапролджэячсмитьбюё";
const table = (from, to) => new Map([...from].map((ch, i) => [ch, [...to][i]]));
const TO_UK = table(EN, UK), TO_EN = new Map([...table(RU, EN), ...table(UK, EN), ["ґ", "\\"]]);
TO_EN.delete("'");
export function otherLayout(query) {
  const q = String(query ?? "").toLowerCase(), to = /[а-яіїєґё]/.test(q) ? TO_EN : TO_UK;
  const out = [...q].map((ch) => to.get(ch) ?? ch).join("");
  return out === q ? null : out;
}

// Every item the query finds, best first: { item, tier, score }. `item.pri` goes before the rest
// of its tier; equal ones keep the order they came in. What only the other keyboard layout finds
// counts in full when nothing else is found, and comes after the rest when something is.
export function find(query, items) {
  const got = items.map((item) => match(query, item));
  const other = otherLayout(query), sure = got.some((m) => m && m.tier > 0);
  if (other && (!sure || query.trim().length > 2)) items.forEach((item, i) => {
    if (got[i]?.tier > 0) return;
    const m = match(other, item);
    if (m && m.tier > (sure ? 2 : 0)) got[i] = sure ? { tier: 1, score: 0 } : m;
  });
  return items.map((item, i) => got[i] && { item, i, ...got[i] }).filter(Boolean)
    .sort((a, b) => b.tier - a.tier || (b.item.pri ?? 0) - (a.item.pri ?? 0) || Math.round(b.score - a.score) || a.i - b.i);
}

// How strong a group's best row is, to put the group that has what was typed first. Groups of the
// same strength keep their order. `under`: a group this one never goes before (a space by its name
// before the agents in it); `last`: always at the end; `most`: how many rows at most.
const STRENGTH = [1, 2, 2, 3, 4, 4];
export function groupsBy(query, groups) {
  const found = groups.map((g, i) => ({ ...g, i, rows: find(query, g.items).slice(0, g.most ?? Infinity) })).filter((g) => g.rows.length);
  const own = (g) => STRENGTH[g.rows[0].tier];
  const strength = (g) => { const top = found.find((x) => x.name === g.under); return g.last ? 0 : top ? Math.min(own(g), own(top)) : own(g); };
  return found.sort((a, b) => strength(b) - strength(a) || a.i - b.i);
}
