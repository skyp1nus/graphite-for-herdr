# Repositories one and two folders deep in argv[1], and the folders in argv[2:] that exist, as a JSON
# list with "/" slashes. Hidden folders and ones starting with "_" (worktrees, archives) are left out.
import json, os, sys

def folders(d):
    try:
        with os.scandir(d) as it:
            return sorted((e.path for e in it if e.is_dir() and e.name[0] not in "._" and e.name != "node_modules"), key=str.lower)
    except OSError:
        return []

repo = lambda d: os.path.exists(os.path.join(d, ".git"))
found = [d for d in sys.argv[2:] if os.path.isdir(d)]
for d in folders(sys.argv[1]):
    found += [d] if repo(d) else [k for k in folders(d)[:60] if repo(k)]
seen = {}
for d in found:
    seen.setdefault(d.replace("\\", "/").rstrip("/").lower(), d.replace("\\", "/").rstrip("/"))
print(json.dumps(list(seen.values())))
