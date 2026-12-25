// The Git panel ("changes" in the layout): what is not committed in the repository the focused
// terminal works in, and the picked file's diff. Read only. Git's words are taken apart in git.js;
// repos.js looks for repositories when the folder is none itself, and the person picks one of them here.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { checking, closeOverlay, exec, focused, layout, panes, props, readTextFile, run, setShared, settings, spaces, watchFolder, window as app } from "herdr";
import { base, folderName, hidden, icon, iconButton, infoOf, inside, isOff, letter, machineList, norm, pal, same } from "./kit.js";
import * as git from "./git.js";
import { search, tooWide } from "./repos.js";

const MOD = "graphite-changes", EDITOR = "file-editor";
// How often it looks whether something is due, and reads with no word from the folder watch:
// while the window is used, and while another one is.
const TICK = 1000, POLL = 10000, POLL_AWAY = 30000;
// The least time between two reads that file changes ask for, and when a wait gets a word.
const GAP = 1000, SLOW = 500;
// Repositories under a folder: looked for, and their changes counted, this often while the list
// shows; so many counted at most, so many at once, and linked worktrees (the newest) listed before "Show".
const SEARCH_EVERY = 600000, COUNT_EVERY = 60000, COUNT_MOST = 40, AT_ONCE = 2, TREES = 12;
// Files in the list at first, with each "Show", and at most; untracked files whose lines are counted.
const FILES = 200, FILES_MORE = 400, FILES_MOST = 1000, MEASURE = 60;
const LINES = 2000;
// Git on a cold, slow disk: naming what changed, and comparing it.
const NAMING = 60000, COMPARING = 120000;
const ROW = 34, LINE = 19, CHAR = 7.2; // JetBrains Mono at 12px
const TEXT = "#c9c9cf", NUMBER = "#8e8e96";

const first = (e) => String(e?.message ?? e ?? "").trim().split("\n")[0].replace(/^(fatal|error): /, "");
const many = (n, one) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
const own = (on, dir) => `${on ?? ""}|${(norm(dir) ?? "").toLowerCase()}`;
// While names are hidden: "Server A", in the order of graphite.machines.
function machineName(name) {
  if (!hidden()) return name;
  const i = machineList().findIndex((m) => m.name === name);
  return i < 0 ? "Server" : `Server ${letter(i)}`;
}
// What never changes the list: installed packages and what git keeps for itself.
const NOISE = /\/node_modules(\/|$)|\/\.git\/(objects|logs|lfs|hooks)(\/|$)|\.lock$/;

// Whether a copy of this mod in the layout is on screen. One in a window or a tab is not in the
// layout: it shows as long as it lives.
function shows() {
  const walk = (node, seen) => {
    if (!node || typeof node !== "object") return null;
    const here = seen && !node.hidden;
    if (node.content?.mod === MOD) return here;
    const kids = node.children ?? [], active = node.type === "stack" ? node.active ?? kids[0]?.id : null;
    let found = null;
    for (const child of kids) {
      const r = walk(child, here && (active === null || child.id === active));
      if (r) return true;
      if (r === false) found = false;
    }
    return found;
  };
  return walk(layout(), true) !== false;
}

export default class Changes extends View {
  init(_props, cx) {
    this.view = null;        // the repository as last read, or why there is none
    this.doc = null;         // the diff shown
    this.docs = 0;           // names its scroll areas: another file starts at its top
    this.held = new Map();   // tab -> its last focused terminal, for when a mod pane has the focus
    this.tops = new Map();   // folder -> its repository, for a while
    this.picked = new Map(); // repository -> the picked file
    this.lines = new Map();  // untracked file -> its line count
    this.since = new Map();  // repository -> what its branch has over its base
    this.surveys = new Map();
    this.listOpen = null;
    this.last = this.notBefore = 0;
    this.choice = {};
    try { this.choice = JSON.parse(localStorage.getItem("repositories") ?? "{}") ?? {}; } catch { /* start over */ }
    if (checking()) return;
    cx.timer.every(TICK, (cx) => this.tick(cx));
    this.tick(cx);
  }

  tick(cx) {
    if (app()?.visible === false || !shows()) {
      if (!this.asleep) { this.asleep = true; this.over = false; this.unwatch(); }
      return;
    }
    if (this.asleep) { this.asleep = false; this.last = 0; }
    const place = this.place(), now = Date.now();
    const rest = Math.max(app()?.active === false ? POLL_AWAY : POLL, 10 * (this.cost ?? 0));
    if (place.key !== this.readKey || now - this.last >= rest || (this.stale && now >= this.notBefore)) this.refresh(place, cx);
    const list = place.off ? null : this.choosing();
    if (list) this.look(list, cx);
  }

