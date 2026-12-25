// The layout's engine: a block 0 px high that is always there. It draws nothing, keeps the facts
// the other graphite-* mods draw in shared state, and runs the layout's own commands, so both
// work with the sidebar hidden.
//
//   graphite.info   what each Claude Code agent uses and asks (claude-info.py)
//   graphite.week   the week's limit and where an even pace would be (Claude's status line writes it)
//   graphite.nolimits  true when nothing saves that limit: the status line is not set up
//   graphite.tops   a folder something works in -> { top, worktree }, or null outside a repository
//   graphite.repos  a repository's top folder -> { name, slug, prs, issues }
//   graphite.projects  repositories under the projects folder: what "Parked" offers
//   graphite.machines  the other computers: [{ name, target, state, off, login, since, linger }] (kit.js)
//   graphite.chats  { saved, hook, busy }: Claude chats that come back after a restart (chats.js)
//   graphite.history   { back, ahead }: whether Back and Forward lead anywhere (history.js)
//
// Commands, bound in keys.json's layout section: see COMMANDS.
import { View, div } from "gpui-kit";
import { agents, appHome, checking, exec, focused, hc, home, layout, nextCommand, notify, openOverlay, panes, readTextFile, run, setShared, shared, spaces, window as app } from "herdr";
import { base, find, homeDir, machineList, norm, same } from "./kit.js";
import { evenAt, pace, verdict, WEEK_MS } from "./pace.js";
import { readSchedule } from "./forecast-schedule.js";
import { asks, plan } from "./close-plan.js";
import { recap } from "./recap.js";
import * as chats from "./chats.js";
import * as trail from "./history.js";

const PANELS = ["files", "search", "changes", "issues", "database"];
const CACHE = () => `${home()}/.claude/statusline/.usage-cache.json`;
const INFO_EVERY = 5000, WEEK_EVERY = 20000, COUNTS_EVERY = 5 * 60000, MACHINES_EVERY = 5000, CHATS_EVERY = 30000, PROJECTS_EVERY = 10 * 60000;
const differs = (key, value) => JSON.stringify(shared(key) ?? null) !== JSON.stringify(value ?? null);
const put = (key, value) => { if (differs(key, value)) setShared(key, value); };
// The folder of the projects: the one picked in Over9k's options (Folders), else the one Over9k's sidebar found.
const projectsDir = () => norm(shared("sidebar.options")?.locations?.projects ?? shared("over9k.locations")?.projects)?.replace(/^~(?=\/|$)/, homeDir());
let PY = null;
// Keeps the name, never the promise: a reload strands a promise that is still open, for good.
const python = async (args) => {
  PY ??= await exec("python3", ["-c", "1"]).then((r) => (r?.code === 0 ? "python3" : "python"), () => "python");
  return exec(PY, args, { timeout: 30000 });
};

const shownPage = () => find(layout(), "pages")?.active ?? "agents-page";
const page = (child) => run("layout.select", { stack: "pages", child });

export function closeAsk(picked) {
  const p = plan(picked);
  if (!p.commands.length) return;
  if (!asks(p)) for (const c of p.commands) run(c.name, c.args);
  else openOverlay({ mod: "over9k-close", kind: "dialog", width: 380, height: 150, props: picked });
}

function panel(id) {
  const node = find(layout(), "panel"), body = find(layout(), "panel-body");
  const open = node && !node.hidden && body?.active === id && shownPage() === "agents-page";
  if (open) return run("layout.hide", { id: "panel" });
  page("agents-page");
  // Search shows itself and takes the keyboard (project-search, through its headless copy).
  if (id === "search") return run("project-search.open");
  run("layout.select", { stack: "panel-body", child: id });
  run("layout.show", { id: "panel" });
}

// The editor is a pane beside the tab's terminals (the mod file-editor): one a tab, found by its props.
function editor() {
  const tab = focused()?.tab, here = panes().filter((p) => p.tab === tab), open = here.find((p) => p.mod === "file-editor");
  if (shownPage() !== "agents-page") {
    page("agents-page");
    // Behind the usage page it counts as shut: show it, do not close it.
    if (open) return run("pane.focus", { pane: open.pane });
  }
  if (open && here.length === 1) return notify({ title: "The editor is the only pane here", body: "Split the tab first to keep it open." });
  if (open) return run("pane.close", { pane: open.pane });
  const beside = here.find((p) => p.focused) ?? here[0];
  if (beside) run("pane.split", { pane: beside.pane, direction: "right", mod: "file-editor", props: { tab } });
}

