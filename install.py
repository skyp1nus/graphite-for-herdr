"""Installs Herdr Graphite into ~/.config/herdr-app (or $HERDR_APP_HOME): the layout, its theme, its mods and its keys.

    python install.py            what is in this folder; blocks whose mod is missing are left out of the layout
    python install.py --needs    first gets the missing mods of other projects (below) at the versions this was made with
    python install.py --switch   shows the layout when done; Herdr must be open

It runs again without harm: for an update, or after a stop halfway. A mod that is already there is never replaced, except
the graphite-* ones, which belong to this layout. keys.json gets one section, "layout:herdr-graphite", and keys you
changed in it stay. Nothing else in that folder changes, and nothing that is downloaded is run here.
Python 3.9 or newer (python3 on macOS and Linux, or py on Windows), no packages.
"""
import argparse, http.client, io, json, os, pathlib, shutil, subprocess, sys, urllib.request, zipfile

here = pathlib.Path(__file__).resolve().parent
home = pathlib.Path(os.environ.get("HERDR_APP_HOME") or "~/.config/herdr-app").expanduser()
NAME = "herdr-graphite"
# The mods of other people the layout uses: repository, commit, { mod: folder there }.
NEEDS = [
    # MIT
    ("herunan/herdr-over9k", "617c8cbb6515f452cf1e5a0dbe5ed6e0ad4e844f",
     {m: f"over9k/mods/{m}" for m in ("over9k", "over9k-new-menu", "over9k-menu", "over9k-close", "over9k-rename", "over9k-switcher",
                                      "over9k-options", "over9k-handoff", "over9k-server-stop", "over9k-todos")}),
    # Apache-2.0; quick-actions MIT
    ("stefanoginella/herdr-powertools", "6ab018404c09223374df8333d51dea202d04d854",
     {"file-explorer": "packages/file-explorer/mods/file-explorer", "project-search": "packages/project-search/mods/project-search",
      "database-explorer": "packages/database-explorer/mods/database-explorer", "file-editor": "packages/file-editor/mods/file-editor",
      "editor-links": "packages/file-editor/mods/editor-links", "quick-actions": "packages/quick-actions/mods/quick-actions",
      "powertools-settings": "packages/powertools-settings/mods/powertools-settings", "pane-menu": "packages/pane-menu/mods/pane-menu",
      "toast-names": "packages/hide-names/mods/toast-names"}),
    # MIT
    ("jankeesvw/herdr-issues", "15ffaad00d37efe17ef952109a3198fe299ecb67", {"issues": "mods/issues"}),
]
# What makes a folder a mod for Herdr. Written last, so a mod that has one of them is complete, whoever put it there. mod.json
# goes first: it says that the mod has no place of its own, else Herdr could dock it into the layout that is open now.
ENTRY = ("main.js", "link.js")
have = lambda mod: any((home / "mods" / mod / f).exists() for f in ENTRY)
def in_order(paths):
    name = lambda p: str(p).replace("\\", "/").split("/")[-1]
    return sorted(paths, key=lambda p: 0 if name(p) == "mod.json" else 2 if name(p) in ENTRY else 1)

def fetch():
    for repo, commit, mods in NEEDS:
        missing = {m: p for m, p in mods.items() if not have(m)}
        if not missing:
            continue
        print(f"From github.com/{repo} at {commit[:7]}: {', '.join(missing)}", flush=True)
        try:
            with urllib.request.urlopen(f"https://codeload.github.com/{repo}/zip/{commit}", timeout=120) as r:
                z = zipfile.ZipFile(io.BytesIO(r.read()))
            top = z.namelist()[0].split("/")[0]
            for mod, folder in missing.items():
                start, dest = f"{top}/{folder}/", (home / "mods" / mod).resolve()
                names = [n for n in z.namelist() if n.startswith(start) and not n.endswith("/") and ".test." not in n]
                files = {n: (dest / n[len(start):]).resolve() for n in in_order(names)}
                if not files or any(dest not in to.parents for to in files.values()):
                    sys.exit(f"{repo}: {folder} is not what was expected. Nothing of it was written.")
                body = {n: z.read(n) for n in files}
                for n, to in files.items():
                    to.parent.mkdir(parents=True, exist_ok=True)
                    to.write_bytes(body[n])
                    if os.name != "nt" and z.getinfo(n).external_attr >> 16 & 0o111:
                        to.chmod(0o755)
        except (OSError, http.client.HTTPException, zipfile.BadZipFile) as e:
            sys.exit(f"That did not work: {e}\n"
                     + ("Python has no certificates: run Install Certificates.command in Applications/Python.\n" if sys.platform == "darwin" and "CERTIFICATE" in str(e) else "")
                     + "The layout is not installed yet. Run the same command again, it goes on where it stopped. Without --needs it installs without these mods.")

same = lambda a, b: b.exists() and b.read_bytes() == a.read_bytes()

def put(src, dest):
    if same(src, dest):
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)

