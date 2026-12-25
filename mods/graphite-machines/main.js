// "Add machine": the hosts of ~/.ssh/config, each added with one click (`hc machine add`), the machines that
// are added already, and a field for any other address. What a machine needs first (a password, a new host
// key, Herdr installed there) is a note with the command to run in a terminal; the list notices when it is done.
// Opened with run("mod.open", { name: "graphite-machines" }): a dialog without a frame over the whole window
// (Herdr dims it), so the card can sit where the design has it. Changed from Herdr's machine-add (Apache-2.0), see NOTICE.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, TextView } from "gpui-base";
import { checking, closeOverlay, exec, hc, home, props, readTextFile, run, settings, window as app } from "herdr";
import { glyph, hidden, icon, iconButton, pal } from "./kit.js";
import { includePaths, isIt, masked, parseConfig, rowsOf } from "./ssh.js";
import { addCommand, errorOf, faultOf, lingerCommand, loginCommand } from "./words.js";

const WIDTH = 560, TOP = 96, EDGE = 16, EVERY = 3000;
const LIT = "#ffffff2b"; // a button under the pointer
const stop = (_e, cx) => cx.stop_propagation();
const read = (path) => readTextFile(path).catch(() => null);

async function files(value) {
  const found = [];
  for (const { path, pattern } of includePaths(value, home())) {
    if (!pattern) { found.push(path); continue; }
    // From a Windows program, Git's sh gets the pattern already expanded, one argument per file, unless a space made
    // it quoted: then sh expands it. So read every argument, never split one at its spaces.
    const r = await exec("sh", ["-c", 'IFS=; for p in "$@"; do for f in $p; do [ -f "$f" ] && printf "%s\\n" "$f"; done; done', "sh", path]).catch(() => null);
    found.push(...(r?.stdout ?? "").split("\n").filter(Boolean));
  }
  return found;
}

