// The repositories under a folder that is none itself (a person often works from the folder
// that holds them). Git's own shell looks for them: a mod reads folders in the home folder only,
// and `dir` would lose names that are not Latin. Finding that shell is changed from Herdr Power Tools (Apache-2.0), see NOTICE.
import { exec, home, settings, window } from "herdr";
import { norm } from "./kit.js";
import { parseFound } from "./git.js";

// Folders that hold a `.git`, down to the depth asked for, without node_modules and hidden
// folders. A repository's `.git` is a folder (d), a linked worktree's or a submodule's a file (f).
// It runs in the folder itself, so no value is ever put into the script, and it has no double
// quotes: Windows and Git's runtime read those in their own ways.
const script = (depth) => "PATH=/usr/bin:/bin:$PATH; "
  + "if find --version >/dev/null 2>&1; then P='-printf %y/%T@/%p\\n'; else P=-print; fi; "
  + `find . -mindepth 1 -maxdepth ${depth + 1} '(' -name node_modules -o -name '.?*' '!' -name .git ')' -prune -o -name .git $P -prune 2>/dev/null; exit 0`;

// Git's sh.exe on this computer, once found: Windows has none on its PATH.
let shell = null;
async function places() {
  if (shell) return [shell];
  const out = [];
  try {
    // "C:/Program Files/Git/mingw64/libexec/git-core": Git's folder is three up.
    const r = await exec("git", ["--exec-path"], { timeout: 10000 });
    const root = norm(r.stdout.trim()).replace(/\/[^/]+\/libexec\/git-core$/i, "");
    if (r.code === 0 && root) out.push(`${root}/usr/bin/sh.exe`, `${root}/bin/sh.exe`);
  } catch { /* no git on the PATH */ }
  out.push("C:/Program Files/Git/usr/bin/sh.exe");
  return out;
}

// A home folder and the top of a disk are too much to look through.
export function tooWide(dir) {
  const d = (norm(dir) ?? "").toLowerCase();
  return !d || d === "/" || d === "/root" || d === (norm(home()) ?? "").toLowerCase()
    || /^\/(users|home)(\/[^/]+)?$/.test(d) || /^[a-z]:\/?(users(\/[^/]+)?)?$/.test(d) || /^\/\/[^/]+(\/[^/]+)?$/.test(d);
}

// depth 1: the folder's own children. depth 2: their children too.
export async function search(dir, on, depth) {
  if (tooWide(dir)) return [];
  const args = ["-c", script(depth)], options = { cwd: dir, on, timeout: 90000 };
  const git = !on && window()?.platform === "windows" && !settings()?.wsl;
  let last = null;
  for (const sh of git ? await places() : ["sh"]) {
    try {
      const r = await exec(sh, args, options);
      if (git) shell = sh;
      return parseFound(r.stdout).map((f) => ({ ...f, root: `${norm(dir)}/${f.rel}` }));
    } catch (e) { last = e; }
  }
  throw last ?? new Error("No shell to look for repositories with");
}