def mod_files(mod):
    return in_order(f for f in mod.rglob("*") if f.is_file() and "__pycache__" not in f.parts and ".test." not in f.name and not f.name.endswith(".d.ts") and f.name != "jsconfig.json")

def fit(node):
    """The layout without the blocks whose mod is not installed: Herdr does not show a layout that names a missing one."""
    if "children" not in node:
        return
    node["children"] = [c for c in node["children"] if not (c.get("content") or {}).get("mod") or have(c["content"]["mod"])]
    for child in node["children"]:
        fit(child)
    ids = [c["id"] for c in node["children"]]
    if ids and node.get("active", ids[0]) not in ids:
        node["active"] = ids[0]

def add_keys():
    """Adds the layout's section to keys.json. What was changed or added in that section stays."""
    file, mine = home / "keys.json", json.loads((here / "keys.json").read_text("utf-8"))
    try:
        now = json.loads(file.read_text("utf-8-sig"))
        if not isinstance(now, dict) or not all(isinstance(now.get(s, {}), dict) for s in mine):
            raise ValueError("it is not a list of sections")
    except FileNotFoundError:
        # A file with only this section would be taken for the person's own, without any of Herdr's keys.
        return print("KEYS ARE NOT SET: there is no keys.json yet. Start Herdr once, it writes one, then run this again.")
    except ValueError as e:
        return print(f"KEYS ARE NOT SET: keys.json cannot be read ({e}) and was not changed. Add this to it:\n{json.dumps(mine, indent=2)}")
    new = {**now, **{s: {**binds, **now.get(s, {})} for s, binds in mine.items()}}
    own = [k for s, binds in mine.items() for k, v in binds.items() if new[s][k] != v]
    if own:
        print("Your own choice for these keys of the layout was kept:", ", ".join(own))
    if new != now:
        first = home / "keys.json.before-graphite"
        if not first.exists():
            shutil.copyfile(file, first)
        file.write_bytes((json.dumps(new, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))

def add_layout():
    layout, file = json.loads((here / "layouts" / f"{NAME}.json").read_text("utf-8")), home / "layouts" / f"{NAME}.json"
    fit(layout)
    for key in ("terminal_menu", "toast"):
        if key in layout and not have(layout[key]):
            del layout[key]
    layout["link_handlers"] = [m for m in layout.get("link_handlers", []) if have(m)]
    new = (json.dumps(layout, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    if file.exists():
        if file.read_bytes() == new:
            return
        shutil.copyfile(file, f"{file}.old")
        print(f"The layout file was different. The one before is kept as layouts/{file.name}.old")
    file.parent.mkdir(exist_ok=True)
    file.write_bytes(new)

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, allow_abbrev=False)
    p.add_argument("--needs", action="store_true", help="get the missing mods of other projects from GitHub")
    p.add_argument("--switch", action="store_true", help="show the layout when done")
    args = p.parse_args()
    if not home.is_dir():
        sys.exit(f"Herdr's folder is not there: {home}. Start Herdr once first.")
    needs, ours = [m for _, _, mods in NEEDS for m in mods], [m for m in (here / "mods").iterdir() if m.is_dir()]
    were = [m for m in needs + [m.name for m in ours if not m.name.startswith("graphite-")] if have(m)]
    if args.needs:
        fetch()
    # The pictures and fonts first, the layout last: Herdr reloads on every file.
    for mod in sorted(ours, key=lambda m: m.name != "graphite-kit"):
        if mod.name not in were:
            for f in mod_files(mod):
                put(f, home / "mods" / mod.name / f.relative_to(mod))
    put(here / "themes" / f"{NAME}.json", home / "themes" / f"{NAME}.json")
    add_layout()
    print("Installed in", home)
    if were:
        print("These mods were there already and were not changed:", ", ".join(were))
    for mod in ours:
        if mod.name in were and not all(same(f, home / "mods" / mod.name / f.relative_to(mod)) for f in mod_files(mod) if f.suffix in (".js", ".py")):
            print(f"Your {mod.name} is not the version of this folder. If a part of the layout does not work, move mods/{mod.name} to another place and run this again.")
    gone = [m for m in needs if not have(m)]
    if gone:
        print("Not there, so their parts are left out or do nothing:", ", ".join(gone), "\nGet them with: python install.py --needs")
    add_keys()
    if args.switch:
        try:
            failed = subprocess.run(["herdr-app", "do", "layout.switch", json.dumps({"name": NAME})]).returncode
        except OSError as e:
            failed = e
        if failed:
            sys.exit(f"The layout is installed but not shown ({failed}). Open Herdr and press Ctrl Shift L until it shows.")

if __name__ == "__main__":
    # A folder name that the console cannot print must not stop it.
    sys.stdout.reconfigure(errors="replace")
    sys.stderr.reconfigure(errors="replace")
    try:
        main()
    except OSError as e:
        sys.exit(f"Stopped: {e}\nRun the same command again, it goes on where it stopped.")
