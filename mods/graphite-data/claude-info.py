#!/usr/bin/env python3
# From Over9k (github.com/herunan/herdr-over9k, MIT: see NOTICE). Changed for Herdr Graphite: also says how
# many tokens the context holds, the window's size, and what a waiting agent asks (`ask`).
# What the sidebar shows under each Claude Code agent, read from Claude Code's
# own files (no status line involved):
#   ~/.claude/sessions/<pid>.json   each running Claude Code: its session and folder
#   the process's HC_TERMINAL_ID    which Herdr terminal it runs in
#   ~/.claude/projects/<folder>/<session>.jsonl   its conversation: model, effort
#                                   (the last API request), context (the last reply's
#                                   input tokens), when the prompt cache runs out,
#                                   when it last replied, ultracode, and the folder
#                                   it works in now (a worktree it entered: its
#                                   process stays where it started)
# Writes ~/.cache/over9k/agents/<terminal>.json for each (only when it changed) and
# prints them all as one JSON object keyed by terminal. Python 3, standard library.
import glob, json, os, re, subprocess, sys, time
from datetime import datetime

HOME = os.path.expanduser("~")
OUT = os.path.join(HOME, ".cache", "over9k", "agents")
TAIL = 4 * 1024 * 1024  # enough of the conversation's end for the last reply and request
WIN = os.name == "nt"