  // ---- Where the focused terminal works: its own folder (`cwd`) and the one its Claude session
  // says it is in (`said`). While a mod's pane has the focus, the tab's last terminal counts.
  // `off`: on a machine without a connection now.
  place() {
    const at = this.where(), off = isOff(at.on);
    return { ...at, off, key: JSON.stringify([at.on, at.cwd, at.said, off]) };
  }

  where() {
    const f = focused(), all = panes(), space = spaces().find((s) => s.active);
    if (!f && this.at) return this.at;
    let terminal = f?.shown ?? f?.terminal ?? null, cwd = terminal ? f.cwd : null;
    if (terminal && f.tab) this.held.set(f.tab, terminal);
    if (!terminal) {
      const tabs = new Set((space?.tabs ?? []).map((t) => t.id)), live = all.filter((p) => p.terminal && p.cwd);
      const pane = live.find((p) => p.terminal === this.held.get(f?.tab)) ?? live.find((p) => p.tab === f?.tab) ?? live.find((p) => tabs.has(p.tab));
      terminal = pane?.terminal ?? null;
      cwd = pane?.cwd ?? space?.folder;
    }
    cwd ||= all.find((p) => p.terminal === terminal)?.cwd ?? space?.folder;
    const on = terminal ? (terminal.includes("/") ? terminal.split("/")[0] : null) : space?.machine ?? null;
    const said = norm(infoOf(terminal)?.cwd) || null, dir = norm(cwd) || null;
    return this.at = { on, cwd: dir, said: said && !same(said, dir) ? said : null };
  }

  // ---- Reading

  refresh(place, cx) {
    if (this.job?.key === place.key) return;
    const job = this.job = { key: place.key, began: Date.now() };
    this.stale = false;
    cx.spawn(async (cx) => {
      await cx.sleep(0); // render() calls tick() too, and inside a draw a redraw is refused
      let view;
      try {
        view = await this.read(place, cx, (part) => {
          if (this.job === job && this.view?.root !== part.root) this.land(part, place.key, cx);
        });
      } catch (e) { view = { error: first(e) || "Git gave no answer." }; }
      if (this.job !== job) return;
      this.job = null;
      this.last = Date.now();
      this.cost = this.last - job.began;
      this.notBefore = this.last + Math.max(GAP, 3 * this.cost);
      this.readKey = place.key;
      this.land(view, place.key, cx);
    });
    // Another folder's repository stays only for a moment while this one is read.
    if (this.view?.key !== place.key) cx.spawn(async (cx) => {
      await cx.sleep(SLOW);
      if (this.job !== job || this.view?.key === place.key) return;
      this.view = this.stamp = null;
      this.waiting = true;
      cx.notify();
    });
  }

  land(view, key, cx) {
    view.key = key;
    const stamp = JSON.stringify(view), moved = stamp !== this.stamp;
    this.stamp = stamp;
    this.view = view;
    this.waiting = false;
    if (view.root !== this.shownRoot) { this.shownRoot = view.root; this.limit = FILES; }
    this.watch(view, cx);
    this.open(cx);
    if (moved) cx.notify();
  }

