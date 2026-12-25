# Herdr Graphite

A dark layout for the [Herdr](https://herdr.dev) desktop app. One sidebar shows which coding agent waits for you, which one has finished and which one still works; colour is used mostly for that.

![Herdr Graphite](preview.png)

The pictures here are the design files rendered with made-up projects and numbers. The real window looks the same, apart from this:

- Times are whole minutes: "Working 1m", not "Working 1m 6s".
- For agents on a server the context percent and the exact question are not known. There is no ring, and the line says "Needs your answer".
- Under the title of a single tab on a server you see its name, the space and the program.
- Everything inside the terminals is drawn by Claude Code, not by this layout.
- Project colours on the Usage page are given in order, so yours will differ.
- "Parked", the repositories with nothing open, shows after you pick your projects folder: the question mark at the bottom of the sidebar, then Folders, Projects. This is a part of Over9k, so it needs `--needs` below.

## What you get

### Every agent in one list

![One agent open, the others in the sidebar](images/main.png)

Agents are grouped by project, or by status. Under each name is what it does or how long it has been idle, and for Claude Code how full its context is. A project on GitHub also shows its open pull requests and issues.

### Panes side by side

![Two panes, one agent asks for permission](images/split.png)

Split panes become cards with the agent's name on top. Orange means the agent needs you, and the sidebar says what it asks. Blue means it has finished and you have not looked yet.

### Git

![The Git panel](images/changes.png)

What is not committed in the repository of the terminal you are in, and the diff of the file you pick. The panel only reads. A double-click opens the file in the editor.

### Search or run

![The palette](images/palette.png)

Ctrl Shift P finds agents, spaces, tabs, past Claude chats, commands, layouts and themes.

### Quick actions

![Quick actions](images/quick.png)

Your own commands for the project you are in, in a new tab or in the background. The list and the form come from Herdr Power Tools.

### Servers

![The machine menu](images/machines.png)

The menu shows each machine and how many agents run there. Pick one to see only its agents.

### Add a server

![Add machine](images/add-machine.png)

The hosts of your SSH config with an Add button, or type an address. If the server needs something first, you get the command to copy.

### When the connection is lost

![A server without connection](images/offline.png)

The server's agents say "Last seen working" and so on, instead of looking busy. The last screen stays, with a line above it that says since when there is no connection.

### Without the sidebar

![The sidebar hidden](images/focus.png)

Ctrl Shift B hides the sidebar. The top bar then shows how many agents need you, have finished and work, and the week's limit.

### Usage

![The Usage page](images/usage.png)

Whether your weekly Claude limit will last until it resets, which project used it, and where the tokens went. The limit needs a small set-up, see below. The tokens work without it.

### An old reading

![Usage with an old reading](images/usage-stale.png)

When the limit was last read more than 6 hours ago, the page says so and hides the forecast.

### Without a picture

- **Cache expired.** When an idle Claude Code chat has lost its prompt cache, a line says how many tokens the next message reads again. "Clear and recap" clears the chat, has Claude read the old transcript and sum it up, and names the new chat. This uses tokens.
- **Back after restart.** Claude Code chats come back in their terminals after Herdr's core was restarted. This needs a hook, see below.
- **Hide names.** Ctrl Shift H puts "Project A" and "Session 1" in place of the names, for screen sharing. It does not change what is inside the terminals.

## Install

You need Herdr, started at least once, and Python 3.9 or newer. Python, Git, Node, the GitHub CLI `gh` and ripgrep `rg` are used later too, when your PATH has them:

| Without | You lose |
|---|---|
| Python as `python3` or `python` | what an agent asks, the context ring, "cache expired", past chats in the search, the chats after a restart |
| Git | the Git panel, grouping by repository |
| Node | the tokens on the Usage page |
| `gh` | the counts of pull requests and issues, the issues panel |
| `rg` | the search panel |

**With your agent.** Tell it:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: https://github.com/skyp1nus/graphite-for-herdr/tree/main
```

It should run `install.py` and not copy the files by hand, because the layout also uses mods that are not in this repository.

**By hand.**

```
git clone https://github.com/skyp1nus/graphite-for-herdr
cd graphite-for-herdr
python install.py --needs --switch
```

If there is no `python`, write `python3` on macOS and Linux or `py` on Windows.

The installer copies the layout, its theme and its mods into `~/.config/herdr-app`, and adds one section to `keys.json`. The `keys.json` from before is kept as `keys.json.before-graphite`. If it cannot read your `keys.json`, for example because of comments, it changes nothing in it and prints what to add. A mod you already have is not replaced, except the `graphite-*` ones, and the installer names those it kept. It runs nothing that it downloads. `--switch` shows the layout at the end.

**Update.** `git pull`, then the same command again. It replaces the `graphite-*` mods and the layout file, and keeps the layout file from before as `herdr-graphite.json.old`. Keys you changed in the section `layout:herdr-graphite` stay. To get another version of any other mod, delete its folder first.

`--needs` downloads the mods of other people that are missing, from `codeload.github.com`, at fixed commits:

| From | What it is for |
|---|---|
| [herunan/herdr-over9k](https://github.com/herunan/herdr-over9k), about 20 MB | the new agent menu, the right-click menus, the agent switcher, the question before an agent is closed, help and options |
| [stefanoginella/herdr-powertools](https://github.com/stefanoginella/herdr-powertools), about 10 MB | files, search, databases, the editor, quick actions, the terminal menu |
| [jankeesvw/herdr-issues](https://github.com/jankeesvw/herdr-issues), about 1 MB | the issues panel |

Without `--needs` the sidebar, the top bar, the Git panel, the palette, Usage, Add machine and the chats after a restart are installed. The blocks and buttons of the missing panels are left out. The plus button, the right-click menus, the switcher, the editor and quick actions need the mods above, and so does closing a tab in which an agent works. Ctrl Shift W then does not close the last tab of a space either.

**Go back.** Ctrl Shift L goes to the next layout: press it until yours shows. Your other layouts are not changed. If the window is ever unusable, Ctrl Alt Shift Escape goes back to Herdr's own layout. Herdr then sets the shown layout file and `keys.json` aside as `*.reset-<time>`.

**Remove it.** Switch to another layout first. If you added the hook or the status line below, take them out of `~/.claude/settings.json`. Then delete, in `~/.config/herdr-app`: `layouts/herdr-graphite.json`, `themes/herdr-graphite.json`, the `mods/graphite-*` folders, `mods/claude-resume`, and the section `layout:herdr-graphite` in `keys.json`. The mods from the table above stay until you delete them too; another layout may use them. So do the saved data: `data/claude-resume`, `keys.json.before-graphite` and `layouts/herdr-graphite.json.old` in that folder, `~/.local/state/herdr-usage`, `~/.cache/over9k`, and the status line script if you saved it.

## Optional set-up

The installer does not touch Claude Code's settings. Do these yourself, in `~/.claude/settings.json`, and add to what is already there. Write the full path with forward slashes. On macOS and Linux write `python3` for `python`. If you moved Claude Code's folder with `CLAUDE_CONFIG_DIR`, this layout does not find it: it looks in `~/.claude`.

**Chats that come back after a restart.** This hook writes down which chat runs in which terminal:

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "command": "python \"C:/Users/you/.config/herdr-app/mods/claude-resume/hook.py\"" }] }],
    "SessionEnd": [{ "hooks": [{ "type": "command", "command": "python \"C:/Users/you/.config/herdr-app/mods/claude-resume/hook.py\"" }] }]
  }
}
```

It covers chats that start after you add it. "Back after restart" in the sidebar then shows how many are saved. Until then it says "Set up".

**The weekly limit.** Claude Code gives the limit only to its status line command. Save [claude-statusline.mjs](https://raw.githubusercontent.com/stefanoginella/herdr-powertools/6ab018404c09223374df8333d51dea202d04d854/packages/agent-usage/mods/agent-usage/claude-statusline.mjs) from Herdr Power Tools as `~/.claude/claude-statusline.mjs` and add:

```json
{
  "statusLine": { "type": "command", "command": "node \"C:/Users/you/.claude/claude-statusline.mjs\"" }
}
```

It writes the limit to `~/.claude/statusline/.usage-cache.json`, where this layout reads it, and shows "week 38%" as the status line. To keep a status line you already have, put `--` and its command at the end (a program with its arguments, not a `.cmd` file). The first reading comes after Claude's next answer. It needs a Claude subscription.

**Pull requests and issues.** Sign in once with `gh auth login`.

**Databases.** The panel needs the program `herdr-db` on your PATH. It is in Herdr Power Tools, and the installer does not install it.

## Keys

These work only while this layout is shown.

| Keys | What they do |
|---|---|
| Ctrl Shift P or Ctrl Shift K | Search or run |
| Ctrl Tab | Switch agents |
| Ctrl Shift B | Show or hide the sidebar |
| Alt Shift Left, Alt Shift Right | Back, Forward |
| Alt E | Editor |
| Alt G | Git |
| Alt Shift F | Search in files |
| Alt Shift D | Databases |
| Alt Shift U | Usage |
| Alt Q | Quick actions |
| Ctrl Shift H | Hide names |
| Ctrl Shift W | Close the tab. It asks first if an agent works in it or it is the last tab of its space |
| Ctrl Shift X | Close the pane, with the same question |

Herdr's own keys stay as they are, for example Ctrl Shift T for a new tab, Ctrl Shift O to split, Ctrl Shift Z to zoom a pane and Ctrl Shift L for the next layout. The keys of this layout go before the same keys in the section `global`: Ctrl Tab goes through agents and not tabs, and Ctrl Shift K opens the search and not Herdr's picker. Alt E, Alt G and Alt Q no longer reach the program in the terminal. If you miss one, change it in the section `layout:herdr-graphite`: `"alt-e": "terminal"` gives Alt E back to the program.

The installer does not set the editor's own keys, such as Ctrl S; the editor has a Save button. If you want the key, add `"mod:file-editor": { "ctrl-s": "file-editor.save" }` to `keys.json` as a section of its own.

## What it reads and runs

A Herdr mod is a program with your rights, so here is what these do.

- **It reads** Claude Code's session files, transcripts and usage numbers in `~/.claude`, whether the hook is in `~/.claude/settings.json`, your SSH config when you open Add machine, the Git repositories you work in, and the list of running programs, to find the terminal of each Claude Code. It looks for repositories up to two folders deep in your projects folder, and in the folder you are in when that is no repository.
- **It writes** a token history to `~/.local/state/herdr-usage`, what it read of each agent to `~/.cache/over9k`, and its state to Herdr's folder. It does not write to your repositories. The editor and quick actions do what you tell them.
- **It runs** `git`, `gh`, `rg`, `hc`, `herdr-app status`, `sh`, `python`, `node` and `claude`, and on your servers `git`, `sh`, `pwsh` and, on a Mac, `open`. Add machine runs `hc machine add` for the server you pick. It types into a terminal only to bring back a chat and for "Clear and recap".
- **It sends** the owner and name of the GitHub repositories you work in to GitHub, through `gh`, to count pull requests and issues: when you open a new project and every 5 minutes while the window is visible. The `graphite-*` mods and `claude-resume` make no other connection of their own. Work on your servers goes over your SSH connection.
- **The mods of other people** do more: the issues panel asks GitHub, the database panel looks for databases in Docker and connects to yours, and Over9k's new agent menu asks the local model servers you have set up whether they are running. Over9k's options, behind the question mark, change Claude Code's settings or your `CLAUDE.md` when you turn on a switch that says so. Read their pages.

## Tested on

Windows 11 with Herdr 0.1.21 and Claude Code. macOS and Linux are not tried. [RECIPE.md](RECIPE.md) lists what would have to change there. Other agents show in the list with the state Herdr gives them, without the context ring and the exact question.

## Thanks and licences

Herdr Graphite is under the Apache License 2.0 ([LICENSE-APACHE](LICENSE-APACHE)). Parts of it come from others, and [NOTICE](NOTICE) says which:

- [Over9k for Herdr](https://github.com/herunan/herdr-over9k) by herunan, MIT: reading Claude Code's state, "Clear and recap", closing with a question, past chats.
- [Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools) by Stefano Ginella, Apache License 2.0: the token counting, the pace of the week and part of the Git panel. Its `quick-actions` is by Douglas Cunha, MIT.
- [claude-resume](https://github.com/jordanlyall/herdr-claude-resume) by Jordan Lyall, MIT: chats after a restart. Its mod is included here, changed for Windows.
- [Herdr](https://herdr.dev), Apache License 2.0: adding a machine, the pane header and the command names started from its own mods.
- [Hairline Icons](https://github.com/Hairline-UI/hairline-icons) by Hairline UI, MIT: most of the icons.
- [Inter](https://github.com/rsms/inter), SIL Open Font License 1.1: the font, renamed Inter Graphite.
- [herdr-issues](https://github.com/jankeesvw/herdr-issues) by jankeesvw, MIT: the issues panel, downloaded and not included.