if WIN:
    # Windows has no os.kill(pid, 0), /proc or ps -E: the process is asked through
    # kernel32, and its terminal comes from the claude-resume mod's files (session ->
    # terminal) or, failing that, from its parent processes (Herdr's hc.exe runs the
    # terminal's shell, which runs Claude Code) matched against `hc get`'s pids.
    import ctypes, socket
    from ctypes import wintypes

    _K32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _K32.OpenProcess.restype = wintypes.HANDLE
    _K32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    _K32.CloseHandle.argtypes = [wintypes.HANDLE]
    _K32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    _K32.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
    _K32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    _K32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]

    class _PROCESSENTRY32W(ctypes.Structure):
        _fields_ = [("dwSize", wintypes.DWORD), ("cntUsage", wintypes.DWORD), ("th32ProcessID", wintypes.DWORD),
                    ("th32DefaultHeapID", ctypes.c_size_t), ("th32ModuleID", wintypes.DWORD), ("cntThreads", wintypes.DWORD),
                    ("th32ParentProcessID", wintypes.DWORD), ("pcPriClassBase", ctypes.c_long), ("dwFlags", wintypes.DWORD),
                    ("szExeFile", ctypes.c_wchar * 260)]

    _K32.Process32FirstW.argtypes = _K32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(_PROCESSENTRY32W)]

    def _win_alive(pid, start):
        # Running (exit code STILL_ACTIVE) and, when the session file says when its
        # process started (FILETIME, as GetProcessTimes gives it), that same process:
        # not a reused pid, nor a file from another computer that shares ~/.claude.
        h = _K32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return ctypes.get_last_error() == 5  # ERROR_ACCESS_DENIED: it exists
        try:
            code = wintypes.DWORD()
            if not _K32.GetExitCodeProcess(h, ctypes.byref(code)) or code.value != 259:
                return False
            if str(start or "").isdigit():
                t = [wintypes.FILETIME() for _ in range(4)]
                if _K32.GetProcessTimes(h, *[ctypes.byref(x) for x in t]):
                    return (t[0].dwHighDateTime << 32 | t[0].dwLowDateTime) == int(start)
            return True
        finally:
            _K32.CloseHandle(h)

    def _win_here(domain):
        # "win32:<host>" in the session file: this computer's, or none said.
        if not isinstance(domain, str) or ":" not in domain:
            return True
        kind, host = domain.lower().split(":", 1)
        return kind != "win32" or host in {socket.gethostname().lower(), os.environ.get("COMPUTERNAME", "").lower()}

    _WIN = {}  # what one run asks once: processes, claude-resume's sessions, Herdr's terminal pids

    def _win_procs():
        if "procs" not in _WIN:
            procs = {}
            h = _K32.CreateToolhelp32Snapshot(2, 0)  # TH32CS_SNAPPROCESS
            if h and h != wintypes.HANDLE(-1).value:
                try:
                    e = _PROCESSENTRY32W()
                    e.dwSize = ctypes.sizeof(e)
                    ok = _K32.Process32FirstW(h, ctypes.byref(e))
                    while ok:
                        procs[e.th32ProcessID] = (e.th32ParentProcessID, e.szExeFile.lower())
                        ok = _K32.Process32NextW(h, ctypes.byref(e))
                finally:
                    _K32.CloseHandle(h)
            _WIN["procs"] = procs
        return _WIN["procs"]

    def _win_chain(pid):
        # The process and its parents, nearest first (a pid reused by a newer process
        # than its child isn't a parent: it stops there).
        procs, chain = _win_procs(), []
        while pid in procs and pid not in chain and len(chain) < 64:
            chain.append(pid)
            pid = procs[pid][0]
        return chain

    def _win_resume():
        # claude-resume's <app home>/data/claude-resume/<terminal>.json = {session, cwd,
        # transcript}, written on each SessionStart: the newest one for a session wins.
        if "resume" not in _WIN:
            app = os.environ.get("HERDR_APP_HOME") or os.path.join(HOME, ".config", "herdr-app")
            seen = {}
            for f in glob.glob(os.path.join(app, "data", "claude-resume", "*.json")):
                try:
                    with open(f, encoding="utf-8") as fh:
                        sid = json.load(fh).get("session")
                    at = os.path.getmtime(f)
                except Exception:
                    continue
                if isinstance(sid, str) and (sid not in seen or at > seen[sid][0]):
                    seen[sid] = (at, os.path.basename(f)[:-5])
            _WIN["resume"] = {sid: term for sid, (at, term) in seen.items()}
        return _WIN["resume"]

    def _win_terminals():
        # Herdr's terminals here by pid (the shell it started, and what runs in front).
        if "terms" not in _WIN:
            terms = {}
            try:
                ls = json.loads(subprocess.run(["hc", "ls", "--json"], capture_output=True, text=True, encoding="utf-8", timeout=5).stdout)
                for t in ls.get("terminals") or []:
                    addr = t.get("address")
                    if not addr or t.get("state") != "live":
                        continue
                    g = json.loads(subprocess.run(["hc", "get", addr, "--json"], capture_output=True, text=True, encoding="utf-8", timeout=5).stdout)
                    for p in (g.get("pid"), (g.get("foreground") or {}).get("pid")):
                        if isinstance(p, int):
                            terms.setdefault(p, addr)
            except Exception:
                pass
            _WIN["terms"] = terms
        return _WIN["terms"]

    def _win_terminal_of(pid, session):
        chain = _win_chain(pid)
        procs = _win_procs()
        # Not under Herdr (Windows Terminal, an IDE): no terminal of its own here.
        if procs and not any(procs[p][1].startswith(("hc.", "hc-", "herdr")) for p in chain[1:]):
            return None
        term = _win_resume().get(session)
        if term:
            return term
        terms = _win_terminals()
        for p in chain[1:]:
            if p in terms:
                return terms[p]
        return None


def alive(pid, start=None):
    if WIN:
        return _win_alive(pid, start)
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except (OSError, ValueError):
        return False


def terminal_of(pid, session=None):
    if WIN:
        return _win_terminal_of(pid, session)
    # Linux: the process's environment; macOS: ps shows it for your own processes.
    try:
        with open(f"/proc/{pid}/environ", "rb") as f:
            for kv in f.read().split(b"\0"):
                if kv.startswith(b"HC_TERMINAL_ID="):
                    return kv.split(b"=", 1)[1].decode()
        return None
    except FileNotFoundError:
        pass
    except OSError:
        return None
    try:
        out = subprocess.run(["ps", "-wwE", "-p", str(pid), "-o", "command="], capture_output=True, text=True, timeout=3).stdout
        m = re.search(r"(?:^|\s)HC_TERMINAL_ID=(\S+)", out)
        return m.group(1) if m else None
    except Exception:
        return None