  // The view of a folder: { root, on, name, folder (it holds the repositories to choose from),
  // choose (none chosen yet), branch (a detached head's short hash), from, to (what is compared),
  // files, total, over (what the branch has over its base, when nothing is uncommitted), gitDir }.
  // `early` gets the files by name when comparing them takes long.
  async read({ on, cwd, said, off }, cx, early) {
    // What git said while the connection went does not count once it is back.
    if (off) { this.tops.clear(); return { lost: on, name: folderName(cwd) }; }
    if (!cwd && !said) return { empty: "No folder to show." };
    const [mine, session] = await Promise.all([this.top(cwd, on), said ? this.top(said, on) : null]);
    let top = session ?? mine, folder = null;
    if (!mine && cwd && !tooWide(cwd)) {
      folder = cwd;
      // The person's pick holds until the session moves to another repository.
      const pick = this.choice[own(on, folder)], list = this.surveys.get(own(on, folder));
      const sole = list?.done && list.repos.length === 1 ? list.repos[0].root : null;
      if (pick && (!session || same(pick.said, session.root))) top = await this.top(pick.root, on) ?? session;
      else if (!session && sole) top = await this.top(sole, on);
      if (!top) return { folder, on, choose: true };
    }
    if (!top) return { empty: "No git repository in this folder.", name: folderName(cwd) };
    const { root } = top, ask = (args, timeout = NAMING) => exec("git", [...git.READ, ...args], { cwd: root, on, timeout });
    const about = { root, on, folder, gitDir: top.gitDir, said: session?.root ?? null, name: folderName(root), to: null, over: null };
    const list = (files) => ({ files: files.slice(0, FILES_MOST), total: files.length });
    let status, changes, from = "HEAD", compared = false;
    try {
      const comparing = ask(git.changeArgs(from), COMPARING).finally(() => { compared = true; });
      comparing.catch(() => {});
      status = await this.status(ask);
      about.branch = status.branch ?? status.oid?.slice(0, 7) ?? null;
      if (status.oid) {
        await Promise.race([comparing.catch(() => {}), cx.sleep(SLOW)]);
        if (!compared) early({ ...about, from, ...list(git.changedFiles(status)) });
        changes = await comparing;
      } else {
        const r = await ask(["rev-parse", "--show-object-format"]);
        from = git.EMPTY_TREE[r.stdout.trim()] ?? git.EMPTY_TREE.sha1;
        changes = await ask(git.changeArgs(from), COMPARING);
      }
      if (changes.code !== 0) throw new Error(changes.stderr);
    } catch (e) {
      this.tops.clear();
      throw e;
    }
    const files = git.changedFiles(status, git.parseChanges(changes.stdout));
    await this.measure(files, root, on);
    const over = files.length || !status.oid ? null : await this.overBase(ask, root, status);
    return over ? { ...about, from: over.from, to: status.oid, over: over.name, ...list(over.files) } : { ...about, from, ...list(files) };
  }

  // The repository a folder is in: { root, gitDir }, or null.
  async top(dir, on) {
    if (!dir) return null;
    const key = own(on, dir), had = this.tops.get(key);
    if (had && Date.now() - had.at < (had.top ? 60000 : 10000)) return had.top;
    let top = null;
    // A folder that is gone rejects: it is in no repository.
    const r = await exec("git", ["rev-parse", "--show-toplevel", "--absolute-git-dir"], { cwd: dir, on }).catch(() => null);
    if (r?.code === 0) { const [root, gitDir] = r.stdout.trim().split("\n").map(norm); top = root ? { root, gitDir } : null; }
    else if (/dubious ownership/.test(r?.stderr ?? "")) throw new Error("Git does not trust this folder: it belongs to another user.");
    if (this.tops.size > 200) this.tops.clear();
    this.tops.set(key, { top, at: Date.now() });
    return top;
  }

  async status(ask) {
    let r = await ask(git.statusArgs()).catch(() => null);
    // Too many untracked files to name each: their folders then.
    if (r?.code !== 0) r = await ask(git.statusArgs(false));
    if (r.code !== 0) throw new Error(r.stderr);
    return git.parseStatus(r.stdout);
  }

  // The line counts of the first untracked files, as git counts a new file's.
  async measure(files, root, on) {
    const fresh = files.filter((f) => f.fresh && !f.folder).slice(0, MEASURE), now = Date.now();
    if (this.lines.size > 2000) this.lines.clear();
    await pool(fresh, 8, async (f) => {
      const path = `${root}/${f.path}`, key = own(on, path);
      let known = this.lines.get(key);
      if (!known || now - known.at > 60000) {
        // Not text, or over 1 MiB: rejected. The row says "New" until its diff was read (patch()).
        const text = await readTextFile(path, { on }).catch(() => undefined), n = typeof text === "string" ? git.lineCount(text) : undefined;
        this.lines.set(key, known = { at: now, add: n ?? known?.add ?? null, binary: n === null || (n === undefined && Boolean(known?.binary)) });
      }
      f.add = known.add;
      f.binary = known.binary;
    });
  }

