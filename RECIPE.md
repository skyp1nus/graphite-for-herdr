# Herdr Graphite

One sidebar shows every coding agent: which one waits for you, which has finished and which still works. With a Git panel, a "Search or run" palette, agents on your servers and a page that says when your weekly Claude limit runs out. Dark and grey: orange means an agent needs you, blue means one has finished.

![Herdr Graphite](preview.png)

The pictures are the design files rendered with made-up projects and numbers. The build differs from them: times have no seconds, an agent on a server has no ring and no exact question, and project colours are given in order.

## What you see

Everything is on `#0a0a0c`. Panels are `#161618`, popovers `#1e1e21`, the selected thing `#343437`. Text is Inter Graphite (Inter without its hints, which draws even letters at this size on Windows), 13 px on 16 px lines, second lines 11 px on 14 px. Text colours: `#f5f5f7`, then `#c0c0c7`, `#a1a1a8`, `#8e8e96`. Terminals keep the font from Herdr's settings.

![One agent, sidebar grouped by project](images/main.png)

- **Sidebar**, 296 px. A card 8 px from the window's left, top and bottom edges, radius 16, border `#ffffff12`.
  - Head, 44 px: hide sidebar, the machine shown ("This computer" with an up and down arrow), plus.
  - "Search or run", 32 px high, with its key at the right. Under it a switch of two: "Spaces" and "By status".
  - The list. In "Spaces" each group is a project folder with an 11 px title. If the folder's repository is on GitHub, the title also has its open pull requests and open issues. In "By status" the groups are Needs you, Finished, Working, Idle, Not connected, Terminals.
  - A row: a 16 px state mark, the agent's name, a second line in 11 px, and for a Claude Code agent on this computer a 14 px ring with the share of its context used.
  - Under the groups: "Home" when nothing works in the home folder, and "Parked", a closed list of repositories with nothing open.
  - Foot, three rows of 32 px: "Claude week" with a 72 px meter, a tick where an even pace would be, and the percent; "Back after restart" with the number of saved chats; "Settings" and a help button.
- **Top bar**, 60 px, no system title bar. From the left: Back and Forward; the tab's name with "folder, program" under it (on a server the tab's name, the space and the program); plus. From the right: minimise, maximise, close; a group of six buttons (editor, files, search, Git, issues, databases); quick actions. With two or more tabs the title becomes tabs 32 px high, 88 to 288 px wide. With the sidebar hidden, a pill at the left shows a button to bring it back, how many agents need you, have finished and work, and the week's meter.
- **Terminals.** One pane fills the space, without a frame or a header. Two or more become cards: background `#111113`, border `#28282a`, radius 12, 8 px between them and round them, border `#59595a` on the focused one, and a 40 px header with the state mark, the name and a zoom button. A close button appears when the pointer is over it.

![Two agents side by side](images/split.png)

- **Side panel**, 376 px, 280 to 900 px by dragging, background `#101012`. It shows one of files, search, Git, issues, databases.

![The Git panel](images/changes.png)

- **Usage page**, in place of the terminals. A sentence of 26 px ("Claude runs out Friday at 10:00"), the percent used, a 260 px chart of the week, then the tokens of 24 hours, 7 days, 30 days or all time: bars by hour, day or week in the projects' colours, a table of projects, the biggest sessions, the models, and a calendar of active days. Projects are `#00a888`, `#9887ef`, `#e24d8b`, then `#5a8fd8` and `#b39236`; the rest and work outside projects are greys. The forecast is red, `#ff4245`, only when the week runs out before it resets.

![The Usage page](images/usage.png)

- **Cards over the window**, radius 18 or 14, background `#1e1e21`: the palette (640 px wide, 112 px from the top), Add machine (560 px, 96 px from the top), quick actions (360 px, under its button), the machine menu (288 px, under the machine's name), the week (272 px, above the sidebar's foot).

![Search or run](images/palette.png)