const COMMANDS = {
  editor,
  back: (self, cx) => self.go(-1, cx),
  forward: (self, cx) => self.go(1, cx),
  resume: (self, cx) => self.resume(cx),
  machines: (self, cx) => self.machines(cx),
  usage: () => page(shownPage() === "usage-page" ? "agents-page" : "usage-page"),
  agents: () => page("agents-page"),
  sidebar: () => run("layout.toggle", { id: "sidebar" }),
  names: () => setShared("names.hidden", shared("names.hidden") !== true),
  "close-tab": () => { const f = focused(); if (f?.tab) closeAsk({ tabs: [f.tab] }); },
  "close-pane": () => { const f = focused(); if (f?.pane) closeAsk({ panes: [f.pane] }); },
  switcher: (self) => { self.recent(); openOverlay({ mod: "over9k-switcher", kind: "dialog", width: 460, height: Math.min(520, 12 + 35 * Math.max(1, agents().length)) }); },
  recap: (self, cx) => self.recapFocused(cx),
  limits: (self, cx) => self.week(cx, true),
  ...Object.fromEntries(PANELS.map((id) => [id, () => panel(id)])),
};

export default class Data extends View {
  init(_props, cx) {
    this.tops = {};
    this.counts = {};
    if (checking()) return;
    this.focus = focused()?.pane ?? null;
    try { this.trail = trail.create(JSON.parse(localStorage.getItem("trail") ?? "null")); } catch { this.trail = trail.create(); }
    this.known = 0;
    cx.spawn(async (cx) => {
      for (;;) {
        const name = await nextCommand();
        // One that fails (a lost machine, a pane just closed) must not end the loop: no key would work after it.
        try { COMMANDS[name]?.(this, cx); } catch (e) { notify({ title: "That did not work", body: String(e?.message ?? e), level: "error" }); }
      }
    });
    put("graphite.recap", null);
    put("graphite.chats", { saved: 0, hook: true, ...(shared("graphite.chats") ?? {}), busy: false });
    this.machines(cx); this.chats(cx);
    cx.timer.every(MACHINES_EVERY, (cx) => { if (this.awake()) this.machines(cx, true); });
    cx.timer.every(CHATS_EVERY, (cx) => { if (this.awake()) this.chats(cx); });
    this.info(cx); this.week(cx); this.projects(cx);
    cx.timer.every(1000, (cx) => this.tick(cx));
    cx.timer.every(INFO_EVERY, (cx) => { if (this.awake()) this.info(cx); });
    cx.timer.every(WEEK_EVERY, (cx) => { if (this.awake()) this.week(cx); });
    cx.timer.every(COUNTS_EVERY, (cx) => { if (this.awake()) this.count(cx, true); });
    cx.timer.every(PROJECTS_EVERY, (cx) => { if (this.awake()) this.projects(cx); });
  }

  awake() { return app()?.visible !== false; }

  // Cheap looks at live data, once a second.
  tick(cx) {
    this.recent();
    this.follow();
    if (projectsDir() !== this.parked) this.projects(cx); // picked a moment ago
    const f = focused()?.pane ?? null;
    if (f !== this.focus) {
      this.focus = f;
      // Going to an agent (a key, a notification) leaves the usage page.
      if (f && shownPage() === "usage-page") page("agents-page");
      this.info(cx);
    }
  }

  // ---- Back and Forward

  tabs() { return new Set(spaces().flatMap((s) => (s.tabs ?? []).map((t) => t.id))); }

  // Called when something shown changes (render) and once a second.
  follow() {
    if (!this.trail) return;
    const f = focused();
    const now = shownPage() === "usage-page" ? { page: "usage" } : f?.space && f.tab ? { space: f.space, tab: f.tab, pane: f.pane ?? null } : null;
    if (trail.follow(this.trail, now, Date.now())) localStorage.setItem("trail", JSON.stringify({ past: this.trail.here ? [...this.trail.past, this.trail.here] : this.trail.past }));
    put("graphite.history", trail.can(this.trail, this.tabs()));
  }