  // With nothing uncommitted: what the branch has over the one it was cut from (its upstream when
  // that has another name, else the remote's default branch). { name, from, files } or null.
  async overBase(ask, root, status) {
    if (!status.branch) return null;
    const had = this.since.get(root);
    if (had && had.oid === status.oid && had.branch === status.branch && Date.now() - had.at < 60000) return had.over;
    let name = status.upstream && git.branchOf(status.upstream) !== status.branch ? status.upstream : null, over = null;
    if (!name) {
      const r = await ask(["rev-parse", "--abbrev-ref", "origin/HEAD"]);
      if (r.code === 0) name = r.stdout.trim();
    }
    if (name && git.branchOf(name) !== status.branch) {
      const fork = await ask(["merge-base", name, status.oid]), from = fork.stdout.trim();
      if (fork.code === 0 && from && from !== status.oid) {
        const r = await ask(git.changeArgs(from, status.oid));
        const files = r.code === 0 ? git.sorted(git.parseChanges(r.stdout)) : [];
        if (files.length) over = { name, from, files };
      }
    }
    this.since.set(root, { oid: status.oid, branch: status.branch, at: Date.now(), over });
    return over;
  }

  // ---- The diff

  current(v) {
    const path = this.picked.get(v?.root);
    return v?.files?.find((f) => f.path === path) ?? v?.files?.[0] ?? null;
  }

  id(v, f) { return JSON.stringify([v.on, v.root, v.to ? v.from : null, f.path]); }

  // A file's diff: { id, root, text, rows, sizes, hidden (lines left out), widest, digits, add,
  // binary }, or { id, root, note }.
  async patch(v, f) {
    const id = this.id(v, f), about = { id, root: v.root };
    if (f.folder) return { ...about, note: "Git does not look inside this folder." };
    let r;
    try {
      r = await exec("git", [...git.READ, ...(f.fresh ? git.freshArgs(f.path) : git.patchArgs(f, v.from, v.to))], { cwd: v.root, on: v.on, timeout: NAMING });
      if (r.code !== 0 && !(f.fresh && r.code === 1)) throw new Error(r.stderr);
    } catch (e) { return { ...about, note: `This diff could not be read. ${first(e)}` }; }
    if (this.doc?.id === id && this.doc.text === r.stdout) return this.doc;
    const p = git.parsePatch(r.stdout, { most: LINES }), text = { ...about, text: r.stdout, add: p.add, binary: p.binary };
    if (!p.rows.length) return { ...text, note: p.binary ? "A binary file: there is no text to show."
      : f.conflict ? "In conflict, with no text to show." : f.from ? "Renamed, and its text is the same."
      : f.mark === "D" ? "Deleted. The file was empty." : f.mark === "A" ? "A new file with no text." : f.mode ? "Only the file's mode changed." : "No text changed." };
    // The space above the first line and below the last one scrolls with them.
    const sizes = [10, ...p.rows.map(() => LINE), ...(p.hidden ? [LINE] : []), 10];
    return { ...text, rows: p.rows, sizes, hidden: p.hidden, widest: p.widest, digits: p.digits };
  }

  // Shows a diff; the same file's keeps its place on screen. Says whether anything changed.
  take(doc) {
    if (doc === this.doc) return false;
    if (!doc || doc.id !== this.doc?.id) this.docs++;
    this.doc = doc;
    return true;
  }

  // Reads the current file's diff, after every read of the list and after a pick.
  open(cx) {
    const v = this.view, f = this.current(v), turn = this.opening = {};
    this.tardy = false;
    if (!f) { this.opening = null; this.take(null); return; }
    const id = this.id(v, f);
    cx.spawn(async (cx) => {
      const doc = await this.patch(v, f);
      if (this.opening !== turn) return;
      this.opening = null;
      let told = false;
      // What the list could not count (measure()).
      if (f.fresh && doc.text !== undefined && (f.add !== doc.add || f.binary !== doc.binary)) {
        f.add = doc.binary ? null : doc.add;
        f.binary = doc.binary;
        this.lines.set(own(v.on, `${v.root}/${f.path}`), { at: Date.now(), add: f.add, binary: f.binary });
        told = true;
      }
      if (this.take(doc) || told || this.tardy) { this.tardy = false; cx.notify(); }
    });
    // The file shown before stays only for a moment.
    if (this.doc?.id !== id) cx.spawn(async (cx) => {
      await cx.sleep(SLOW);
      if (this.opening !== turn) return;
      this.take(null);
      this.tardy = true;
      cx.notify();
    });
  }

  pick(path, cx) {
    const v = this.view;
    if (!v?.files?.some((f) => f.path === path)) return;
    const was = this.current(v).path;
    this.picked.set(v.root, path);
    // Also back to the file still shown: another one's diff may be on its way.
    if (path !== was) this.open(cx);
    cx.notify();
  }