![Add machine](images/add-machine.png)

## How it behaves

**Agent states.** The mark, and the second line of the row:

| State | Mark | Second line |
|---|---|---|
| Needs you (`blocked`) | filled `#ff9230` circle with a dark exclamation mark | what it asks, in `#ffb46e`: "Approve edit to VideoPlayer.tsx", "Approve: " and the command's description, the first 60 characters of a question, "Approve the plan". If that is not known: "Needs your answer" |
| Finished, not seen yet (`done`) | `#0091ff` dot | "Finished" |
| Working (`working`) | a ring with a white arc, one turn a second | "Working 12m". No time in the first minute |
| Idle (`idle`) | small grey ring | "Idle 20m", and ", cache expired" when Claude's prompt cache has run out |
| Not connected (its machine is lost) | dashed grey ring | "Last seen working", "Last seen waiting for you", "Last seen finished" or "Last seen idle" |

The name is semibold (600) for the focused agent and for one that needs you or has finished, else medium (500). A tab with several agents shows the most urgent state. Idle tabs have no mark.

The state comes from Herdr, for every agent Herdr knows. The question, the context ring and the cache come from Claude Code's own files, so only a Claude Code agent on this computer has them.

**Sidebar.**
- Click a row: goes to that agent. Right-click: Over9k's menu for the pane.
- Hover a group: a plus beside its title that starts an agent in that folder. Click the pull request or issue count: that list on github.com in the browser.
- Machine name: a menu with all machines, this computer, and each server with its state ("3 agents, 1 needs you", "Not connected for 12 minutes", "Needs a login"). Picking one filters the list. "Add machine…" opens the dialog, "Manage machines" opens Herdr's settings.

![The machine menu](images/machines.png)

- "Claude week": a card with the percent, one sentence on the pace, "Show all usage" and a button that reads the limit again. The meter is red when the week runs out before it resets or is used up, grey without a reading or when the last one is older than 6 hours.
- "Back after restart": types `claude --resume` into every saved terminal that sits at a bare shell. It says "Set up" while Claude Code's hook is missing.

**Top bar.**
- Back and Forward go through the last 100 places (tabs and the Usage page). The way back is kept over a restart, the way forward is not.
- Tabs: drag to reorder, double-click to rename, middle-click to close without a question (Herdr itself asks before the last tab of a space), right-click for Over9k's menu. The close button asks first when an agent in the tab works or waits.
- A panel button opens its panel, and closes it when it is already shown. The editor button opens the editor as a pane beside the terminal.
- The bar and the sidebar move the window when dragged; a double-click maximises it.

![The sidebar hidden](images/focus.png)

**Git panel.** Read only. It lists changed files with added and deleted lines, or a word: Conflict, Binary, Renamed, Deleted, New, Mode, Folder, Submodule. Click a file for its diff, double-click to open it in the editor. A clean repository shows what is committed on the branch against its base. A folder that is no repository shows a list of the repositories up to two folders deep (not for the home folder or the top of a disk). It works on servers too. At most 1000 files and 2000 lines of a diff are drawn.

**A lost server.** A 56 px strip above its panes: "No connection to home-server for 12 minutes. This is the last screen it sent. If the server is up, the agent is still working there." If it needs a login, the strip shows `hc machine login <name>` with a Copy button.

![A lost server](images/offline.png)

**Cache expired.** When the focused Claude Code chat is idle or finished, its prompt cache has run out and it has 5% of context or more, a line over a single pane says how many tokens the next message reads again. "Clear and recap" there, or in the header of a split pane, renames the chat to "[Cleared] …", sends `/clear`, asks Claude to read the old transcript and sum it up, and names the new chat. That uses tokens. The x hides the line until the cache runs out again.