  go(way) {
    const to = trail.step(this.trail, way, this.tabs(), Date.now());
    if (!to) return;
    if (to.page === "usage") page("usage-page");
    else {
      page("agents-page");
      if (focused()?.space !== to.space) run("space.select", { id: to.space });
      run("tab.select", { id: to.tab });
      if (to.pane && panes().some((p) => p.tab === to.tab && p.pane === to.pane)) run("pane.focus", { pane: to.pane });
    }
    put("graphite.history", trail.can(this.trail, this.tabs()));
  }

  // ---- Other computers, and the chats that come back

  // `idle`: a look on the timer. With no other computer known, only every sixth of those asks.
  machines(cx, idle = false) {
    if (this.asking || (idle && !machineList().length && this.known++ % 6)) return;
    this.asking = true;
    cx.spawn(async () => {
      try {
        const r = await hc(["machine", "ls", "--json"]), before = machineList();
        const list = r?.code === 0 ? JSON.parse(r.stdout).machines ?? [] : null;
        if (list) put("graphite.machines", list.filter((m) => !m.temporary).map((m) => {
          const was = before.find((x) => x.name === m.name);
          // Between two tries a lost machine is "connecting": still lost until it is back.
          const off = m.state === "connecting" ? was?.off ?? false : m.state !== "connected";
          return { name: m.name, target: m.target ?? "", state: m.state, off, login: m.state === "needs_login",
            since: off ? (was?.off && was.since) || m.since_ms || Date.now() : null,
            linger: m.keeps_running_after_logout === false ? m.logout_linger_user || "<user>" : null };
        }));
      } catch {}
      this.asking = false;
    });
  }

  chats(cx) {
    cx.spawn(async () => {
      try { const now = await chats.count(); put("graphite.chats", { ...now, busy: Boolean(shared("graphite.chats")?.busy) }); } catch {}
    });
  }

  resume(cx) {
    const now = shared("graphite.chats") ?? {};
    if (now.busy) return;
    if (now.hook === false) return notify({ title: "Chats are not being saved", body: "The hook of the mod claude-resume is not in ~/.claude/settings.json.", timeout: 8000 });
    put("graphite.chats", { ...now, busy: true });
    cx.spawn(async () => {
      let n = 0;
      try { n = await chats.resume(); } catch {}
      put("graphite.chats", { ...(shared("graphite.chats") ?? {}), busy: false });
      notify({ title: n ? `Resumed ${n} ${n === 1 ? "chat" : "chats"}` : "Nothing to resume", body: n ? "" : "No saved chat sits at a bare shell now." });
    });
  }

  // The agents in the order they were last focused (for the switcher and the palette).
  recent() {
    const all = agents(), now = all.find((a) => a.focused)?.address, live = new Set(all.map((a) => a.address));
    const before = shared("over9k.recentAgents") ?? [];
    put("over9k.recentAgents", [...(now ? [now] : []), ...before.filter((x) => x !== now && live.has(x))]);
  }

  info(cx) {
    if (this.reading && Date.now() - this.reading < 60000) return;
    const claude = agents().some((a) => a.app === "claude-code" || a.program?.key === "claude");
    this.reading = Date.now();
    cx.spawn(async (cx) => {
      try {
        if (claude) {
          const r = await python(["-X", "utf8", `${appHome()}/mods/graphite-data/claude-info.py`]);
          if (r?.code === 0) put("graphite.info", JSON.parse(r.stdout || "{}"));
        }
        await this.places();
      } catch {}
      this.reading = 0;
    });
  }

  // The repository of every folder something works in, asked once per folder.
  async places() {
    const info = shared("graphite.info") ?? {};
    const want = new Set();
    for (const p of panes()) {
      if (!p.terminal || p.terminal.includes("/")) continue;
      for (const d of [p.cwd, info[p.terminal]?.cwd]) if (d) want.add(norm(d));
    }
    for (const s of spaces()) if (!s.machine && s.folder) want.add(norm(s.folder));
    let fresh = false;
    for (const d of want) {
      if (d in this.tops) continue;
      fresh = true;
      const r = await exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir", "--git-dir"], { cwd: d, timeout: 8000 }).catch(() => null);
      const [top, common, own] = r?.code === 0 ? r.stdout.trim().split("\n").map(norm) : [];
      this.tops[d] = top ? { top, worktree: own !== common } : null;
    }
    put("graphite.tops", Object.fromEntries(Object.entries(this.tops).filter(([d]) => want.has(d))));
    if (fresh) await this.counting();
  }

  count(cx) { cx.spawn(async () => { await this.counting(true); }); }

