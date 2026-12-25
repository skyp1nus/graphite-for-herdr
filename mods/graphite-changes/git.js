// What git is asked, and what its answers mean. Nothing here touches the app, so node runs it:
// git.test.mjs holds it against what a real git prints. parseStatus is changed from Herdr Power Tools (Apache-2.0), see NOTICE.

// A read writes nothing under .git (no index refresh, no lock, no fsmonitor cookie): the panel
// watches that folder, and a read that wrote there would start the next one.
export const READ = ["--no-optional-locks", "--literal-pathspecs",
  "-c", "core.fsmonitor=false", "-c", "core.quotepath=off", "-c", "diff.autoRefreshIndex=false", "-c", "diff.relative=false"];
const PLAIN = ["--no-ext-diff", "--no-textconv", "--submodule=short"];

// A repository without a commit is compared with the empty tree, whose ID every git knows.
export const EMPTY_TREE = {
  sha1: "4b825dc642cb6eb9a060e54bf8d69288fbee4904",
  sha256: "6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321",
};

// `all`: every untracked file by name, else an untracked folder is one entry.
export const statusArgs = (all = true) => ["status", "--porcelain=v2", "--branch", "--no-ahead-behind", "-z", "--no-renames",
  `--untracked-files=${all ? "all" : "normal"}`];

// { branch (null: detached), oid (null: no commit yet), upstream, conflicts: Map(path -> "UU"),
// untracked: [path], tracked: [{ path, mark, module }], count: files that differ from HEAD }
export function parseStatus(text) {
  const out = { branch: null, oid: null, upstream: null, conflicts: new Map(), untracked: [], tracked: [], count: 0 };
  const seen = new Set();
  for (const entry of text.split("\0")) {
    if (!entry) continue;
    if (entry.startsWith("# ")) {
      const [, key, ...rest] = entry.split(" "), value = rest.join(" ");
      if (key === "branch.oid") out.oid = value === "(initial)" ? null : value;
      else if (key === "branch.head") out.branch = value === "(detached)" ? null : value;
      else if (key === "branch.upstream") out.upstream = value;
      continue;
    }
    const kind = entry[0];
    let path = null;
    if (kind === "?") { path = entry.slice(2); out.untracked.push(path); }
    else if (kind === "u") { path = entry.split(" ").slice(10).join(" "); out.conflicts.set(path, entry.slice(2, 4)); }
    else if (kind === "1") {
      const f = entry.split(" "), [x, y] = f[1];
      path = f.slice(8).join(" ");
      out.tracked.push({ path, mark: x === "D" || y === "D" ? "D" : x === "A" ? "A" : "M", module: f[2][0] === "S" });
    }
    if (path) seen.add(path);
  }
  out.count = seen.size;
  return out;
}

// Every tracked file between `from` and the working tree (or the commit `to`), with its counts.
export const changeArgs = (from, to = null) => ["diff", "--raw", "--numstat", "-z", "-M", "--abbrev=40", ...PLAIN, from, ...(to ? [to] : []), "--"];

// A file: { path, from (a rename's old path), mark: A M D R T, add, del, binary, mode (only its
// mode differs or differs too), module (a submodule) }.
export function parseChanges(text) {
  const f = text.split("\0"), out = new Map();
  const at = (path) => { if (!out.has(path)) out.set(path, { path, from: null, mark: "M", add: 0, del: 0, binary: false, mode: false, module: false }); return out.get(path); };
  for (let i = 0; i < f.length; i++) {
    const t = f[i];
    if (t.startsWith(":")) {
      const [old, now, , , status = ""] = t.slice(1).split(" ");
      const moved = status[0] === "R" || status[0] === "C";
      const first = f[++i], path = moved ? f[++i] : first;
      if (path === undefined) break;
      const file = at(path);
      // An unmerged file comes twice: as U, then as what the working tree has.
      if (status[0] === "U") continue;
      file.mark = status[0] === "C" ? "A" : status[0];
      if (status[0] === "R") file.from = first;
      file.module = old === "160000" || now === "160000";
      file.mode = status[0] !== "A" && status[0] !== "D" && old !== now;
      continue;
    }
    const n = /^(\d+|-)\t(\d+|-)\t/.exec(t);
    if (!n) continue;
    let path = t.slice(n[0].length);
    if (!path) { i += 2; path = f[i]; }
    if (path === undefined) break;
    const file = at(path);
    file.binary = n[1] === "-";
    file.add = Number(n[1]) || 0;
    file.del = Number(n[2]) || 0;
  }
  return [...out.values()];
}