  // In the tab's editor, asked as the Files panel asks it (file-editor/main.js, its first lines).
  edit(path) {
    const v = this.view, f = v?.files?.find((x) => x.path === path), at = focused();
    if (!f || !at?.tab || f.folder || f.module || (f.mark === "D" && !f.conflict)) return;
    const here = panes().filter((p) => p.tab === at.tab);
    const editor = here.find((p) => p.mod === EDITOR), beside = here.find((p) => p.pane === at.pane) ?? here[0];
    if (!beside) return;
    setShared(`${EDITOR}.open`, { path: `${v.root}/${f.path}`, on: v.on, tab: at.tab, at: Date.now() });
    if (editor) run("pane.focus", { pane: editor.pane });
    else run("pane.split", { pane: beside.pane, direction: "right", mod: EDITOR, props: { tab: at.tab } });
  }

  // ---- Watching: the repository, and its git folder when that is elsewhere (a linked worktree).

  watch(v, cx) {
    const dirs = v.root && !v.on && !this.asleep ? [v.root, ...(v.gitDir && !inside(v.gitDir, v.root) ? [v.gitDir] : [])] : [];
    const key = dirs.join("|");
    if ((this.watching?.key ?? "") === key) return;
    this.unwatch();
    if (!dirs.length) return;
    const w = this.watching = { key, on: true, pending: new Map() };
    for (const dir of dirs) cx.spawn(async (cx) => {
      try {
        while (w.on) {
          const next = watchFolder(dir);
          w.pending.set(dir, next);
          const paths = (await next).map(norm);
          if (!w.on) return;
          const real = paths.filter((p) => same(p, dir) || !NOISE.test(p));
          if (real.length) {
            if (real.some((p) => same(p, dir))) this.lines.clear();
            else for (const p of real) this.lines.delete(own(null, p));
            this.stale = true;
            this.tick(cx);
          }
          await cx.sleep(250);
        }
      } catch { /* the poll goes on without it */ }
    });
  }

  unwatch() {
    const w = this.watching;
    this.watching = null;
    if (!w) return;
    w.on = false;
    for (const p of w.pending.values()) p.cancel();
  }

  // ---- The repositories under a folder

  // The list on screen: { folder, on, key }, or null.
  choosing() {
    const v = this.view;
    if (!v?.folder) return null;
    const key = own(v.on, v.folder);
    return v.choose || this.listOpen === key ? { folder: v.folder, on: v.on, key } : null;
  }

  // A survey: { repos: [{ root, rel, tree, time, changes }] as listed, done, error }.
  look({ folder, on, key }, cx) {
    let s = this.surveys.get(key);
    if (!s) {
      if (this.surveys.size > 20) this.surveys.clear();
      this.surveys.set(key, s = { repos: [], done: false, searched: 0, counted: 0, cost: 0 });
    }
    const now = Date.now(), seek = now - s.searched > SEARCH_EVERY;
    if (s.busy || (!seek && now - s.counted < Math.max(COUNT_EVERY, 10 * s.cost))) return;
    s.busy = true;
    const going = () => !this.asleep && this.choosing()?.key === key;
    cx.spawn(async (cx) => {
      await cx.sleep(0); // out of the draw, as in refresh()
      try {
        // The near ones first: the folders below can hold hundreds of worktrees on a slow disk.
        if (seek) {
          this.found(s, await search(folder, on, 1), false);
          if (s.repos.length) cx.notify();
        }
        await this.count(s, on, now, going);
        if (seek) {
          this.arrange(s);
          cx.notify();
          if (!going()) { s.busy = false; return; }
          this.found(s, await search(folder, on, 2), true);
          s.done = true;
          s.searched = Date.now();
          cx.notify();
          await this.count(s, on, now, going);
        }
        this.arrange(s);
        s.error = null;
        s.cost = Date.now() - now;
        s.counted = going() ? Date.now() : 0;
      } catch (e) {
        s.error = first(e);
        s.done = true;
        s.searched = s.counted = Date.now();
      }
      s.busy = false;
      // The only one needs no choice.
      if (s.repos.length === 1 && this.view?.choose && going()) { this.stale = true; this.notBefore = 0; this.tick(cx); }
      cx.notify();
    });
  }

  found(s, list, whole) {
    const names = new Set(list.map((r) => r.root)), had = new Map(s.repos.map((r) => [r.root, r]));
    if (whole) s.repos = s.repos.filter((r) => names.has(r.root));
    for (const r of list) {
      const old = had.get(r.root);
      if (old) old.time = r.time;
      else s.repos.push({ ...r, changes: null, at: 0 });
    }
  }

