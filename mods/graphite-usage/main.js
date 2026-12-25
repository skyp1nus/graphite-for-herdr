// The usage page: will Claude's weekly limit last, what used it, and where the tokens went. It is
// the child "usage-page" of the layout's stack "pages"; graphite-bar draws the header above it.
//
//   restore()   the figures of the last collection, shown at once
//   collect()   runs collect.mjs (Claude Code on this computer) and reduces its answer: when the
//               page comes up, every EVERY while it is shown, and on the command `refresh`
//   week()      the limit: the sentence, the chart with its inspector, the legend
//   spent()     the period's tokens: the bars and the projects
//   lists()     the biggest sessions, the models, the calendar
//
// Shared: reads `graphite.week` (a newer reading of the limit); reads and writes `names.hidden`.
// Commands: refresh, names, day, week, month, all.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, exec, home, layout, nextCommand, readTextFile, setShared, settings, shared, writeTextFile, window as app } from "herdr";
import { find, glyph, hidden, icon, letter, pal } from "./kit.js";
import { cleanPrices, cleanRules, PRICES, RULES } from "./model-rules.js";
import { AGENT_IDS } from "./usage-agents.js";
import { readSchedule } from "./forecast-schedule.js";
import { HOUR_MS } from "./pace.js";
import { SCRATCH_KEY } from "./reduce.js";
import { adopt, barName, barTicks, heat, modelRows, order, projectRows, RANGES, reduce, scale, sessionRows, stack, tokenWords } from "./page.js";
import { days, inspect, labels, legend, scales, weekModel } from "./week.js";
import { change, clock, date, hero, money, paceWords, pastStamp, perHour, points, sessionTitle, share, tok, weekday } from "./words.js";
import { shapes } from "./shapes.js";

const EVERY = 5 * 60_000, TICK = 60_000, TIMEOUT = 120_000;
const STATE = () => `${home()}/.local/state/herdr-usage`;
const COLLECTOR = () => `${appHome()}/mods/graphite-usage/collect.mjs`;
const FLAGS = ["--no-devcontainers", "--no-quotas", ...AGENT_IDS.filter((a) => a !== "claude").map((a) => `--no-${a}`)];
// The burn rates of a collection are "now" for this long.
const RECENT_MS = 15 * 60_000;
const CHART_H = 260, AXIS = 44, BARS_H = 192, BARS_AXIS = 40, PROJECTS_MOST = 6;
// Projects past the design's three, and all the ones too small for a color.
const MORE_COLORS = ["#5a8fd8", "#b39236"], REST = "#45454b";
const RAMP = ["#ffffff0d", "#36363b", "#55555c", "#7c7c84", "#ababb3", "#f5f5f7"];

const alpha = (hex, f) => hex + Math.round(f * 255).toString(16).padStart(2, "0");
// A color as seen at 45% over the page: a line whose segments overlap must stay opaque.
const faded = (hex, under) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.45 + parseInt(under.slice(i, i + 2), 16) * 0.55).toString(16).padStart(2, "0")).join("");
const text = (s, size, height, color) => { const el = div().text_size(size).line_height(`${height}px`).child(s); return color ? el.text_color(color) : el; };
const line = (s, size, height, color) => text(s, size, height, color).whitespace_nowrap();
// Column widths in whole px that add up to `w`.
const split = (w, parts) => { const out = parts.map((f) => Math.floor(w * f)); out[0] += w - out.reduce((a, x) => a + x, 0); return out; };
const swatch = (color) => div().size(10).flex_none().rounded(3).bg(color);
const full = (path, color) => window.paint_path(path, color).absolute().top(0).left(0).size_full();