export default class Machines extends View {
  init(_props, cx) {
    this.hosts = null; // null: not read yet
    this.added = []; // `machines` of `hc machine ls --json`
    this.state = {}; // target -> "adding" | what faultOf() says
    this.pending = new Set(); // targets that may still be added from a terminal
    this.macs = {}; // target -> { name, core, open } for an added Mac
    this.copied = null;
    this.typed = "";
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "user@host" });
    this.input.on("change", (_e, cx) => { this.typed = this.input.value(); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.add(this.typed, cx));
    this.input.on("focus", (_e, cx) => { this.writing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.writing = false; cx.notify(); });
    this.input.focus();
    if (checking()) return;
    // The app may still be giving the keyboard to what was under the dialog.
    cx.timer.after(600, () => { if (!this.gone) this.input.focus(); });
    cx.spawn(async (cx) => {
      const hosts = await parseConfig(await read(`${home()}/.ssh/config`), { files, read });
      await this.refresh();
      this.hosts = hosts;
      cx.notify();
    });
    cx.timer.every(EVERY, (cx) => {
      if ((!this.pending.size && !this.added.length) || this.asking || app()?.visible === false) return;
      this.asking = true;
      cx.spawn(async (cx) => {
        try { await this.refresh(); cx.notify(); } finally { this.asking = false; }
      });
    });
  }

  async refresh() {
    const r = await hc(["machine", "ls", "--json"]).catch(() => null), before = new Set(this.added.map((m) => m.name));
    try {
      if (r?.code !== 0) return;
      this.added = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary);
    } catch { return; }
    // The sidebar shows it at once.
    if (this.known && this.added.some((m) => !before.has(m.name))) run("graphite-data.machines");
    this.known = true;
    for (const target of [...this.pending]) if (this.machine(target)) await this.done(target);
  }

  machine(target) { return this.added.find((m) => isIt(m, target)); }

  async done(target) {
    this.pending.delete(target);
    delete this.state[target];
    if (this.typed.trim() === target) { this.input.set_value(""); this.typed = ""; }
    await this.checkMac(target);
  }

  add(target, cx) {
    target = target.trim();
    if (!target || this.state[target] === "adding") return;
    this.pending.delete(target);
    this.state[target] = "adding";
    cx.notify();
    cx.spawn(async (cx) => {
      if (!this.machine(target)) {
        const error = errorOf(await hc(["machine", "add", target, "--json"]).catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) })));
        if (error) {
          this.state[target] = faultOf(error);
          if (this.state[target].waits) this.pending.add(target);
        }
      }
      const failed = this.state[target] !== "adding";
      await this.refresh();
      if (!failed) await this.done(target);
      cx.notify();
    });
  }

  // macOS asks on its own screen before anything reads Desktop, Documents or Downloads, and the asking
  // program waits: say so once, with the way to allow it for good.
  async checkMac(target) {
    const m = this.machine(target);
    if (!m) return;
    const r = await exec("sh", ["-c", 'uname; command -v herdr-core || echo "$HOME/.local/bin/herdr-core"'], { on: m.name }).catch(() => null);
    const [os, core] = (r?.stdout ?? "").trim().split("\n");
    if (os === "Darwin") this.macs[target] = { name: m.name, core: core ?? "~/.local/bin/herdr-core" };
  }

  shut() { this.gone = true; closeOverlay(props().overlay); }

  // ---- Views

  button(id, label, click, c) {
    return h_flex().id(id).h(28).px(14).flex_none().items_center().justify_center().rounded(7).bg(c.button).cursor_pointer().text_size(12).font_medium()
      .hover((s) => s.bg(LIT)).on_click((_e, cx) => click(cx)).child(label);
  }

  // `shown`: the command as it is shown while names are hidden; Copy takes the real one.
  note(id, { title, text, command, shown = command, said, more }, c) {
    const html = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return v_flex().p(12).gap(8).rounded(10).bg("#ffffff0d").text_size(12).line_height("17px")
      .child(v_flex().min_w(0)
        .child(div().font_semibold().child(title))
        .when(Boolean(text), (el) => el.child(div().text_color(c.text2).child(text)))
        .when(Boolean(said) && !hidden(), (el) => el.child(v_flex().pt(2).text_size(11).line_height("15px").text_color(c.muted)
          .children(said.split("\n").filter((l) => l.trim()).slice(0, 6).map((l, i) => TextView.html(`${id}-said-${i}`, `<span>${html(l)}</span>`).selectable(true))))))
      .when(Boolean(command), (el) => el.child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().px(10).py(6).rounded(7).bg(c.canvas).font_family(settings()?.font_family ?? "JetBrains Mono").line_height("16px").child(shown))
        .child(this.button(`${id}-copy`, this.copied === id ? "Copied" : "Copy", (cx) => { cx.write_to_clipboard(command); this.copied = id; cx.notify(); }, c).min_w(64).px(12))))
      .when(Boolean(more), (el) => el.child(more));
  }

  // What there is to say about a target: why it was not added, or what an added machine still needs.
  notes(target, name, m, c) {
    const st = this.state[target], mac = this.macs[target], out = [], secret = hidden(), id = `machine-note-${target}`;
    const alias = name.toLowerCase().replace(" ", "-");
    if (st && st !== "adding" && !m) out.push(this.note(id, { ...st, command: st.waits ? addCommand(target) : null, shown: secret ? addCommand(alias) : undefined }, c));
    if (m?.state === "needs_login") out.push(this.note(`${id}-login`, { title: "This server asks you to log in again.", text: "Run this in your own terminal.", command: loginCommand(m.name), shown: secret ? loginCommand(alias) : undefined }, c));
    if (m?.keeps_running_after_logout === false) out.push(this.note(`${id}-linger`, {
      title: "Agents here stop when you disconnect.", text: "Run this on the server once to keep them going.",
      command: lingerCommand(m.logout_linger_user), shown: secret ? lingerCommand("user") : undefined,
    }, c));
    if (mac) out.push(this.note(`${id}-mac`, {
      title: "This is a Mac: allow its folders once.",
      text: "macOS asks on its own screen before an agent reads Desktop, Documents or Downloads, and waits for an answer. Give herdr-core Full Disk Access there and it stops asking: press + in the list and pick this file.",
      command: mac.core, shown: secret ? "~/.local/bin/herdr-core" : undefined,
      more: h_flex().gap(10).items_center()
        .child(this.button(`${id}-open`, "Open the setting on the Mac", (cx) => {
          exec("open", ["x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"], { on: mac.name }).catch(() => null);
          mac.open = true;
          cx.notify();
        }, c))
        .when(Boolean(mac.open), (el) => el.child(div().text_color(c.muted).child("It is open on the Mac's screen."))),
    }, c));
    return out;
  }

  row(r, c) {
    const busy = this.state[r.target] === "adding" && !r.machine, notes = this.notes(r.target, r.name, r.machine, c);
    const said = (mark, word) => h_flex().flex_none().items_center().text_size(12).text_color(c.text2).child(mark).child(word);
    return v_flex().flex_none().py(6).gap(10).border_b(1).border_color(c.line)
      .child(h_flex().min_h(32).gap(12).items_center()
        .child(icon("server", 16, c.icon))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().truncate().font_medium().child(r.name))
          .when(Boolean(r.addr), (el) => el.child(div().truncate().text_size(11).line_height("14px").text_color(c.muted).child(r.addr))))
        .child(r.machine ? said(icon("check", 14, c.fg), "Added").gap(6)
          : busy ? said(glyph("working", 14), "Connecting").gap(8)
          : this.button(`machine-add-${r.target}`, "Add", (cx) => this.add(r.target, cx), c)))
      .when(notes.length > 0, (el) => el.child(v_flex().ml(28).mb(6).gap(8).children(notes)));
  }

  group(title, rows, c) {
    return v_flex().flex_none().gap(6).child(this.title(title, c)).children(rows);
  }

  title(text, c) { return div().text_size(11).line_height("14px").font_semibold().text_color(c.muted).child(text); }

  field(rows, c) {
    const typed = this.typed.trim(), busy = this.state[typed] === "adding";
    // A host of the list says it in its own row.
    const notes = typed && !rows.some((r) => r.target === typed) ? this.notes(typed, "host", null, c) : [];
    return v_flex().flex_none().gap(8).child(this.title("Or type an address", c))
      .child(h_flex().gap(8)
        .child(Input.new(this.input).flex_1().min_w(0).h(34).px(11).items_center().rounded(8).bg(c.field).border_1().border_color(this.writing ? "#ffffff33" : "#00000000").text_size(13).text_color(c.fg))
        .child(h_flex().id("machines-add-typed").h(34).px(18).flex_none().items_center().rounded(8).font_semibold()
          .bg(typed ? c.fg : c.button).text_color(typed ? c.canvas : c.muted)
          .when(Boolean(typed) && !busy, (el) => el.cursor_pointer().hover((s) => s.bg("#ffffff")).on_click((_e, cx) => this.add(this.typed, cx)))
          .child(busy ? "Connecting" : "Add")))
      .children(notes);
  }

  render() {
    const c = pal(), all = rowsOf(this.hosts ?? [], this.added), { known, others } = hidden() ? masked(all, this.added) : all;
    const line = (text) => div().text_size(12).text_color(c.muted).child(text);
    const card = v_flex().id("machines-card").w_full().max_w(WIDTH).min_h(0).overflow_hidden().rounded(18).bg(c.popover).border_1().border_color(c.button).shadow_2xl()
      .text_size(13).line_height("16px").text_color(c.fg)
      .on_mouse_down("left", stop).on_mouse_down("right", stop)
      .child(h_flex().flex_none().pt(13).pr(11).pb(12).pl(19).gap(12).items_center()
        .child(div().flex_1().text_size(15).line_height("20px").font_semibold().child("Add machine"))
        .child(iconButton("machines-close", "close", { icon: 14, color: c.muted, tip: "Close", click: () => this.shut() })))
      .child(v_flex().id("machines-body").min_h(0).flex_shrink(1).overflow_y_scroll().px(19).pb(19).gap(20)
        .child(this.group("From your SSH config", this.hosts === null ? [line("Reading it…")] : known.length ? known.map((r) => this.row(r, c)) : [line("There are no hosts in it.")], c))
        .when(others.length > 0 && this.hosts !== null, (el) => el.child(this.group("Added by address", others.map((r) => this.row(r, c)), c)))
        .child(this.field([...known, ...others], c)));
    return v_flex().id("graphite-machines").size_full().min_h(0).items_center().track_focus(this.handle)
      .pt(TOP).px(EDGE).pb(EDGE)
      .on_key_down((e, cx) => { if (e.key === "escape") { this.shut(); cx.stop_propagation(); } })
      .on_mouse_down("left", () => this.shut())
      .on_mouse_down("right", () => this.shut())
      .child(card);
  }
}