  async count(s, on, since, going) {
    const plain = s.repos.filter((r) => !r.tree).slice(0, COUNT_MOST), trees = s.repos.filter((r) => r.tree).sort((a, b) => b.time - a.time).slice(0, TREES);
    await pool([...plain, ...trees].filter((r) => r.at < since), AT_ONCE, async (r) => {
      if (!going()) return;
      r.at = Date.now();
      try {
        const x = await exec("git", [...git.READ, ...git.statusArgs()], { cwd: r.root, on });
        if (x.code === 0) r.changes = git.parseStatus(x.stdout).count;
        else if (/not a git repository/.test(x.stderr)) r.gone = true;
      } catch { /* listed without a count */ }
    });
    s.repos = s.repos.filter((r) => !r.gone);
  }

  // Those with changes first; not while the pointer is on the list, where a row could move
  // under a click.
  arrange(s) {
    if (this.over) return;
    const some = (r) => Number(r.changes > 0);
    s.repos = [...s.repos].sort((a, b) => Number(a.tree) - Number(b.tree) || some(b) - some(a)
      || (a.tree ? b.time - a.time : 0) || a.rel.localeCompare(b.rel));
  }

  choose(root, cx) {
    const v = this.view, key = own(v.on, v.folder);
    delete this.choice[key];
    this.choice[key] = { root, said: v.said ?? null };
    this.choice = Object.fromEntries(Object.entries(this.choice).slice(-50));
    localStorage.setItem("repositories", JSON.stringify(this.choice));
    this.listOpen = null;
    this.over = false;
    if (!same(root, v.root)) {
      this.view = this.stamp = this.job = this.readKey = null;
      this.take(null);
      this.tick(cx);
    }
    cx.notify();
  }

  toggleList(cx) {
    const v = this.view, key = own(v.on, v.folder);
    this.listOpen = this.listOpen === key ? null : key;
    const s = this.surveys.get(key);
    if (s) { this.over = false; this.arrange(s); s.counted = 0; }
    this.tick(cx);
    cx.notify();
  }

  // ---- Drawing

  // Not close(): Herdr calls a view's close() when its copy goes (another layout, quitting).
  dismiss() {
    if (props()?.overlay) closeOverlay(props().overlay);
    else run("layout.hide", { id: "panel" });
  }

  sub(v) {
    const veil = hidden();
    if (!v || v.error || v.empty || v.lost) return veil ? "" : v?.name ?? "";
    if (v.choose) {
      const s = this.surveys.get(own(v.on, v.folder)), none = s?.done && !s.repos.length;
      return none ? (veil ? "" : folderName(v.folder)) : `Choose a repository${veil ? "" : ` in ${folderName(v.folder)}`}`;
    }
    const where = veil ? "" : ` in ${v.name}`;
    if (v.over || !v.total) return `No uncommitted changes${where}`;
    const files = `${many(v.total, "file")}${where}`;
    // A long branch name gives way, not the count.
    return veil || !v.branch ? files : h_flex().w_full()
      .child(div().flex_initial().flex_shrink(100).min_w(0).truncate().child(v.branch))
      .child(div().flex_initial().min_w(0).truncate().child(`, ${files}`));
  }

  say(text, id = "gc-say") { return div().id(id).px(16).pb(12).text_color(pal().muted).child(text); }
  caption(text) { return div().flex_none().h(24).px(8).pt(6).truncate().text_size(11).line_height("14px").text_color(pal().muted).child(text); }

  row(id, on, click) {
    const c = pal();
    return h_flex().id(id).flex_none().h(32).px(8).gap(8).items_center().rounded(8).cursor_pointer()
      .bg(on ? c.button : "#00000000").hover((s) => s.bg(on ? c.button : c.hover))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(click);
  }

