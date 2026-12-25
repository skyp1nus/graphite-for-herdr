// The Claude chats that come back after a restart. The mod claude-resume keeps them (its hook writes
// data/claude-resume/<terminal>.json) and resumes them once after a start; here they are counted, and
// resumed again when asked. After claude-resume by Jordan Lyall (MIT), see NOTICE.
import { agents, appHome, hc, home, readTextFile, terminals } from "herdr";
import { exists, readdir } from "fs/promises";

const DIR = () => `${appHome()}/data/claude-resume`;
const SH = new Set(["zsh", "-zsh", "bash", "-bash", "fish", "-fish", "sh", "bash.exe", "sh.exe"]);
const PWSH = new Set(["pwsh.exe", "pwsh", "powershell.exe", "powershell"]);
// Terminal -> when a line was typed there. Claude reports no status while it starts, and a second line
// would land in its prompt.
const typed = new Map(), STARTING = 60000;
const sh = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`, ps = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Those whose terminal is still there: [{ term, session, cwd, transcript }].
async function kept() {
  const live = new Set(terminals().filter((t) => t.state === "live").map((t) => t.address)), out = [];
  for (const f of await readdir(DIR()).catch(() => [])) {
    if (!f.endsWith(".json") || !live.has(f.slice(0, -5))) continue;
    try {
      const e = JSON.parse(await readTextFile(`${DIR()}/${f}`));
      if (/^[0-9a-f-]{36}$/i.test(e.session ?? "")) out.push({ ...e, term: f.slice(0, -5) }); // it is typed into a shell: ids only
    } catch {}
  }
  return out;
}

export const count = async () => ({
  saved: (await kept()).length,
  // Without the hook no chat is kept, and "0 chats" would look fine.
  hook: Boolean((await readTextFile(`${home()}/.claude/settings.json`).catch(() => null))?.includes("claude-resume/hook.py")),
});

// Types `claude --resume` where a kept chat's terminal is at a bare shell. How many.
export async function resume() {
  let n = 0;
  for (const e of await kept()) {
    if (Date.now() - (typed.get(e.term) ?? 0) < STARTING) continue;
    const r = await hc(["get", e.term, "--json"]).catch(() => null);
    let t = null;
    try { t = JSON.parse(r?.stdout ?? "null"); } catch {}
    // On Windows the program in front stays pwsh.exe while Claude runs under it, so a shell is bare
    // only when nothing reports a status there. Never type into a running agent.
    const at = (t?.foreground?.name ?? "").toLowerCase(), pwsh = PWSH.has(at);
    if (!t || t.status || t.agent || agents().some((a) => a.address === e.term) || (!pwsh && !SH.has(at))) continue;
    if (e.transcript && !(await exists(e.transcript).catch(() => false))) continue;
    const line = pwsh ? `Set-Location -LiteralPath ${ps(e.cwd || home())}; claude --resume ${e.session}` : `cd ${sh(e.cwd || home())} && claude --resume ${e.session}`;
    typed.set(e.term, Date.now());
    if ((await hc(["send", e.term, line]).catch(() => null))?.code === 0) n++;
  }
  return n;
}