  // Open pull requests and issues of those repositories, all in one question to GitHub.
  async counting(all = false) {
    const tops = [...new Set(Object.values(shared("graphite.tops") ?? {}).filter(Boolean).map((x) => x.top))];
    for (const top of tops) {
      if (this.counts[top]) continue;
      const r = await exec("git", ["remote", "get-url", "origin"], { cwd: top, timeout: 8000 }).catch(() => null);
      const slug = /github\.com[:/]+([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(r?.stdout?.trim() ?? "")?.[1] ?? null;
      this.counts[top] = { name: base(top), slug, prs: null, issues: null };
    }
    const ask = tops.map((t) => this.counts[t]).filter((c) => c.slug && (all || c.prs == null));
    const slugs = [...new Set(ask.map((c) => c.slug))];
    if (slugs.length) {
      const q = slugs.map((s, i) => { const [o, n] = s.split("/"); return `r${i}: repository(owner: ${JSON.stringify(o)}, name: ${JSON.stringify(n)}) { pullRequests(states: OPEN) { totalCount } issues(states: OPEN) { totalCount } }`; }).join(" ");
      const r = await exec("gh", ["api", "graphql", "-f", `query=query { ${q} }`], { timeout: 20000 }).catch(() => null);
      let data = null;
      try { data = JSON.parse(r?.stdout || "{}").data; } catch {}
      slugs.forEach((s, i) => {
        const v = data?.[`r${i}`];
        if (v) for (const c of ask) if (c.slug === s) { c.prs = v.pullRequests.totalCount; c.issues = v.issues.totalCount; }
      });
    }
    put("graphite.repos", Object.fromEntries(tops.map((t) => [t, this.counts[t]])));
  }

  // The week's limit. The cache's last reading of any session is when it was read.
  week(cx, say = false) {
    cx.spawn(async () => {
      let d = null;
      try { d = JSON.parse(await readTextFile(CACHE()) ?? "null"); } catch {}
      put("graphite.nolimits", d === null);
      const now = Date.now(), resets = d?.sevenDayResets;
      if (d?.sevenDay == null || !resets || resets <= now) return put("graphite.week", null);
      const start = resets - WEEK_MS, schedule = readSchedule(shared);
      // With `seen` the peak is judged over all sessions: it alone knows of a reset inside the week.
      const own = d.week?.resets === resets ? d.week : null;
      const pct = own?.seen && own.peak != null ? own.peak : Math.max(d.sevenDay, own?.peak ?? 0);
      const at = Math.max(0, ...Object.values(d.week?.seen ?? {}).map((x) => x?.[1] ?? 0)) || null;
      const p = pace(pct, resets, now, WEEK_MS, undefined, schedule);
      put("graphite.week", {
        pct, resets, start, at, even: Math.round(evenAt(start, resets, now, undefined, schedule) * 10) / 10,
        projected: p?.projected == null ? null : Math.round(p.projected), runsOutAt: p?.runsOutAt ? Math.round(p.runsOutAt / 600000) * 600000 : null,
        level: p ? verdict(p).level : "ok",
      });
      if (say) notify({ title: "Claude week", body: `${pct}% used` });
    });
  }

  // Repositories one and two folders deep in the projects folder; not worktrees or hidden ones.
  projects(cx) {
    const root = this.parked = projectsDir();
    cx.spawn(async () => {
      if (!root || same(root, homeDir())) return;
      const r = await python(["-X", "utf8", `${appHome()}/mods/graphite-data/projects.py`, root, ...(shared("projects.pinned") ?? [])]);
      try { put("graphite.projects", JSON.parse(r.stdout)); } catch {}
    });
  }

  recapFocused(cx) {
    const a = agents().find((x) => x.focused);
    const info = a && (shared("graphite.info") ?? {})[a.address];
    if (!a || !info?.transcript) return notify({ title: "Clear and recap", body: "This works in a Claude Code chat." });
    if (a.status === "working" || a.status === "blocked") return notify({ title: "Clear and recap", body: "Claude is still busy here." });
    if (shared("graphite.recap")) return;
    recap(cx, a, info.transcript);
  }

  render(cx) {
    // Drawn again when the focus or the page changes. Shared state cannot be written while drawing.
    if (this.trail) { focused(); layout(); cx.spawn(async (cx) => { await cx.sleep(0); this.follow(); }); }
    return div();
  }
}