export default class Usage extends View {
  init(_props, cx) {
    this.size = checking() ? { width: 1200, height: 800 } : null;
    this.snap = null;
    this.version = 0;
    this.range = localStorage.getItem("range") ?? "week";
    if (!RANGES.some((r) => r.id === this.range)) this.range = "week";
    this.open = false;      // the project table shows all of them
    this.busy = false;
    this.failed = null;
    this.tried = null;      // the reading that was still the newest after a look for a newer one
    this.lastCollect = 0;
    this.hour = null;       // a time under the pointer on the chart
    this.bar = null;        // a bar under the pointer
    this.paths = null;      // { key, w, ...shapes() }
    this.wanted = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      await this.restore();
      this.ready = true;
      cx.notify();
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "refresh") cx.spawn((cx) => this.collect(cx));
        else if (c === "names") this.flip();
        else if (RANGES.some((r) => r.id === c)) this.pick(c, cx);
      }
    });
    // The ages in the words, and the next collection (render() starts it).
    cx.timer.every(TICK, (cx) => { if (this.awake()) cx.notify(); });
  }

  shown() {
    const pages = find(layout(), "pages");
    return !pages || pages.active === "usage-page";
  }
  awake() { return this.shown() && app()?.visible !== false && app()?.active !== false; }
  flip() { setShared("names.hidden", !hidden()); }
  pick(id, cx) {
    this.range = id; this.open = false; this.bar = null;
    localStorage.setItem("range", id);
    cx.notify();
  }

  // ---------------------------------------------------------------- the data

  async restore() {
    for (const file of ["graphite-view.json", "view.json"]) {
      try {
        const body = await readTextFile(`${STATE()}/${file}`), snap = adopt(JSON.parse(body ?? "null"));
        if (file === "graphite-view.json") this.saved = body;
        if (!snap) continue;
        this.take(snap);
        // agent-usage's snapshot may count more than Claude here: only shown until ours is made.
        if (!snap.borrowed) this.lastCollect = snap.at;
        return;
      } catch { /* unreadable: the next, or the collection */ }
    }
  }

  take(snap) {
    this.snap = snap;
    this.version++;
    const c = pal(), palette = [...c.project, ...MORE_COLORS];
    this.order = order(snap);
    this.colors = new Map(this.order.map((k) => [k, k === SCRATCH_KEY ? c.other : palette.shift() ?? REST]));
    this.memo = null;
  }

  async collect(cx) {
    if (this.busy || checking()) return;
    this.busy = true;
    this.failed = null;
    this.lastCollect = Date.now();
    cx.notify();
    const before = this.model(Date.now()).at ?? null;
    try {
      const r = await exec("node", [COLLECTOR(), ...FLAGS], { timeout: TIMEOUT });
      if (r.code !== 0) throw new Error((r.stderr ?? "").trim().match(/^\w*Error(?: \[\w+\])?: .+/m)?.[0] ?? `the collector stopped with code ${r.code}`);
      await cx.sleep(0);
      const doc = JSON.parse(r.stdout);
      if (!Array.isArray(doc?.rows)) throw new Error("the collector's answer has no rows");
      const snap = await reduce(doc, Date.now(), cleanRules(shared(RULES)), cleanPrices(shared(PRICES)), () => cx.sleep(0));
      this.take(snap);
      await this.save(JSON.stringify(snap));
    } catch (e) {
      this.failed = String(e?.message ?? e).split("\n")[0];
    } finally {
      this.busy = false;
      const at = this.model(Date.now()).at ?? null;
      this.tried = at === before ? at ?? "none" : null;
      cx.notify();
    }
  }

  async save(body) {
    const file = `${STATE()}/graphite-view.json`;
    try { await writeTextFile(file, body, this.saved ?? null); }
    catch {
      // Another copy of the page wrote it meanwhile.
      try { await writeTextFile(file, body, await readTextFile(file)); } catch { return; }
    }
    this.saved = body;
  }

  // While the page is shown and Herdr is the active app. Called from render, so the task starts after it.
  due(cx) {
    if (!this.ready || this.busy || this.queued || !this.awake() || Date.now() - this.lastCollect < EVERY) return;
    this.queued = true;
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      this.queued = false;
      await this.collect(cx);
    });
  }

  // The limit now, worked out again once a minute and for a new reading.
  model(now) {
    const read = shared("graphite.week") ?? null, schedule = readSchedule(shared);
    const key = [this.version, read?.at, read?.pct, read?.resets, Math.floor(now / 60_000), JSON.stringify(schedule)].join("|");
    if (this.memo?.key !== key) this.memo = { key, model: weekModel(this.snap?.week, read, now, schedule) };
    return this.memo.model;
  }

  // The chart's paths, made in a task. The old ones stay until the new ones are there.
  chart(cx, m, w) {
    const key = [this.version, w, m.state, m.stale, m.at, m.pct, m.stale ? 0 : m.runsOutAt, m.stale ? 0 : Math.floor(m.now / 600_000)].join("|");
    if (this.paths?.key !== key && this.wanted !== key) {
      this.wanted = key;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        if (this.wanted !== key) return;
        this.paths = { key, w, ...shapes(m, w, CHART_H) };
        cx.notify();
      });
    }
    return this.paths?.w === w ? this.paths : null;
  }

  color(key) { return key === null ? REST : this.colors.get(key) ?? REST; }
  name(key) {
    if (key === null) return "Smaller projects";
    if (!hidden()) return this.snap.projects[key]?.name || "Unnamed folder";
    const i = Math.max(0, this.order.indexOf(key));
    return `Project ${letter(i)}${i >= 26 ? Math.floor(i / 26) + 1 : ""}`;
  }

  // ---------------------------------------------------------------- the page

  render(cx) {
    this.due(cx);
    const zoom = Number(settings()?.zoom) || 1;
    const root = div().id("gu-root").size_full().on_size_change((size, cx) => {
      if (this.size && Math.abs(this.size.width - size.width) < 0.5) return;
      this.size = size;
      cx.notify();
    });
    if (!this.size) return root;
    const width = Math.floor(this.size.width / zoom), outer = Math.min(1408, width), inner = Math.max(240, outer - 48);
    const body = v_flex().flex_none().w(outer).ml(Math.floor((width - outer) / 2)).px(24).pt(12).pb(40).gap(40);
    if (this.snap) {
      const now = Date.now(), rv = this.snap.ranges[this.range];
      body.child(this.week(cx, this.model(now), now, inner, zoom)).child(this.spent(rv, inner)).child(this.lists(rv, now, inner));
    } else body.child(this.empty());
    return root.child(v_flex().id("gu-scroll").size_full().overflow_y_scrollbar().text_size(13).line_height("16px").text_color(pal().fg).child(body));
  }

  empty() {
    const c = pal();
    if (!this.failed) return h_flex().h(120).gap(10).items_center().child(glyph("working", 16)).child(line("Reading what Claude used on this computer", 13, 16, c.muted));
    return v_flex().gap(6).items_start()
      .child(text("The usage could not be read", 26, 32).font_semibold())
      .child(text(this.failure(), 13, 20, c.text2).max_w(480))
      .child(this.readButton("Try again"));
  }
  failure() { return hidden() ? "The collector failed. Show names to see why." : this.failed; }

  readButton(words) {
    const c = pal();
    return h_flex().id("gu-read").h(32).mt(8).px(14).gap(8).items_center().flex_none().rounded(8).bg(c.fg).text_color(c.canvas).font_semibold()
      .when(!this.busy, (el) => el.cursor_pointer().hover((s) => s.bg("#ffffff")).on_click((_e, cx) => cx.spawn((cx) => this.collect(cx))))
      .child(this.busy ? icon("refresh", 14, c.canvas).spin(1000) : icon("refresh", 14, c.canvas))
      .child(line(this.busy ? "Reading" : words, 13, 16));
  }

  // ---------------------------------------------------------------- the week's limit

  week(cx, m, now, inner, zoom) {
    const c = pal(), h = hero(m, now), wide = inner >= 760, button = m.stale || m.state === "none";
    const said = v_flex().gap(6).items_start().when(wide, (el) => el.flex_1().min_w(0))
      .child(text(h.one, 26, 32).font_semibold())
      .child(text(h.two, 13, 20, c.text2).max_w(480));
    if (button) said.child(this.readButton("Read limits now"));
    if (button && !this.busy && this.tried === (m.at ?? "none")) said.child(text("Nothing newer yet. Claude Code saves its limits when an agent answers.", 12, 16, c.muted).pt(4));
    if (this.failed && !this.busy) said.child(text(`The last refresh failed. ${this.failure()}`, 12, 16, c.delText).max_w(480).pt(4));
    const top = (wide ? h_flex().items_end().justify_between().gap(40) : v_flex().gap(16)).child(said);
    if (m.state === "none") return top;
    const fg = m.stale ? c.muted : c.fg;
    top.child(h_flex().flex_none().items_end().gap(14)
      .child(line(`${Math.round(m.pct)}%`, 48, 48, fg).font_semibold())
      .child(v_flex().pb(4).text_color(c.muted)
        .child(line(m.stale ? `used ${pastStamp(m.at, now).startsWith("today") ? "" : "on "}${pastStamp(m.at, now)}` : "of the weekly limit used", 12, 17, fg))
        .child(line(paceWords(m), 12, 17))));
    const w = Math.max(120, inner - AXIS), names = days(m, w);
    const axis = div().relative().h(14).w(w).text_color(c.muted);
    for (const d of names.names) axis.child(line(d.text, 11, 14).absolute().top(0).left(d.left));
    axis.child(line(names.reset, 11, 14).absolute().top(0).right(0));
    return v_flex().gap(20).child(top).child(v_flex().gap(8).child(this.plot(cx, m, w, zoom)).child(axis)).child(this.key(m, now));
  }

  plot(cx, m, w, zoom) {
    const c = pal(), H = CHART_H, { x, y } = scales(m, w, H), p = this.chart(cx, m, w), dim = m.stale;
    const box = div().id("gu-week").relative().w(w).h(H).flex_none().cursor_crosshair()
      .accessibility_label(`Share of the weekly limit used: ${Math.round(m.pct)}%, ${paceWords(m)}`);
    const zone = (a, b, color) => box.child(div().absolute().top(0).left(x(a)).w(Math.max(1, x(b) - x(a))).h(H).bg(color));
    const rule = (at, color) => box.child(div().absolute().top(0).left(x(at)).w(1).h(H).bg(color));
    const dot = (at, v, color) => box.child(div().absolute().left(x(at) - 6).top(y(v) - 6).size(12).rounded(6).border(2).border_color(c.canvas).bg(color));
    for (const [a, b] of m.nights) zone(a, b, "#ffffff09");
    for (const v of [100, 50, 0]) {
      box.child(div().absolute().left(0).top(y(v) - 0.5).w(w).h(1).bg("#ffffff1a"));
      box.child(line(v ? `${v}%` : "0", 11, 14, c.muted).absolute().left(w + 8).top(y(v) - 7).w(36).text_right());
    }
    if (m.dryFrom) zone(m.dryFrom, m.end, "#ff42451a");
    if (m.stale) zone(m.at, m.now, "#ffffff12");
    if (p) {
      p.bands.forEach((band, b) => {
        const color = this.color(m.top[b] ?? null);
        if (band) box.child(full(band, alpha(color, (color === c.other || color === REST ? 0.85 : 0.78) * (dim ? 0.45 : 1))));
      });
      if (p.seams) box.child(full(p.seams, c.canvas));
      if (p.top) box.child(full(p.top, dim ? faded(c.fg, c.canvas) : c.fg));
      box.child(full(p.pace, c.muted));
      if (p.forecast) box.child(full(p.forecast, m.dryFrom ? c.red : c.text2));
    }
    if (m.stale) rule(m.now, "#ffffff80");
    // The hour under the pointer can be one of the week before: a reset moves the chart.
    const hour = this.hour !== null && this.hour >= m.start && this.hour <= m.end ? this.hour : null;
    if (hour !== null) rule(Math.min(hour, m.end - 1), "#ffffff80");
    dot(m.at, m.pct, dim ? faded(c.fg, c.canvas) : c.fg);
    if (m.dryFrom) dot(m.dryFrom, 100, c.red);
    for (const l of labels(m, w, H)) {
      const el = v_flex().absolute().top(l.top).left(l.left).text_color(l.id === "dry" ? c.delText : l.id === "now" ? c.fg : c.text2);
      if (l.right) el.left("auto").right(w - l.left - l.w).items_end();
      l.lines.forEach((s, i) => {
        const row = text(s, 12, l.id === "dry" ? 17 : 16);
        el.child((l.wrap ? row.w(l.w) : row.whitespace_nowrap()).when(l.id === "now" || (l.id === "dry" && !i), (d) => d.font_semibold()));
      });
      box.child(el);
    }
    if (hour !== null) box.child(this.inspector(inspect(m, hour), x(hour), w));
    return box.on_mouse_move((e, cx) => {
      const at = (e.local_position?.x ?? 0) / zoom / w * (m.end - m.start);
      const hour = m.start + Math.round(Math.max(0, Math.min(m.end - m.start, at)) / HOUR_MS) * HOUR_MS;
      if (hour !== this.hour) { this.hour = hour; cx.notify(); }
    }).on_hover((on, cx) => { if (!on && this.hour !== null) { this.hour = null; cx.notify(); } });
  }

  inspector(r, px, w) {
    const c = pal(), pct = (v) => `${Math.round(v)}%`;
    const rows = [
      r.used !== null && [c.fg, "Used", pct(r.used)],
      ...r.bands.map(([key, v]) => [this.color(key), this.name(key), pct(v)]),
      r.forecast !== null && [this.model(Date.now()).dryFrom ? c.red : c.text2, "Forecast", r.forecast === "out" ? "Out" : pct(r.forecast)],
      [c.muted, "Even pace", pct(r.even)],
    ].filter(Boolean);
    return this.tip(`${weekday(r.time)}, ${clock(r.time)}`, rows, 176).top(10).left(px > w * 0.685 ? px - 188 : px + 12);
  }

  tip(title, rows, width) {
    const c = pal();
    return v_flex().absolute().w(width).px(12).py(10).gap(5).rounded(10).bg(c.popover).border(1).border_color("#ffffff1a").shadow_lg()
      .child(line(title, 11, 14, c.muted).truncate())
      .children(rows.map(([color, name, v]) => h_flex().items_center().gap(8)
        .child(div().w(10).h(3).flex_none().rounded(2).bg(color))
        .child(line(name, 12, 16, c.text2).flex_1().min_w(0).truncate())
        .child(line(v, 12, 16).flex_none().font_semibold())));
  }

  key(m, now) {
    const c = pal(), row = h_flex().flex_wrap().items_center().gap_x(28).gap_y(8);
    for (const x of legend(m, now - this.snap.at < RECENT_MS ? this.snap.recent : null)) {
      row.child(h_flex().items_center().gap(8).min_w(0).child(swatch(this.color(x.key)))
        .child(line(this.name(x.key), 12, 16).font_medium().truncate())
        .child(line([points(x.v), perHour(x.rate)].filter(Boolean).join(", "), 12, 16, c.muted).flex_none()));
    }
    const nights = readSchedule(shared) ? "Hours outside your schedule don’t count toward pace." : "Nights from 00 to 08 don’t count toward pace.";
    return row.child(text([m.onePercent ? `1% is about $${m.onePercent >= 1 ? (Math.round(m.onePercent * 10) / 10).toFixed(2) : m.onePercent.toFixed(2)}.` : "", nights].filter(Boolean).join(" "), 12, 16, c.muted).flex_grow(1).text_right());
  }

  // ---------------------------------------------------------------- the period

  spent(rv, inner) {
    const c = pal(), masked = hidden();
    const tabs = h_flex().flex_none().h(32).p(2).gap(2).rounded(8).bg(c.field).children(RANGES.map((r) => {
      const on = r.id === this.range;
      return h_flex().id(`gu-range-${r.id}`).h(28).px(12).items_center().rounded(6).cursor_pointer().text_color(on ? c.fg : c.icon)
        .when(on, (el) => el.bg(c.seg)).when(!on, (el) => el.hover((s) => s.bg(c.hover).text_color(c.fg)))
        .on_click((_e, cx) => this.pick(r.id, cx)).child(line(r.label, 12, 16).font_medium());
    }));
    const eye = h_flex().id("gu-names").relative().size(32).flex_none().items_center().justify_center().rounded(8).cursor_pointer()
      .when(masked, (el) => el.bg(c.selected)).hover((s) => s.bg(masked ? c.selected : c.hover)).tooltip(masked ? "Show names" : "Hide names")
      .on_click(() => this.flip()).child(icon("eye", 16, c.text2))
      .when(masked, (el) => el.child(svg("mods/graphite-usage/slash.svg").absolute().top(8).left(8).size(16).text_color(c.text2)));
    const cost = [change(rv.prev), rv.cost > 0 ? `${money(rv.cost)} at API prices` : ""].filter(Boolean).join(", ");
    const head = h_flex().flex_wrap().items_center().gap_x(20).gap_y(12).child(tabs)
      .child(h_flex().items_baseline().gap(8).child(line(`${tok(rv.T)} tokens`, 17, 22).font_semibold()).child(line(cost, 13, 16, c.muted)))
      .child(line(rv.sub == null ? "" : `Subagents used ${share(rv.sub) || "0%"}`, 12, 16, c.muted).flex_grow(1).text_right())
      .child(eye);
    const el = v_flex().gap(24).child(head);
    if (rv.empty) return el.child(text(RANGES.find((r) => r.id === rv.id).empty, 13, 16, c.muted));
    const two = inner >= 888, w = two ? Math.floor((inner - 48) / 2) : inner;
    return el.child((two ? h_flex().items_start().gap(48) : v_flex().gap(32)).child(this.bars(rv, w)).child(this.projects(rv, w)));
  }

  bars(rv, w) {
    const c = pal(), plot = w - BARS_AXIS, n = rv.bars.length, col = plot / n, { px, lines } = scale(rv.most, BARS_H);
    const thick = Math.max(1, Math.min(24, Math.round(col * 0.64))), ticks = barTicks(rv, col), last = rv.segKeys.length;
    const key = (s) => (s < last ? rv.segKeys[s] : null);
    const box = div().relative().flex_none().w(w).h(212);
    for (const v of lines) {
      const at = Math.round(BARS_H - v * px);
      box.child(div().absolute().left(0).top(at).w(plot).h(1).bg("#ffffff1a")).child(line(tok(v), 11, 14, c.muted).absolute().right(0).top(at - 7).w(38).text_right());
    }
    box.child(div().absolute().left(0).top(BARS_H - 1).w(plot).h(1).bg("#ffffff33"));
    rv.bars.forEach((b, i) => {
      const parts = stack(b, px);
      box.child(div().id(`gu-bar-${i}`).absolute().left(i * col).top(0).w(col).h(212).rounded(Math.min(8, col / 3))
        .when(this.bar === i, (el) => el.bg("#ffffff0d"))
        .on_hover((on, cx) => { if (on ? this.bar !== i : this.bar === i) { this.bar = on ? i : null; cx.notify(); } })
        .child(v_flex().absolute().left((col - thick) / 2).bottom(20).w(thick).gap(2)
          .children(parts.map((s, j) => div().w(thick).h(s.h).flex_none().bg(this.color(key(s.seg))).when(!j, (el) => el.rounded_t(Math.min(4, thick / 3)))))));
      const mid = (i + 0.5) * col;
      if (ticks[i]) box.child(h_flex().absolute().left(n <= 7 ? mid - 30 : Math.max(0, mid - 30)).top(198).w(60).when(mid >= 30 || n <= 7, (el) => el.justify_center()).child(line(ticks[i], 11, 14, c.muted)));
    });
    const bar = this.bar === null ? null : rv.bars[this.bar];
    if (bar) {
      const rows = bar.segs.map((v, s) => [v, s]).filter(([v]) => v > 0).reverse().map(([v, s]) => [this.color(key(s)), this.name(key(s)), tok(v)]);
      const mid = (this.bar + 0.5) * col;
      box.child(this.tip(barName(rv, this.bar), rows.length ? rows : [["#ffffff00", "No tokens", ""]], 192).top(0).left(mid > plot * 0.55 ? mid - 220 : mid + 28));
    }
    return box;
  }

  // A row of a table: cells are [element, width, right aligned].
  row(cells, last, pad = 9) {
    return h_flex().items_start().py(pad).when(!last, (el) => el.border_b(1).border_color("#ffffff14"))
      .children(cells.map(([el, w, right]) => h_flex().w(w).flex_none().min_w(0).when(Boolean(right), (d) => d.justify_end()).child(el)));
  }

  projects(rv, w) {
    const c = pal(), { rows, more, folds: count } = projectRows(rv, this.snap.projects, PROJECTS_MOST, this.open);
    const sizes = split(w, [0.46, 0.18, 0.2, 0.16]), num = (s, color) => line(s, 13, 16, color);
    const cells = (name, p, color) => [[name, sizes[0]], [num(tok(p.T), color), sizes[1], true], [num(money(p.cost), c.muted), sizes[2], true], [num(share(p.share), color), sizes[3], true]];
    const head = (s) => line(s, 11, 14, c.muted).font_medium();
    const table = v_flex().flex_none().w(w)
      .child(this.row([[head("Project"), sizes[0]], [head("Tokens"), sizes[1], true], [head("API price"), sizes[2], true], [head("Share"), sizes[3], true]], false, 0).pb(8));
    rows.forEach((p, i) => {
      const mark = p.mark && !hidden() ? p.mark : "";
      const name = h_flex().flex_1().min_w(0).pr(12).items_center().gap(10).child(swatch(this.color(p.key)))
        .child(line(this.name(p.key), 13, 16).font_medium().min_w(0).truncate())
        .when(Boolean(mark), (el) => el.child(line(mark, 13, 16, c.muted).min_w(0).truncate()));
      table.child(this.row(cells(name, p), i === rows.length - 1 && !count));
    });
    if (!count) return table;
    const name = h_flex().items_center().gap(10).child(more ? swatch(REST) : div().size(10).flex_none()).child(line(more ? `${more.n} more` : "Show fewer", 13, 16, c.muted).font_medium());
    return table.child(this.row(more ? cells(name, more, c.muted) : [[name, w]], true).id("gu-more").cursor_pointer().hover((s) => s.bg(c.hover))
      .on_click((_e, cx) => { this.open = !this.open; cx.notify(); }));
  }

  // ---------------------------------------------------------------- the lists

  lists(rv, now, inner) {
    const n = inner >= 996 ? 3 : inner >= 648 ? 2 : 1, w = Math.floor((inner - 48 * (n - 1)) / n);
    return h_flex().flex_wrap().items_start().gap_x(48).gap_y(32)
      .child(this.sessions(rv, now, w)).child(this.models(rv, w)).child(this.calendar(w));
  }
  heading(s) { return text(s, 15, 20).font_semibold(); }

  sessions(rv, now, w) {
    const c = pal(), el = v_flex().flex_none().w(w).gap(8).child(this.heading("Biggest sessions")), rows = sessionRows(rv, now);
    if (!rows.length) return el.child(line("None in this period", 13, 16, c.muted));
    const sizes = split(w, [0.66, 0.16, 0.18]);
    return el.child(v_flex().children(rows.map((s, i) => this.row([
      [v_flex().flex_1().min_w(0).pr(12).gap(2)
        .child(line(hidden() ? `Session ${s.n}` : sessionTitle(s.title), 13, 16).font_medium().truncate())
        .child(line(`${this.name(s.key)}, ${s.day}`, 11, 14, c.muted).truncate()), sizes[0]],
      [line(tok(s.tok), 13, 16), sizes[1], true], [line(money(s.cost), 13, 16, c.muted), sizes[2], true],
    ], i === rows.length - 1))));
  }

  models(rv, w) {
    const c = pal(), el = v_flex().flex_none().w(w).gap(8).child(this.heading("Models and tokens")), { rows, more } = modelRows(rv);
    if (!rows.length) return el.child(line("None in this period", 13, 16, c.muted));
    const sizes = split(w, [0.6, 0.4]);
    const row = (name, v, last, color) => this.row([[line(name, 13, 16, color).font_medium().min_w(0).truncate(), sizes[0]], [line(v, 13, 16, color), sizes[1], true]], last);
    return el.child(v_flex()
      .children(rows.map((m, i) => row(m.name, share(m.share), !more && i === rows.length - 1)))
      .when(Boolean(more), (d) => d.child(row(`${more.n} more`, more.small ? "under 1%" : share(more.share), true, c.muted))))
      .child(text(tokenWords(rv.tokens), 12, 18, c.muted).pt(4));
  }

  calendar(w) {
    const c = pal(), year = this.snap.year, r = year.records;
    const el = v_flex().flex_none().w(w).gap(14).child(this.heading(r.days ? `Active ${r.active} of ${r.days} days` : "No active days yet"));
    if (!r.days) return el;
    // 18 px cells while the weeks fit beside the two records, smaller ones after that.
    const room = Math.max(90, w - 32 - 24 - 124), weeks = Math.ceil(r.days / 7) + 1;
    const cell = Math.max(10, Math.min(18, Math.floor(room / weeks) - 3)), columns = heat(year, Math.floor((room + 3) / (cell + 3)));
    const fact = (name, v) => v_flex().gap(2).child(line(name, 11, 14, c.muted)).child(line(v, 13, 16).font_medium());
    return el.child(h_flex().items_start().gap(24)
      .child(h_flex().flex_none().gap(8)
        .child(v_flex().w(24).gap(3).children(["Mon", "", "Wed", "", "Fri", "", "Sun"].map((d) => line(d, 11, cell, c.muted).h(cell))))
        .child(h_flex().gap(3).children(columns.map((days, i) => v_flex().gap(3).children(days.map((d, k) => {
          const box = div().id(`gu-day-${i}-${k}`).size(cell).flex_none();
          return d.step === null ? box : box.rounded(cell >= 16 ? 4 : 3).bg(RAMP[d.step]).tooltip(d.name);
        }))))))
      .child(v_flex().flex_none().gap(14)
        .when(Boolean(r.busiest), (d) => d.child(fact("Busiest day", `${date(r.busiest.day)}, ${tok(r.busiest.T)}`)))
        .child(fact("Longest streak", `${r.streak} day${r.streak === 1 ? "" : "s"}`))));
  }
}