def transcript_of(session, cwd):
    if not session:
        return None
    if cwd:
        p = os.path.join(HOME, ".claude", "projects", re.sub(r"[^A-Za-z0-9]", "-", cwd), f"{session}.jsonl")
        if os.path.isfile(p):
            return p
    found = glob.glob(os.path.join(HOME, ".claude", "projects", "*", f"{session}.jsonl"))
    if found:
        return found[0]
    # A new conversation (just after /clear) has no file until its first message:
    # its path still says which one it is.
    return os.path.join(HOME, ".claude", "projects", re.sub(r"[^A-Za-z0-9]", "-", cwd), f"{session}.jsonl") if cwd else None


def seconds(ts):
    try:
        return int(datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp())
    except Exception:
        return None


def model_name(mid):
    # "claude-opus-5-5" -> "Opus 5.5"; Bedrock's "us.anthropic.claude-opus-5-5-v1:0" too.
    if not mid:
        return None
    m = re.search(r"claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?![\d])", mid)
    if not m:
        return mid
    return f"{m.group(1).capitalize()} {m.group(2)}{'.' + m.group(3) if m.group(3) else ''}"


def window(mid, used):
    # The context window: 1M for [1m] models and the 5 family on; 200k before.
    if mid and "[1m]" in mid:
        return 1_000_000
    m = re.search(r"claude-[a-z]+-(\d+)", mid or "")
    w = 1_000_000 if m and int(m.group(1)) >= 5 else 200_000
    return 1_000_000 if used > w else w


def ask_of(tool, inp):
    # What a tool call that waits for the person asks, in a few words.
    inp = inp if isinstance(inp, dict) else {}
    line = lambda v, n=60: " ".join(str(v or "").split())[:n]
    if tool in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
        name = re.split(r"[\\/]", str(inp.get("file_path") or inp.get("notebook_path") or ""))[-1]
        return f"Approve edit to {name}" if name else "Approve an edit"
    if tool in ("Bash", "PowerShell"):
        return f"Approve: {line(inp.get('description') or inp.get('command'))}"
    if tool == "AskUserQuestion":
        q = inp.get("questions")
        first = q[0] if isinstance(q, list) and q and isinstance(q[0], dict) else {}
        return line(first.get("question")) or "Asks you a question"
    if tool == "ExitPlanMode":
        return "Approve the plan"
    if tool.startswith("mcp__"):
        return "Approve " + tool.split("__")[-1].replace("_", " ")
    return f"Approve {tool}"


