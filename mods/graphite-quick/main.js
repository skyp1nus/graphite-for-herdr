// The "Quick actions" card under the top bar's button: the actions of Herdr Power Tools' mod quick-actions
// that fit the terminal you are in. A popup without a frame, opened by graphite-bar; the card is as high as
// its content. It only lists: quick-actions.run-<id> goes to the copy of quick-actions that the layout keeps
// (quick-runner), which runs the action in the focused terminal's folder, or asks first.
import { View, div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { appHome, checking, closeOverlay, exec, focused, panes, props, readTextFile, run, settings, shared, spaces } from "herdr";
import { base, folderName, hidden, homeDir, icon, isOff, letter, machineList, pal } from "./kit.js";
import { allowed, emptyLine, needsHome, needsRepo, readActions, rowOf } from "./actions.js";

const WIDTH = 360, HEIGHT = 420, ROW_H = 44;
const LIST_H = HEIGHT - 106; // what the head, the line and "New action" leave
const NEW = ""; // "New action" among the picks: no action has an empty id
const stop = (_e, cx) => cx.stop_propagation();

// Where the runner will run it: the focused terminal, else the last one that was focused in this tab
// (the runner keeps that), else the tab's first.
function place() {
  const f = focused(), kept = shared("quick-actions.target");
  const here = panes().filter((p) => f?.tab && p.tab === f.tab && p.terminal && p.cwd);
  const p = f?.terminal ? here.find((x) => x.terminal === f.terminal) : here.find((x) => kept?.tab === f.tab && x.terminal === kept.terminal) ?? here[0];
  return p ? { folder: p.cwd, machine: spaces().find((s) => s.id === f.space)?.machine ?? null } : null;
}

async function homeOn(on) {
  if (!on) return homeDir();
  const unix = await exec("sh", ["-c", 'case $(uname -s) in MINGW*|MSYS*|CYGWIN*) exit 1;; esac; printf "%s" "$HOME"'], { on, timeout: 15000 }).catch(() => null);
  if (unix?.code === 0) return unix.stdout.trim();
  const windows = await exec("pwsh", ["-NoProfile", "-NonInteractive", "-Command", "$HOME"], { on, timeout: 15000 }).catch(() => null);
  return windows?.code === 0 ? windows.stdout.trim() : "";
}

export default class Quick extends View {
  init(_props, cx) {
    this.overlay = props()?.overlay ?? null;
    this.place = place();
    this.list = undefined; // the actions; null: the file is broken
    this.ready = false; // the filters can be answered
    this.at = null; // the id of the row picked with the keyboard: rows can still come before it
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    // The app may still be giving the keyboard to what was focused before.
    cx.timer.after(60, () => { if (!this.making) this.handle.focus(); });
  }

  load(cx) {
    this.rev = shared("quick-actions.rev") ?? null;
    cx.spawn(async (cx) => {
      await cx.sleep(0); // it is called from render()
      this.list = readActions(await readTextFile(`${appHome()}/data/quick-actions.json`).catch(() => "?"));
      const p = this.place;
      if (p && this.list && !isOff(p.machine)) {
        if (needsHome(this.list)) p.home ??= await homeOn(p.machine);
        if (needsRepo(this.list)) {
          const r = await exec("git", ["-C", p.folder, "rev-parse", "--show-toplevel"], { on: p.machine ?? undefined, timeout: 8000 }).catch(() => null);
          p.repo = r?.code === 0 ? base(r.stdout.trim()) : "";
        }
      }
      this.ready = true;
      cx.notify();
    });
  }

  rows() {
    const p = this.place;
    if (this.off() || !this.list || !p || isOff(p.machine)) return [];
    // Until the repository or the home folder is known, only the actions that run everywhere.
    return this.list.filter((a) => (this.ready ? allowed(a, p) : !a.filter)).map((a, i) => rowOf(a, i, hidden()));
  }

  off() { const list = shared("herdr-mods.disabled"); return Array.isArray(list) && list.includes("quick-actions"); }

  start(id) {
    if (this.making || this.gone) return;
    this.gone = true; // a held Enter must not run it twice
    closeOverlay(this.overlay);
    run(`quick-actions.run-${id}`);
  }

  // The dialog has no prop that opens its form, only the command "new", and it hears that once it is up.
  // So this popup stays, drawn empty, until then.
  create(cx) {
    if (this.making || this.gone) return;
    this.making = true;
    run("mod.open", { name: "quick-actions" });
    cx.notify();
    cx.spawn(async (cx) => {
      for (let i = 0; i < 20; i++) {
        await cx.sleep(100);
        const r = await exec("herdr-app", ["status"], { timeout: 3000 }).catch(() => null);
        let open;
        try { open = JSON.parse(r.stdout).overlays; } catch { break; }
        if (!Array.isArray(open) || open.length > 1 || JSON.stringify(open).includes('"quick-actions"')) break;
      }
      await cx.sleep(100);
      this.form();
      closeOverlay(this.overlay);
    });
  }

  form() { if (!this.asked) { this.asked = true; run("quick-actions.new"); } }

  // If the app closes this popup when the dialog opens, the task above ends with it.
  async close(cx) {
    if (!this.making || this.asked) return;
    await cx.sleep(200);
    this.form();
  }

  key(e, cx) {
    const m = e.modifiers;
    if (this.making || m.control || m.alt || m.platform) return;
    const ids = [...this.rows().map((r) => r.id), ...(this.off() ? [] : [NEW])], n = ids.length, was = ids.indexOf(this.at);
    if (e.key === "escape") closeOverlay(this.overlay);
    else if ((e.key === "down" || e.key === "up") && n) {
      const step = e.key === "down" ? 1 : -1, at = was < 0 ? (step > 0 ? 0 : n - 1) : (was + step + n) % n;
      this.at = ids[at];
      if (this.at !== NEW) this.scroll.scroll_to_item(at);
      cx.notify();
    } else if (e.key === "enter") {
      if (was >= 0 && this.at !== NEW) this.start(this.at);
      else if (was >= 0) this.create(cx);
    } else return;
    cx.stop_propagation();
  }

  where() {
    const p = this.place;
    if (!p) return "No terminal here";
    const i = machineList().findIndex((m) => m.name === p.machine);
    if (hidden()) return p.machine ? `Server ${letter(Math.max(0, i))}` : "This computer";
    return `${p.machine ?? "This computer"}, ${folderName(p.folder)}`;
  }

  row(r, c) {
    const on = this.at === r.id;
    return h_flex().id(`quick-run-${r.id}`).h(ROW_H).flex_none().px(10).gap(10).items_center().rounded(8).cursor_pointer()
      .when(on, (el) => el.bg(c.on)).hover((s) => s.bg(on ? c.on : c.hover))
      .on_click(() => this.start(r.id))
      .child(icon("play", 16, "#c9c9cf"))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().font_medium().child(r.name))
        .when(Boolean(r.line), (el) => el.child(div().truncate().font_family(settings()?.font_family ?? "JetBrains Mono").text_size(11).line_height("14px").text_color(c.muted).child(r.line))))
      .child(div().flex_none().text_size(11).text_color(c.muted).child(r.how));
  }

  render(cx) {
    if (this.making) return div();
    if (!checking() && this.rev !== (shared("quick-actions.rev") ?? null)) this.load(cx);
    const c = pal(), rows = this.rows(), off = this.off(), on = this.at === NEW;
    const said = rows.length ? "" : emptyLine({ off, place: this.place, lost: isOff(this.place?.machine), list: this.list, ready: this.ready });
    return v_flex().id("graphite-quick").size_full().min_h(0).track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      // The popup's box is higher than the card: a press under the card is a press beside it.
      .on_mouse_down("left", () => closeOverlay(this.overlay))
      .on_mouse_down("right", () => closeOverlay(this.overlay))
      .child(v_flex().id("quick-card").w(WIDTH).max_h_full().min_h(0).overflow_hidden().p(5).rounded(14).bg(c.popover).border_1().border_color(c.button).shadow_lg()
        .text_size(13).line_height("16px").text_color(c.fg)
        .on_mouse_down("left", stop).on_mouse_down("right", stop)
        .child(v_flex().flex_none().px(10).py(8).gap(1)
          .child(div().font_semibold().child("Quick actions"))
          .child(div().truncate().text_size(11).line_height("14px").text_color(c.muted).child(this.where())))
        .when(rows.length > 0, (el) => el.child(v_flex().id("quick-list").h(Math.min(rows.length * ROW_H, LIST_H)).min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
          .children(rows.map((r) => this.row(r, c)))))
        .when(Boolean(said), (el) => el.child(div().flex_none().px(10).py(8).text_color(c.muted).child(said)))
        .when(!off, (el) => el
          .child(div().h(1).flex_none().mx(10).my(6).bg(c.button))
          .child(h_flex().id("quick-new").h(34).flex_none().px(10).gap(10).items_center().rounded(8).cursor_pointer()
            .when(on, (row) => row.bg(c.on)).hover((s) => s.bg(on ? c.on : c.hover))
            .on_click((_e, cx) => this.create(cx))
            .child(icon("plus", 16, c.icon)).child("New action"))));
  }
}