**Add machine.** It lists the hosts of `~/.ssh/config`, the machines that are added already, and a field for another address. Add runs `hc machine add`. If the server needs something first (a password, a new host key, Herdr installed), the card shows the command to run in your own terminal, with Copy, and the list notices when it is done. If a Linux server stops programs at logout, it shows `sudo loginctl enable-linger -- <user>`.

**Palette.** Empty, it shows up to three agents and the common commands. Typing also searches spaces, tabs, past Claude chats, the layouts, the dark themes (the light ones when a light theme is on) and Herdr's other commands that need no target. It also reads the query as if it had been typed on the other keyboard layout (Ukrainian or Russian). Up, Down, Page Up, Page Down, Enter, Esc; a press outside closes it.

**Quick actions.** The actions of Power Tools' `quick-actions` that fit the folder you are in. Enter or a click runs one in a new tab or in the background; "New action" opens the form of that mod.

![Quick actions](images/quick.png)

**Usage.** The chart shows what each project used of the week, a dashed line for an even pace, the forecast, and red from the moment it runs out. The nights from 00 to 08 do not count toward the pace. When the last reading is older than 6 hours, the forecast is hidden and the page says when it was read.

![An old reading](images/usage-stale.png)

**Hide names** (Ctrl Shift H), for screen sharing: "Project A", "Session 1", "Server A" in place of the names, and no diffs. It does not change what is inside the terminals.

**Keys** (section `layout:herdr-graphite` of `keys.json`, active only in this layout):

| Keys | Command |
|---|---|
| Ctrl Shift P, Ctrl Shift K | `mod.open:graphite-palette` |
| Ctrl Shift B | `graphite-data.sidebar` |
| Ctrl Tab | `graphite-data.switcher` |
| Ctrl Shift W | `graphite-data.close-tab` |
| Ctrl Shift X | `graphite-data.close-pane` |
| Alt E | `graphite-data.editor` |
| Alt G | `graphite-data.changes` |
| Alt Shift F | `graphite-data.search` |
| Alt Shift D | `graphite-data.database` |
| Alt Shift U | `graphite-data.usage` |
| Alt Q | `graphite-bar.quick` |
| Ctrl Shift H | `graphite-data.names` |
| Alt Shift Left, Alt Shift Right | `graphite-data.back`, `graphite-data.forward` |

## Built from

**The fast way.** This repository is the working copy. Clone it and run `python install.py --needs` (`python3` on macOS and Linux, or `py` on Windows; 3.9 or newer, no packages). It copies the layout, the theme, the mods and the one keys section into `~/.config/herdr-app`, and downloads the missing mods of other projects. Build from the text only what you want to change.

**If you add it for someone:**
- Do not copy the files by hand. The layout names eight mods that are not in this repository, and they need more (the table below). Herdr does not show a layout that names a missing mod.
- Before you run it, tell the person what is under "Programs it runs", "Files it reads", "Files it writes" and "Network" here, and that `--needs` downloads mods of three other projects from GitHub. To read those first, open the commits in the table. Without `--needs` the layout works with fewer parts.
- The installer replaces no mod that is there already, except `graphite-*`. It prints which ones it kept and which are missing, and says "KEYS ARE NOT SET" when it could not add the keys. Pass that on.
- The keys work only in this layout, but there they go before the person's own `global` keys: Ctrl Tab, Ctrl Shift K, Ctrl Shift P, Ctrl Shift W, Ctrl Shift X, Ctrl Shift B, Ctrl Shift H, and Alt with E, G, Q, Shift D, Shift U, Shift Left, Shift Right. Look in their `keys.json` and ask about those they use for something else.
- Run `herdr-app check` on the `graphite-*` mods and `claude-resume`. Do not run it on the downloaded `over9k`: this layout only takes pictures from that folder, and a check starts Over9k's whole sidebar, which writes files to `~/.local/share/over9k`.
- Ask whether they want the two set-ups that change `~/.claude/settings.json` (chats after a restart, the weekly limit). The README has them. The installer does not touch that file.

