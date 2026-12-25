# Claude Code's chats on this computer, for chats.js: the newest 80 as JSON,
# [{ id, when (s), title, cwd }]. A chat's name is the one it was given, else the one Claude gave
# it (Claude writes both again and again, so the end of the file has them), else what the person
# wrote first. Left out: chats with nothing said, and those whose folder is gone, which cannot be
# resumed. The way is Over9k's (MIT, see NOTICE); one program for all files, as starting one is slow.
import glob, json, mmap, os, re, sys

ROOT = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(os.path.expanduser("~"), ".claude"), "projects")
HEAD, TAIL = 256 << 10, 1 << 20
TEXT = json.JSONDecoder(strict=False)


def value(data, key, last=False, since=0):
    mark = b'"' + key + b'":'
    at = data.rfind(mark, since) if last else data.find(mark)
    if at < 0:
        return ""
    try:
        got = TEXT.raw_decode(data[at + len(mark):at + len(mark) + 8192].decode("utf-8", "ignore"))[0]
    except ValueError:
        return ""
    return got if isinstance(got, str) else ""


def first_words(head):
    for line in head.split(b"\n"):
        if b'"type":"user"' not in line or b'"isMeta":true' in line:
            continue
        try:
            said = json.loads(line)["message"]["content"]
        except (ValueError, KeyError, TypeError):
            continue
        if isinstance(said, list):
            said = " ".join(x.get("text") or "" for x in said if isinstance(x, dict) and x.get("type") == "text")
        said = " ".join(said.split())
        if said and not said.startswith(("<", "Caveat:")):
            return said[:90]
    return ""


def chat(path, when):
    with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data:
        name = ""
        for since in (max(0, len(data) - TAIL), 0):
            name = name or value(data, b"customTitle", True, since) or value(data, b"aiTitle", True, since)
        title, cwd = " ".join((name or first_words(data[:HEAD])).split()), value(data, b"cwd")
    return {"id": os.path.basename(path)[:-6], "when": int(when), "title": title, "cwd": cwd} if title and cwd else None


def main():
    files = []
    for path in glob.glob(os.path.join(glob.escape(ROOT), "*", "*.jsonl")):
        if re.fullmatch(r"[0-9a-f-]{36}\.jsonl", os.path.basename(path)):
            try:
                files.append((os.path.getmtime(path), path))
            except OSError:
                pass
    out, there = [], {}
    for when, path in sorted(files, reverse=True)[:80]:
        try:
            c = chat(path, when)
        except (OSError, ValueError):  # gone, or empty
            continue
        if c and there.setdefault(c["cwd"], os.path.isdir(c["cwd"])):
            out.append(c)
    sys.stdout.write(json.dumps(out))


main()