  fileRow(f, i, on, twins) {
    const c = pal(), veil = hidden(), gone = f.mark === "D" && !f.conflict, at = f.path.replace(/\/$/, "").lastIndexOf("/");
    const name = veil ? `File ${i + 1}` : f.path.slice(at + 1), dir = at > 0 ? f.path.slice(0, at) : "";
    const word = git.word(f);
    return this.row(`gc-file-${f.path}`, on, (e, cx) => (e.click_count === 2 ? this.edit(f.path) : this.pick(f.path, cx)))
      .when(!veil, (el) => el.tooltip(f.from ? `${f.from} → ${f.path}` : f.path))
      .child(icon(f.folder || f.module ? "folder" : "file", 16, c.muted))
      // Two files of one name are told apart by their folder.
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .child(div().min_w(0).truncate().text_color(gone ? c.muted : c.fg).when(gone, (el) => el.line_through()).child(name))
        .when(!veil && twins.get(base(f.path)) > 1 && Boolean(dir), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(c.dim).child(dir))))
      .when(Boolean(word), (el) => el.child(div().flex_none().text_size(11).text_color(f.conflict ? c.needsText : c.muted).child(word)))
      .when(f.add > 0 && !f.module, (el) => el.child(div().flex_none().text_size(11).text_color(c.add).child(`+${f.add}`)))
      .when(f.del > 0 && !f.module, (el) => el.child(div().flex_none().text_size(11).text_color(c.del).child(`−${f.del}`)));
  }

  files(v) {
    const c = pal(), shown = v.files.slice(0, this.limit), more = v.files.length - shown.length, cut = v.total - v.files.length, now = this.current(v)?.path;
    const twins = new Map();
    for (const f of v.files) { const name = base(f.path); twins.set(name, (twins.get(name) ?? 0) + 1); }
    const rows = shown.map((f, i) => this.fileRow(f, i, f.path === now, twins));
    if (more > 0) rows.push(this.row("gc-more", false, (_e, cx) => { this.limit += FILES_MORE; cx.notify(); }).text_color(c.muted).child(`Show ${many(Math.min(more, FILES_MORE), "more file")}`));
    else if (cut > 0) rows.push(h_flex().h(32).px(8).flex_none().items_center().text_color(c.muted).child(`${many(cut, "more file")} not listed`));
    // Up to two fifths of the panel, half a row over the edge to show that there is more.
    const tall = (this.size?.height ?? 800) / (Number(settings()?.zoom) || 1), most = Math.max(4, Math.floor(tall * 0.4 / ROW)) * ROW + 17;
    const id = `gc-files-${own(v.on, v.root)}`, high = rows.length * ROW;
    return div().flex_none().relative().h(Math.min(high, most)).mb(10)
      .child(v_flex().id(id).size_full().overflow_y_scroll().px(8).gap(2).children(rows))
      .when(high > most, (el) => el.child(Scrollbar.vertical(id).absolute().inset_0()));
  }

  line(r, wide) {
    const c = pal(), add = r.k === "+", del = r.k === "-";
    return h_flex().w_full().h(LINE).flex_none().pr(16).whitespace_nowrap().text_color(add ? c.addText : del ? c.delText : r.n === null ? NUMBER : TEXT)
      .when(add || del, (el) => el.bg(add ? c.addBg : c.delBg))
      .child(div().w(wide).pr(12).flex_none().text_right().text_color(NUMBER).child(r.k === "gap" ? "⋯" : r.n === null ? "" : String(r.n)))
      .child(div().w(2 * CHAR).flex_none().child(add || del ? r.k : ""))
      .child(div().flex_none().child(r.t || " "));
  }

  diff(v) {
    const c = pal(), d = this.doc?.root === v.root ? this.doc : null;
    const box = div().flex_1().min_h(0).relative().border_t(1).border_color(c.line);
    if (hidden()) return box.child(div().pt(12).child(this.say("Diffs do not show while names are hidden.", "gc-note")));
    if (!d) return box.child(div().pt(12).child(this.say(this.tardy ? "Reading…" : "", "gc-note")));
    if (d.note) return box.child(div().pt(12).child(this.say(d.note, "gc-note")));
    const { rows, sizes } = d, list = `gc-diff-${this.docs}`, wide = Math.max(40, Math.ceil(d.digits * CHAR) + 16);
    const last = { k: "note", n: null, t: `${many(d.hidden, "more line")} not shown` };
    return box.font_family(settings().font_family ?? "JetBrains Mono").text_size(12).line_height(`${LINE}px`)
      .child(div().id(`gc-wide-${this.docs}`).size_full().overflow_x_scrollbar()
        .child(div().w_full().min_w(wide + (d.widest + 3) * CHAR + 16).h_full()
          .child(v_virtual_list(list, sizes.length, sizes, (i) => String(i), (range) => {
            const out = [];
            for (let i = range.start; i < Math.min(sizes.length, range.end); i++) {
              out.push(i === 0 || i === sizes.length - 1 ? div().h(10) : this.line(rows[i - 1] ?? last, wide));
            }
            return out;
          }).size_full())))
      .child(Scrollbar.vertical(list).viewport_from_layout().absolute().inset_0());
  }

  // The repository chosen, under the header; a click opens the list in place of the files.
  repoRow(v, open) {
    const c = pal();
    return div().flex_none().px(8).pb(8)
      .child(h_flex().id("gc-repo").h(28).px(8).gap(8).items_center().rounded(8).bg(open ? c.on : c.field).cursor_pointer()
        .hover((s) => s.bg(open ? c.on : c.hover)).tooltip("Choose another repository")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.toggleList(cx))
        .child(icon("folder", 14, c.muted))
        .child(div().flex_1().min_w(0).truncate().text_size(12).child(hidden() ? "Repository" : v.name))
        .child(icon("updown", 14, c.muted)));
  }

  repos(v) {
    const c = pal(), veil = hidden(), key = own(v.on, v.folder), s = this.surveys.get(key);
    const all = s?.repos ?? [], plain = all.filter((r) => !r.tree), trees = all.filter((r) => r.tree);
    if (!all.length) return this.say(!s?.done ? "Looking for repositories…" : s.error ? `Repositories could not be looked for.${veil ? "" : ` ${s.error}`}` : "No git repository in this folder.");
    const row = (r, i) => {
      const name = base(r.rel), dir = r.rel.slice(0, -name.length - 1);
      return this.row(`gc-repo-${r.root}`, same(r.root, v.root), (_e, cx) => this.choose(r.root, cx))
        .when(!veil, (el) => el.tooltip(r.root))
        .child(icon(r.tree ? "branch" : "folder", 16, c.muted))
        .child(h_flex().flex_1().min_w(0).gap(6).items_center()
          .child(div().min_w(0).truncate().child(veil ? `${r.tree ? "Worktree" : "Repository"} ${i < 26 ? letter(i) : i + 1}` : name))
          .when(!veil && !r.tree && Boolean(dir), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(c.dim).child(dir))))
        .when(r.changes > 0, (el) => el.child(div().flex_none().text_size(11).text_color(c.muted).child(many(r.changes, "file"))));
    };
    const rows = plain.map(row), brief = trees.length > TREES && this.allTrees !== key;
    if (trees.length) {
      rows.push(this.caption("Worktrees"));
      rows.push(...(brief ? trees.slice(0, TREES) : trees).map(row));
      if (brief) rows.push(this.row("gc-trees", false, (_e, cx) => { this.allTrees = key; cx.notify(); }).text_color(c.muted).child(`Show ${many(trees.length - TREES, "older worktree")}`));
    }
    if (!s.done) rows.push(this.caption("Looking in the folders below…"));
    return div().flex_1().min_h(0).relative()
      .child(v_flex().id("gc-repos").size_full().overflow_y_scroll().px(8).pb(12).gap(2).on_hover((over) => { this.over = over; }).children(rows))
      .child(Scrollbar.vertical("gc-repos").absolute().inset_0());
  }

  body(v) {
    if (!v) return this.waiting ? [this.say("Reading…")] : [];
    if (v.lost) return [this.say(`Not connected to ${machineName(v.lost)}.`)];
    if (v.error) return [this.say(hidden() ? "Git could not read this repository." : v.error)];
    if (v.empty) return [this.say(v.empty)];
    if (v.choose) return [this.repos(v)];
    const open = Boolean(this.choosing()), out = v.folder ? [this.repoRow(v, open)] : [];
    if (open) return [...out, this.repos(v)];
    if (!v.total) return [...out, this.say("Everything here is committed.")];
    if (v.over) out.push(div().flex_none().px(8).child(this.caption(`Committed on this branch${hidden() ? "" : `, against ${v.over}`}`)));
    return [...out, this.files(v), this.diff(v)];
  }

  render(cx) {
    if (!checking()) this.tick(cx);
    const c = pal(), v = this.view;
    return v_flex().id(MOD).size_full().min_h(0).overflow_hidden().bg(c.panel).text_size(13).line_height("16px").text_color(c.fg)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .child(h_flex().flex_none().pt(12).pr(8).pb(8).pl(16).gap(8).items_center()
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().font_semibold().child("Git"))
          .child(div().h(14).truncate().text_size(11).line_height("14px").text_color(c.muted).child(this.sub(v))))
        .child(iconButton("gc-close", "close", { size: 28, icon: 14, radius: 7, color: c.muted, tip: "Close panel", click: () => this.dismiss() })))
      .children(this.body(v));
  }
}

// Runs `work` over the items, `wide` of them at a time.
async function pool(items, wide, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(wide, queue.length) }, async () => { while (queue.length) await work(queue.shift()); }));
}