**The tree**, `layouts/herdr-graphite.json`:

```
root (row, titlebar none, theme herdr-graphite, ui_font "Inter Graphite", terminal_padding [24, 10])
  sidebar            graphite-side, 296 px, window_drag
  work (column)
    bar              graphite-bar, 60 px, window_drag
    pages (stack)
      agents-page (row, divider 1 px)
        deck (column)
          notice       graphite-pane { role: "offline" }, 56 px, hidden
          panes (row)
            margin-left     8 px, hidden
            main            { tab: "active" }, pane.header graphite-pane 40 px,
                            floating at the top: graphite-pane { role: "banner" }
            margin-right    8 px, hidden
          margin-bottom     8 px, hidden
        panel (column, 376 px, hidden)
          panel-line        1 px
          panel-body (stack): files, search, changes, issues, database
      usage-page       graphite-usage
    engine             graphite-data, 0 px
    chats              claude-resume, 0 px
    search-keys        project-search { keys: true, show: ... }, 0 px
    quick-runner       quick-actions { part: "status" }, 0 px
```

The root also names `terminal_menu: "pane-menu"`, `toast: "toast-names"` and `link_handlers: ["editor-links"]`.

**The mods of this layout.**
- `graphite-kit`: the icons and the font files. It draws nothing itself. Most icons are the 16 px drawings of [Hairline Icons](https://github.com/Hairline-UI/hairline-icons), MIT. The state marks and the context rings were drawn for this layout.
- `graphite-data`: the engine, a block of 0 px. It reads the facts, keeps them in shared state, and runs the layout's commands, so both work with the sidebar hidden. Shared keys: `graphite.info`, `graphite.week`, `graphite.nolimits`, `graphite.tops`, `graphite.repos`, `graphite.projects`, `graphite.machines`, `graphite.chats`, `graphite.history`, `graphite.recap`.
- `graphite-side`: the sidebar. Without props the card; `{ role: "week" }` the limit's popover; `{ role: "computers" }` the machine menu.
- `graphite-bar`: the top bar. Every 250 ms it also shows or hides the 8 px margins round split panes and the notice of a lost server.
- `graphite-pane`: without a role the header of a split pane; `{ role: "banner" }` the expired cache; `{ role: "offline" }` the notice.
- `graphite-changes`: the Git panel. `graphite-usage`: the Usage page. `graphite-palette`, `graphite-machines`, `graphite-quick`: the three cards, opened as overlays without a frame.
- `claude-resume`, changed for Windows. `hook.py` saves which Claude chat runs in which terminal; `main.js` brings them back once per start of herdr-core.
- `kit.js` holds the colours, the state marks, the small controls and the naming of agents. Mods cannot import each other, so the same file lies in nine of them. Change all nine together.

**Mods of other projects** (`install.py --needs` gets them at these commits):

| Repository | Commit | Folder | Mods |
|---|---|---|---|
| [herunan/herdr-over9k](https://github.com/herunan/herdr-over9k), MIT | `617c8cbb6515f452cf1e5a0dbe5ed6e0ad4e844f` | `over9k/mods/` | `over9k`, `over9k-new-menu`, `over9k-menu`, `over9k-close`, `over9k-rename`, `over9k-switcher`, `over9k-options`, `over9k-handoff`, `over9k-server-stop`, `over9k-todos` |
| [stefanoginella/herdr-powertools](https://github.com/stefanoginella/herdr-powertools), Apache-2.0, `quick-actions` MIT | `6ab018404c09223374df8333d51dea202d04d854` | `packages/<package>/mods/<mod>` | `file-explorer`, `project-search`, `database-explorer`, `file-editor` and `editor-links` (package `file-editor`), `quick-actions`, `powertools-settings`, `pane-menu`, `toast-names` (package `hide-names`) |
| [jankeesvw/herdr-issues](https://github.com/jankeesvw/herdr-issues), MIT | `15ffaad00d37efe17ef952109a3198fe299ecb67` | `mods/` | `issues` |

They are the new agent menu, the right-click menus, the question before closing, the agent switcher, the options, the notifications, the files, search, database and issues panels, the editor and quick actions.

**From Herdr.** `agents()`, `spaces()`, `panes()`, `terminals()`, `focused()`, `layout()`, `layouts()`, `themes()`, `commands()`, `keys()`, `settings()`, `theme()`, `window()`, `props()`, `shared()` and `setShared()`, `setAgentOrder()`, `exec()` (with `on` for a server), `hc()`, `run()`, `openOverlay()`, `closeOverlay()`, `home()`, `appHome()`, `watchFolder()`, `readTextFile()`, `writeTextFile()`, `nextCommand()`, `notify()`, `checking()`. Commands: `space.select`, `space.close`, `tab.select`, `tab.move`, `tab.rename`, `tab.close`, `pane.focus`, `pane.split`, `pane.close`, `pane.zoom`, `layout.show`, `layout.hide`, `layout.toggle`, `layout.select`, `layout.resize`, `mod.open`, `app.settings`, `window.minimize`, `window.maximize`, `window.close`. The palette runs others too, for example `space.new`, `tab.new`, `layout.switch` and `app.theme`.

**Programs it runs.**
- `git`: repositories, changes, diffs. `sh` for the scripts that look for repositories; on Windows the `sh.exe` that comes with Git.
- `gh`: the pull request and issue counts, and the issues panel.
- `hc`: the machine list, adding a machine, which terminals are open and what runs in them, and text typed for "Clear and recap" and after a restart. `sysctl` only when `hc server status` gives no process id. `herdr-app status`: every 400 ms while quick actions are open, to see when the card closes.
- `python3`, or `python` when that fails: `claude-info.py` every 5 seconds while a Claude Code agent is open and the window is visible, the list of parked repositories, the list of past chats, the hook.
- `node`: `collect.mjs` for the Usage page, when it opens and every 5 minutes while you look at it. It searches with `rg` when that is on your PATH.
- `claude`: `claude --resume` typed into a terminal, or in a new tab for a past chat from the palette.
- On a server, through `exec` with `on`: `git`, `sh`, `uname`, `pwsh` on a Windows server, and `open` on a Mac to show its privacy settings when you ask for them.

**Files it reads outside its folder.** `~/.claude/sessions/*.json`, `~/.claude/projects/**/*.jsonl` (the transcripts), `~/.claude/stats-cache.json` (older token counts), `~/.claude/settings.json` (only whether the hook is there), `~/.claude/statusline/.usage-cache.json` (the week's limit), `~/.ssh/config` and the files it includes (when Add machine opens), and the repositories you work in, with the result files of `claude plugin eval` there. In Herdr's own folder: `settings.json` (where worktrees go), `data/claude-resume/`, `data/quick-actions.json`, every `mods/*/mod.json`. To find the terminal of each Claude Code it also looks at the running processes: their parents on Windows, their `HC_TERMINAL_ID` on Linux and macOS.

**Files it writes.** `~/.local/state/herdr-usage/` (token history), `~/.cache/over9k/agents/` (what it read of each agent), `data/claude-resume/` (the hook), and Herdr's shared state.

**Network.** The graphite mods make no connection of their own. `gh` asks GitHub for the counts: it sends the owner and name of the GitHub repositories you work in, when a new folder appears and every 5 minutes while the window is visible. `hc` and commands on a server go over your SSH connection. "Clear and recap" and `claude --resume` make Claude Code work, which talks to Anthropic as usual. The mods of other projects have their own traffic: `issues` uses `gh` and `curl` for issues and pictures from GitHub, Over9k's new agent menu asks the local model servers you have set up whether they are running, and the database panel runs `docker ps` and connects to your databases.

## Watch out

- `line_height(1.4)` is a multiplier. A height in pixels must be a string: `line_height("16px")`.
- Never keep a promise in a module variable. A reload strands an open one and everything that awaits it. Keep the result.
- Shared state cannot be written and layout commands cannot run while a mod draws. Do it in a timer or a task.
- A server that lost its connection still lists its agents with their last status. Ask `hc machine ls --json` for the machine's state before you show one as working. Between two tries the state is "connecting": count that as lost too.
- Herdr refuses a layout that names a mod that is not installed. `install.py` leaves out the blocks whose mod is missing. Install the mods first and the layout last.
- A press beside a popup closes it before the button under the pointer gets its click. Remember when it closed, or the button opens it again.
- `claude-info.py` reads files that Claude Code does not document. A new version of Claude Code can change them.
- The week's limit is only known when something writes `~/.claude/statusline/.usage-cache.json`. This layout does not write it. The README says how. Without it the meter is empty, the card and the Usage page say that a set-up is missing, and the Usage page shows the tokens only.
- "Read limits now" reads that file again. It does not ask Anthropic.
- "Parked" needs a projects folder that is not the home folder. It is picked in Over9k's options (the question mark, Folders, Projects: shared `sidebar.options`, `locations.projects`), or found by Over9k's own sidebar if that has run (shared `over9k.locations`). Without one there is no "Parked".
- The editor's own keys (Ctrl S and the rest) are not bound; the editor has a Save button. Add them from Power Tools' `keys.windows.json` if you want them.
- `herdr-app check` runs `init()`, `exec()` and `hc()` for real. A mod that types into terminals must stop when `checking()` is true, as `claude-resume` does here.
- **Made and tried on Windows 11 with Herdr 0.1.21 only. macOS and Linux are not tried.** What to change or check there:
  - Window buttons: `graphite-bar` draws them when `window().buttons` is not false. On a Mac the system draws its own over the layout. Set `traffic_lights: [x, y]` on the root and leave room for them in the sidebar's 44 px head, and at the left of the bar when the sidebar is hidden.
  - Keys: `keys.json` uses Ctrl and Alt. On a Mac use Cmd, and choose other keys for Alt E, Alt G and Alt Q, because Option with a letter types a character.
  - Key names in the tooltips, "Ctrl Shift P" in the sidebar and "Ctrl ," in its foot are written in the code of `graphite-side` and `graphite-bar`. The pane headers read them from `keys.json`. So does the palette, but `catalog.js` there writes Cmd as "Win".
  - Programs: an app started from the Finder may not have your shell's PATH. Check that `git`, `gh`, `node` and `python3` are found.
  - `claude-info.py` has its own branch for Linux (`/proc`) and macOS (`ps`). Those two have not been run in this version.
  - `hook.py` needs `python3` in the hook's command.

## Done when

- `python install.py --needs` prints "Installed in", and neither "Not there" nor "KEYS ARE NOT SET".
- `herdr-app check` passes for each `~/.config/herdr-app/mods/graphite-*` folder and for `claude-resume`.
- The layout opens with Ctrl Shift L (press it until it shows, it goes to the next layout), and `herdr-app status` names no error.
- An agent that asks for permission is orange with the question under its name. After it ends in a tab you do not look at, it is blue with "Finished". After you look at it, it is idle.
- Two panes are cards with headers and 8 px round them. Close one: the other fills the space again, without a header.
- Ctrl Shift B hides the sidebar, and the pill in the bar shows the same counts and percent.
- Alt G shows the changes of the focused terminal's repository. Change a file outside: the list follows within a few seconds.
- Ctrl Shift P, a word, Enter goes to the agent or runs the command.
- Alt Shift U opens Usage. With no reading yet it says so and still lists the tokens. Back returns to the terminal you came from.
- Pull the network from a server: its agents become "Last seen …" and the strip shows. Connect it again: both go.
- Switch to another layout and back: the sidebar, the panel and the keys work as before.