// The panel's list: tracked changes, conflicts and untracked files as one, conflicts first, then
// by path. An untracked file: fresh, its lines not counted yet (add null); `folder`: git names a
// folder and not its files (a repository of its own, or an untracked folder not looked into).
// Without `changes` it is what the status alone tells, with no counts: comparing many files on a
// slow disk takes git long, and naming them does not.
export function changedFiles(status, changes = null) {
  const files = new Map(), blank = { from: null, mark: "M", add: 0, del: 0, binary: false, mode: false, module: false, conflict: null, fresh: false, folder: false };
  if (!changes) for (const c of status.tracked) files.set(c.path, { ...blank, ...c, uncounted: true });
  for (const c of changes ?? []) {
    const conflict = status.conflicts.get(c.path) ?? null;
    // Only its time differs from what the index remembers: nothing changed.
    if (!conflict && c.mark === "M" && !c.add && !c.del && !c.binary && !c.mode && !c.module) continue;
    files.set(c.path, { ...blank, ...c, conflict });
  }
  for (const [path, conflict] of status.conflicts) if (!files.has(path)) files.set(path, { ...blank, path, conflict });
  for (const path of status.untracked) {
    // Taken out of git but still on disk: git lists it as deleted and as untracked.
    if (files.has(path)) continue;
    files.set(path, { ...blank, path, mark: "A", add: null, fresh: true, folder: path.endsWith("/") });
  }
  return sorted([...files.values()]);
}
export const sorted = (files) => files.sort((a, b) => Number(Boolean(b.conflict)) - Number(Boolean(a.conflict)) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

// What stands in place of the counts when there are none to show.
export function word(f) {
  if (f.conflict) return "Conflict";
  if (f.folder) return "Folder";
  if (f.module) return "Submodule";
  if (f.binary) return "Binary";
  if (f.add || f.del || f.uncounted) return "";
  if (f.mark === "R") return "Renamed";
  if (f.mark === "D") return "Deleted";
  if (f.mark === "A") return "New";
  return f.mode || f.mark === "T" ? "Mode" : "";
}

export const patchArgs = (file, from, to = null) => ["diff", "-M", "--no-color", "-U3", ...PLAIN, from, ...(to ? [to] : []), "--", ...(file.from ? [file.from] : []), file.path];
// An untracked file as a diff from nothing. Exit code 1 only means that there is a difference.
export const freshArgs = (path) => ["diff", "--no-index", "--no-color", "-U3", "--no-ext-diff", "--no-textconv", "--", "/dev/null", path];

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff01-\uff60\uffe0-\uffe6]/g;
const cells = (text) => text.length + (/^[\x20-\x7e]*$/.test(text) ? 0 : (text.match(WIDE) ?? []).length);

// A line as it can be drawn: a tab reaches the next stop of 4 (text draws it as nothing), and
// control characters and the ones that turn the reading direction around show as a mark.
export function drawn(text) {
  let s = text;
  if (s.includes("\t")) {
    let out = "";
    for (const ch of s) out += ch === "\t" ? " ".repeat(4 - (out.length % 4)) : ch;
    s = out;
  }
  return s.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "\ufffd");
}