def read(path):
    with open(path, "rb") as f:
        f.seek(0, 2)
        size = f.tell()
        f.seek(max(0, size - TAIL))
        data = f.read()
    lines = data.split(b"\n")
    if size > TAIL:
        lines = lines[1:]
    reply = request = None
    answered, asking, said, asked_done = set(), None, None, False
    ultra = None
    cwd = None
    for raw in reversed(lines):
        if reply and request and ultra is not None and cwd is not None:
            break
        if not raw.strip():
            continue
        # The last message's tool calls with no result yet: what the agent waits for.
        if not asked_done:
            if b'"tool_use_id"' in raw:
                answered.update(re.findall(rb'"tool_use_id":"([^"]+)"', raw))
            if b'"type":"assistant"' in raw and b'"isSidechain":true' not in raw:
                try:
                    msg = json.loads(raw).get("message") or {}
                except Exception:
                    msg = {}
                if said is not None and msg.get("id") != said:
                    asked_done = True
                else:
                    said = msg.get("id")
                    for c in msg.get("content") if isinstance(msg.get("content"), list) else []:
                        if isinstance(c, dict) and c.get("type") == "tool_use" and str(c.get("id")).encode() not in answered:
                            asking = ask_of(str(c.get("name") or "a tool"), c.get("input"))
        if cwd is None and b'"cwd":"' in raw:
            # The session's folder as of its last entry (not a subagent's own).
            try:
                j = json.loads(raw)
            except Exception:
                j = {}
            if isinstance(j.get("cwd"), str) and j["cwd"] and not j.get("isSidechain"):
                cwd = j["cwd"]
        if ultra is None and b"Ultracode o" in raw and b'"content":"<local-command-stdout>' in raw:
            # Only /effort's own output counts: a user entry whose content is
            # the command's stdout as a plain string. The same words inside a
            # tool result (a file that quotes it) or assistant text don't.
            try:
                j = json.loads(raw)
            except Exception:
                j = {}
            text = (j.get("message") or {}).get("content") if j.get("type") == "user" and not j.get("isSidechain") else None
            if isinstance(text, str) and text.startswith("<local-command-stdout>"):
                hit = re.findall(r"Ultracode o(n|ff)", text)
                if hit:
                    ultra = hit[-1] == "n"
        if (reply is None and b'"type":"assistant"' in raw) or (request is None and b'"type":"api-request"' in raw):
            try:
                j = json.loads(raw)
            except Exception:
                continue
            if j.get("type") == "assistant" and reply is None and (j.get("message") or {}).get("usage") and not j.get("isSidechain"):
                reply = j
            elif j.get("type") == "api-request" and request is None and j.get("querySource", "repl_main_thread") == "repl_main_thread":
                request = j
    info = {"model": None, "id": None, "effort": None, "ultracode": bool(ultra), "lastAt": None, "context": None, "cacheUntil": None, "transcript": path, "cwd": cwd,
            "tokens": None, "window": None, "ask": asking}
    params = (request or {}).get("params") or {}
    mid = params.get("model") or ((reply or {}).get("message") or {}).get("model")
    info["id"] = mid
    info["model"] = model_name(mid)
    effort = (params.get("output_config") or {}).get("effort") or (params.get("effort") or {}).get("effort")
    info["effort"] = effort if isinstance(effort, str) else None
    if reply:
        u = reply["message"]["usage"]
        used = (u.get("input_tokens") or 0) + (u.get("cache_creation_input_tokens") or 0) + (u.get("cache_read_input_tokens") or 0)
        info["context"] = round(used * 100 / window(mid, used))
        info["tokens"], info["window"] = used, window(mid, used)
        at = seconds(reply.get("timestamp") or "")
        info["lastAt"] = at
        cc = u.get("cache_creation") or {}
        ttl = 3600 if (cc.get("ephemeral_1h_input_tokens") or 0) > 0 else 300
        info["cacheUntil"] = at + ttl if at else None
    return info


def main():
    os.makedirs(OUT, exist_ok=True)
    found = {}
    for f in glob.glob(os.path.join(HOME, ".claude", "sessions", "*.json")):
        try:
            with open(f, encoding="utf-8") as fh:
                s = json.load(fh)
            pid = int(s.get("pid"))
        except Exception:
            continue
        if WIN and not _win_here(s.get("pidDomain")):
            continue
        if not alive(pid, s.get("procStart")):
            continue
        term = terminal_of(pid, s.get("sessionId"))
        if not term or not re.fullmatch(r"[A-Za-z0-9_.-]+", term):
            continue
        path = transcript_of(s.get("sessionId"), s.get("cwd"))
        if not path:
            continue
        try:
            found[term] = read(path) if os.path.isfile(path) else {"model": None, "id": None, "effort": None, "ultracode": False,
                "lastAt": None, "context": None, "cacheUntil": None, "transcript": path}
        except Exception:
            continue
    for term, info in found.items():
        dest = os.path.join(OUT, f"{term}.json")
        text = json.dumps(info, separators=(",", ":"))
        try:
            if open(dest, encoding="utf-8").read() == text:
                continue
        except OSError:
            pass
        tmp = dest + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, dest)
    # Terminals no Claude Code runs in any more: their file goes (only this
    # script's: Antigravity's status line keeps its own here too).
    for dest in glob.glob(os.path.join(OUT, "*.json")):
        if os.path.basename(dest)[:-5] in found or time.time() - os.path.getmtime(dest) <= 60:
            continue
        try:
            mine = "/.claude/projects/" in (json.load(open(dest, encoding="utf-8")).get("transcript") or "").replace(os.sep, "/")
        except Exception:
            mine = False
        if mine:
            try:
                os.remove(dest)
            except OSError:
                pass
    json.dump(found, sys.stdout, separators=(",", ":"))


main()
