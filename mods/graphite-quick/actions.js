// What the card lists, from data/quick-actions.json. The filter must say the same as the runner's own
// (quick-actions/vars.js), which checks it again before a run.

const slash = (path) => {
  const p = String(path ?? "").trim().replace(/\\/g, "/");
  return p === "/" || /^[A-Za-z]:\/$/.test(p) ? p : p.replace(/\/+$/, "");
};
const text = (v) => (typeof v === "string" ? v : "");

// The file's text -> its actions, favourites first; null when the file is broken.
export function readActions(json) {
  if (json == null) return [];
  let list;
  try { list = JSON.parse(json)?.actions; } catch { return null; }
  // The runner finds an action by its id, so one without an id cannot be run from here.
  return (Array.isArray(list) ? list : []).filter((a) => /^[a-z0-9-]{1,24}$/.test(text(a?.id)))
    .sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true));
}

// ---- The filter: folders and repository names, separated by commas; empty: everywhere.
const parts = (filter) => text(filter).split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
const isFolder = (p) => /[\\/]|^[A-Za-z]:|^~/.test(p);
const glob = (g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*").replace(/\?/g, "[^/]")}$`, "i");

export const needsRepo = (list) => list.some((a) => parts(a.filter).some((p) => !isFolder(p)));
export const needsHome = (list) => list.some((a) => parts(a.filter).some((p) => p.startsWith("~")));

// place: { folder, home, repo (the name of the repository's folder) }
export function allowed(action, place) {
  const all = parts(action.filter), folder = slash(place.folder).toLowerCase(), home = slash(place.home).toLowerCase();
  return !all.length || all.some((raw) => {
    if (!isFolder(raw)) return Boolean(place.repo) && glob(raw).test(place.repo);
    let p = slash(raw).toLowerCase();
    if (p === "~" || p.startsWith("~/")) {
      if (!home) return false;
      p = home + p.slice(1);
    }
    if (!/[*?]/.test(p)) return folder === p || folder.startsWith(p.endsWith("/") ? p : `${p}/`);
    // The folder or one above it.
    for (let f = folder, re = glob(p); ; f = f.slice(0, f.lastIndexOf("/"))) {
      if (re.test(f)) return true;
      if (f.lastIndexOf("/") <= 0) return false;
    }
  });
}

// ---- Words
export function rowOf(action, i, secret) {
  const how = action.where === "background" ? "Background" : "New tab";
  if (secret) return { id: action.id, name: `Action ${i + 1}`, line: "", how };
  const file = action.source === "file";
  const line = file ? slash(action.file).split("/").pop() : text(action.script).split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return { id: action.id, name: text(action.name).trim() || "No name", line: line || (file ? "No script file" : "No script"), how };
}

// The line in place of the rows, or "" while they are being read.
export function emptyLine({ off, place, lost, list, ready }) {
  if (off) return "Quick actions are turned off in Power Tools.";
  if (list === null) return "The file quick-actions.json cannot be read.";
  if (!list) return "";
  if (!list.length) return "You have no quick actions yet.";
  if (!place) return "Open a terminal to run an action in it.";
  if (lost) return "This server is not connected.";
  return ready ? "No action is for this folder." : "";
}