// A patch of one file as rows: { k: "+" | "-" | " " | "gap" | "note", n, t }. The number is the
// line's own: the old one of a removed line, the new one of any other. `gap`: lines left out
// between two hunks (t: what git says they are in). Only the first `most` lines become rows;
// `hidden` counts the rest. `widest`: the longest line in cells, `digits`: of the largest number.
export function parsePatch(text, { most = 2000, longest = 1000 } = {}) {
  const out = { rows: [], hidden: 0, widest: 0, digits: 1, add: 0, del: 0, binary: false };
  let old = 0, now = 0, oldLeft = 0, nowLeft = 0, hunks = 0, lines = 0, crlf = 0, lf = 0;
  const body = [];
  for (let at = 0; at < text.length;) {
    let end = text.indexOf("\n", at);
    if (end < 0) end = text.length;
    const first = text[at];
    // "\ No newline at end of file", about the line before it.
    if (first === "\\" && hunks) {
      if (lines <= most) body.push({ k: "note", n: null, t: "No newline at end of file" });
      at = end + 1;
      continue;
    }
    // Inside a hunk its header says how many lines are left, so content is never read as a header.
    if (oldLeft > 0 || nowLeft > 0) {
      const k = first === "+" || first === "-" ? first : " ";
      const n = k === "-" ? old : now;
      if (k !== "+") { old++; oldLeft--; }
      if (k !== "-") { now++; nowLeft--; }
      if (k === "+") out.add++; else if (k === "-") out.del++;
      if (++lines <= most) {
        let t = text.slice(at + 1, end), cr = t.endsWith("\r");
        if (cr) t = t.slice(0, -1);
        if (k !== " ") { if (cr) crlf++; else lf++; }
        if (t.length > longest) t = `${t.slice(0, longest)}…`;
        body.push({ k, n, t: drawn(t), cr });
      }
    } else if (first === "@") {
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(text.slice(at, Math.min(end, at + 400)).replace(/\r$/, ""));
      if (m) {
        old = Number(m[1]); oldLeft = m[2] === undefined ? 1 : Number(m[2]);
        now = Number(m[3]); nowLeft = m[4] === undefined ? 1 : Number(m[4]);
        if (hunks++ && lines < most) body.push({ k: "gap", n: null, t: drawn(m[5]) });
      }
    } else if (!hunks && first === "B" && text.startsWith("Binary files ", at)) out.binary = true;
    at = end + 1;
  }
  // Line endings show only where a diff mixes them: there they can be the whole change.
  const mixed = crlf > 0 && lf > 0;
  for (const r of body) {
    const t = mixed && r.cr && r.k !== " " ? `${r.t}␍` : r.t;
    out.rows.push({ k: r.k, n: r.n, t });
    if (r.n !== null) { out.widest = Math.max(out.widest, cells(t)); out.digits = Math.max(out.digits, String(r.n).length); }
  }
  out.hidden = Math.max(0, lines - most);
  return out;
}

// What the search for repositories printed (repos.js): [{ rel ("work/web"), time (seconds, of
// its last git activity; of its making for a linked worktree), tree (a linked worktree) }],
// without what lies inside another one found (a submodule, a nested checkout).
export function parseFound(text) {
  const all = [];
  for (const line of text.split("\n")) {
    const m = /^(?:([a-z])\/([\d.]+)\/)?\.\/(.+)\/\.git\r?$/.exec(line);
    if (m) all.push({ rel: m[3], time: Number(m[2]) || 0, tree: m[1] === "f" });
  }
  const names = new Set(all.map((r) => r.rel));
  return all.filter((r) => {
    for (let i = r.rel.indexOf("/"); i >= 0; i = r.rel.indexOf("/", i + 1)) if (names.has(r.rel.slice(0, i))) return false;
    return true;
  });
}

// How many lines a file read as text has. null: not text.
export const lineCount = (text) => (text.includes("\0") ? null : text ? text.split("\n").length - Number(text.endsWith("\n")) : 0);

// "origin/dev" -> "dev"
export const branchOf = (ref) => (ref.includes("/") ? ref.slice(ref.indexOf("/") + 1) : ref);
