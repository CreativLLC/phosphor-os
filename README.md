<div align="center">

<a href="https://phosphor.creativllc.net">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/banner-poster.png">
    <img src="docs/media/banner.webp" alt="Phosphor-OS: the agent OS. A live Claude Code session HUD in amber phosphor on black." width="100%">
  </picture>
</a>

**The agent OS.** A retro CRT desktop and app to live in while you work with Claude Code agents.

[![License: MIT](https://img.shields.io/badge/license-MIT-f5a623?style=flat-square)](LICENSE) [![Claude Code](https://img.shields.io/badge/powered%20by-Claude%20Code-d97757?style=flat-square)](https://code.claude.com) [![Omarchy](https://img.shields.io/badge/built%20on-Omarchy%20%2F%20Arch-1793d1?style=flat-square)](https://omarchy.org) [![Runs on](https://img.shields.io/badge/app-Windows%20%7C%20macOS%20%7C%20Linux-222222?style=flat-square)](#two-flavors) [![Local models](https://img.shields.io/badge/local%20models-optional-555555?style=flat-square)](docs/LOCAL-MODEL.md)

[**Website**](https://phosphor.creativllc.net) &nbsp;·&nbsp; [**Trailer**](https://phosphor.creativllc.net/#trailer) &nbsp;·&nbsp; [**Install**](#two-flavors) &nbsp;·&nbsp; [**Docs**](docs/LINUX.md)

<table>
  <tr>
    <td width="33%"><a href="https://phosphor.creativllc.net/#see"><img src="docs/media/shot-hud.webp" alt="The session HUD: chat, mission steps, crew of sub-agents and stats" width="100%"></a></td>
    <td width="33%"><a href="https://phosphor.creativllc.net/#os"><img src="docs/media/shot-os.webp" alt="The whole desktop: bar, taskbar, notifications and the app in one amber look" width="100%"></a></td>
    <td width="33%"><a href="https://phosphor.creativllc.net/#phone"><img src="docs/media/shot-phone.webp" alt="The same session on a phone over Tailscale" width="100%"></a></td>
  </tr>
  <tr>
    <td align="center"><sub>See everything the agent does</sub></td>
    <td align="center"><sub>The whole OS, one look</sub></td>
    <td align="center"><sub>Same chats, from your phone</sub></td>
  </tr>
</table>

<sub>All footage is the app's demo mode with made-up data.</sub>

</div>

Amber (or green, or LCARS) phosphor on black. Powered by [Claude Code](https://code.claude.com), running Claude
(your own Anthropic login or API key) or a local model on your own GPU. Run **the app** on any computer, or make it
**the whole desktop** on [Omarchy](https://omarchy.org) Linux.

## Two flavors

| | The app | The desktop |
|---|---|---|
| Runs on | Windows 10 or 11, Apple Silicon Mac (untested), any x86-64 Linux | [Omarchy](https://omarchy.org) 4 (Arch + Hyprland) |
| What it changes on your computer | Nothing of the OS: a folder, a shortcut or menu entry, and a background server you can remove | The whole desktop, through the add-on pack in `os/`. Every change is listed in [docs/OMARCHY.md](docs/OMARCHY.md) and comes back off with `--undo` |
| The session HUD, chat tabs, AUTO, UNDO | yes | yes |
| DOCS, TODAY, the phone over Tailscale | yes | yes |
| Dictation inside the app | yes | yes |
| Dictation in any app (`Ctrl + Space`) | | yes |
| Theme, font and bar for the whole OS; taskbar; launcher on the Super key | | yes |
| Notifications that wait in the bar; clock popup with your events; night light | | yes |
| The screensaver for the whole computer | | yes |
| Markdown files open in DOCS on a double-click | | yes |
| Local models and the local image generator (optional) | Linux with an AMD card only, so far | yes (AMD card) |
| Install | [Linux](#install-the-app-on-linux), [Windows](#install-the-app-on-windows), [Mac](docs/MAC.md) | [Omarchy](#install-the-desktop-omarchy) |

## What you get

**See everything the agent does** (the session HUD)
- What the agent is doing right now, a plain-words summary, and the step list with a progress bar
- Context window gauge, model and thinking level, plan usage, files changed
- A pixel-art mascot that acts out what the agent is doing (reading, editing, running commands, searching the web), with sub-agents walking in as a crew while they work, plus a compact row per helper
- Connectors: which ones the chat has, their state, and how often it used each

**Work in chat tabs**
- One Claude Code session per tab, each in its own folder; tabs come back after a restart
- Done and needs-you markers on every tab, and a phone buzz when a turn finishes or the agent waits for you; with the Android app, a different sound for each and ALLOW / DENY on the alert
- AUTO: picks the model and thinking level for each message (a small decision model on your CPU decides first when you set one up, `docs/LOCAL-MODEL.md`; else Claude Haiku)
- COPY on every code block, and RUN on blocks of terminal commands (desktop app): one click opens a terminal window on your PC in the chat's folder, shows the command, runs it and stays open for more (Linux: your default terminal; Mac: Terminal; Windows: Windows Terminal or a console with PowerShell, cmd, and bash through Git Bash or WSL)
- Paths in replies are links (desktop app): a path to a file or folder that exists on your PC, in text, in `inline code` or as a markdown link (absolute, `~/...`, relative to the chat's folder, `file://`; `:line` is allowed), opens on a click. A folder opens in the file manager, a file in its default app, and a small folder icon after a file shows it in its folder. Files that could run code (scripts, programs, installers) are never opened, only shown in their folder
- Paths in replies on the phone or in a browser: a picture, video, audio, PDF or text file on the PC is a link too. A tap shows it over the chat (video and audio play with seeking; a PDF opens in a new tab). Only files in the home folder or on a mounted drive (`PHOSPHOR_PHONE_ROOTS` changes that), never secret files (`.env`, keys, logins, browser profiles) or the app's own data, and only after login
- Undo from any of your messages (puts back the files the agent changed after it)
- Projects: a lead chat splits big work into thread chats (one per job), starts and steers them, and gets their reports; they sit together in the tab bar and in THREADS, and share one memory file. + CHAT adds your own chat to a project; PROJECTS lists every project, open or closed, and opens one with its chats. Each project has a PANEL: rename it, see its chats and how each is doing, open its lead, and edit its INSTRUCTIONS (your own rules, like a CLAUDE.md, which every chat in it follows), its MEMORY (the shared memory file; it warns when a chat changed it while you edit) and its FILES (notes, PDFs, pictures, code every chat in the project can read), and set the model, THINK level and mode new chats in it start with
- Dictation: talk instead of type; the speech engine runs on your PC. CLEAN UP turns messy speech or typing into a clear request (fillers and restarts out, spoken corrections applied; the local model or Haiku does it), with UNDO
- MY WORDS (SETTINGS > VOICE): names the speech engine should get right, and what it hears instead ("Claude: clawed"). SPOKEN LISTS: "number one ... number two" or "one thing is ... another thing is" becomes a real list; only the layout changes, never the words.

**Around the chat**
- DOCS: a document editor over plain Markdown files
- PROMPTER: a punch list for recording videos; points tick off as you talk (the PC's speech engine and a decision model), on a second monitor or the phone, plus an AFTER check of what a recording covered and missed
- TODAY: today's events (read-only Google Calendar link) and your Omarchy reminders, with a month view
- Nine looks in SETTINGS > THEME, each with its own type, start screen and sounds: AMBER, GREEN, LCARS, CYBER (neon city, smoked glass), 16-BIT (a role-playing game's blue windows and pixel type), PARCHMENT (an old printed book with vine borders, light), DUNGEON (a black fantasy rule book: iron, bronze and gothic titles), NAUTILUS (a brass submarine in the deep sea, with jellyfish and an octopus) and MODERN (quiet, with one ring of light that shows what the AI does; fifteen colors: white, sand, sage, mist, blush, lilac, clay, tide, dusk, black, night, red, slate, pine, plum)
- A quiet first start: a new browser or a new install of the app opens in MODERN with both side panels hidden. MENU > VIEW (LEFT, FOCUS, RIGHT) turns them on, SETTINGS > THEME changes the look. The Omarchy desktop starts in amber
- A small pixel-art crew acts out the work, with its own cast in almost every look: a wizard and his party, a netrunner, an owl and the animals of the wood, a diver and the animals of the sea
- Real art in every theme: a picture by a real artist behind the windows, a new one every 5 minutes, and in DUNGEON a framed one too (Waterhouse, Dürer, Rackham and more), in NAUTILUS a porthole with the first drawings of Verne's book. A very small line names the artist and links to the source. Pick one, turn it off, or add your own ([docs/ART.md](docs/ART.md))
- Local models (optional, bring your own): Qwen and Gemma through llama.cpp, from the same model picker
- Router (with a local model): Claude hands big reads and routine jobs to the local model, which reads the files so Claude does not, and a project lead can run threads on it or on a cheaper Claude; the ROUTER card shows the tokens kept off Claude
- Gemini chat (optional, Google AI Pro or Ultra): pick a Gemini model in a new chat and talk to Gemini in that chat's folder
- GPT chat (optional, a ChatGPT plan): pick GPT-6.3 Astra in a new chat and talk to GPT through OpenAI's Codex CLI
- Phone access over Tailscale, private to your own devices

**The Omarchy add-on pack** (`os/`, the desktop flavor only)
- Amber theme (also green and LCARS) with the VT323 font
- Taskbar at the bottom of the bar, one button per window
- Launcher on the Super key
- Notifications that wait in a bar counter until you dismiss them
- Clock popup with a calendar and your events, and night light with warmth and a schedule
- The app's screensaver (flight over a grid, sleeping crew, big clock) as the whole computer's screensaver
- Dictate anywhere: `Ctrl + Space` puts your words into any app (see below)

**Just ask Claude to change anything.** The agent runs on your PC and can edit this desktop. The rule: every OS
change goes into the pack, so it can be undone (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Requirements

| You want | You need |
|---|---|
| The desktop | [Omarchy](https://omarchy.org) 4 on Arch (x86-64). Tested on 4.0.4 |
| The app | Node 24. Linux: x86-64 (`setup-linux.sh --app-only`; tested on Omarchy only). Windows 10 or 11 with PowerShell. Mac: Apple Silicon and Homebrew (untested) |
| Claude | Your own Claude account. Claude Code comes with the app and does the login itself, on Anthropic's page. An API key may work through `ANTHROPIC_API_KEY` in `.env` (untested) |
| GPT, Gemini (optional) | Your own ChatGPT or Google account, and OpenAI's or Google's free command line tool. Pick one of their models: the app shows what to do |
| The phone | [Tailscale](https://tailscale.com) on the PC and the phone, same account |

The model picker shows the models of all three. One marked "(log in)" is not connected yet: pick it, and a window starts the
maker's own login in your browser. Phosphor-OS never sees or keeps a password, code or token.

## Install the desktop (Omarchy)

1. Log in to Claude Code once: open a terminal and run `claude`, log in, quit it. (Or skip this: the app asks on its
   first start.)
2. Get the code into a normal local folder (not a folder a sync client such as Nextcloud or Dropbox syncs to
   another PC; setup fills it with Linux files):

   ```
   git clone https://github.com/CreativLLC/phosphor-os.git ~/phosphor-os
   ```

3. See every step first, nothing is changed:

   ```
   bash ~/phosphor-os/scripts/setup-linux.sh --dry-run
   ```

4. Run it. It asks for the folder Claude works in (for example `~/workspace`), and asks before anything that needs
   sudo. It can be run again safely.

   ```
   bash ~/phosphor-os/scripts/setup-linux.sh
   ```

   It installs Node 24 (with mise), the packages, the page, the dictation engine (about 0.7 GB), Electron (about
   300 MB), the server as a user service, Tailscale serve if Tailscale is logged in, desktop mode and the look.
   Another look: add `--theme lcars` or `--theme retro-green`.

5. Log out and in (or reboot). Phosphor-OS starts maximized on workspace 1, under the bar.
6. Log in with the password. The server made one on its first start and saved it as `PHOSPHOR_PASSWORD` in
   `~/phosphor-os/.env`. Change it later in SETTINGS > SECURITY.

Only want the look, without the app setup? Run `bash ~/phosphor-os/os/omarchy/desktop.sh` (flags: `--theme NAME`,
`--dry-run`, `--undo`). Setup already runs it in its last step. Every change it makes is listed in
[docs/OMARCHY.md](docs/OMARCHY.md). Note: the pack turns off the idle lock (the password is asked only at boot; the screen
still turns off after 30 minutes idle); undo puts the old value back.

Full walk-through with keys: [docs/LINUX.md](docs/LINUX.md).

## Install the app on Linux

The same setup as the desktop, without the desktop part: it changes nothing of the OS but an app menu entry. Steps 1
to 3 of the desktop install, then:

```
bash ~/phosphor-os/scripts/setup-linux.sh --app-only
```

Later runs remember the choice. `--full` turns it into the desktop flavor on Omarchy. Start it from the app menu
(Phosphor-OS), or open http://localhost:7337 in a browser.

## Install the app on Mac

Apple Silicon only, and untested on a real Mac so far: [docs/MAC.md](docs/MAC.md). In short:

```
git clone https://github.com/CreativLLC/phosphor-os.git ~/phosphor-os
bash ~/phosphor-os/scripts/setup-mac.sh
```

## Install the app on Windows

```
git clone https://github.com/CreativLLC/phosphor-os.git
cd phosphor-os
npm ci
npm start
powershell -ExecutionPolicy Bypass -File scripts\setup-shell.ps1
```

`npm start` builds the page and serves http://localhost:7337. The last line adds the desktop app and its shortcut.
Dictation on Windows: `scripts\setup-voice.ps1`. The second brain there, and what needs Linux: [docs/WINDOWS.md](docs/WINDOWS.md).

## First run

- Open the app (the desktop: it starts by itself at login; the app: the "Phosphor-OS" menu entry, shortcut or
  Spotlight; any OS: http://localhost:7337 in a browser) and log in.
- Open a chat tab and say what you want done. The HUD fills as the agent works.
- The desktop: `Super + Space` opens Omarchy's menu; type "doc" for DOCS. `Super + Alt + T` opens a plain terminal that works even
  when Phosphor-OS does not. All keys: [docs/LINUX.md](docs/LINUX.md).

## Phone

1. Install Tailscale on the PC (on Omarchy: `Super + Space` > Install > Service > Tailscale) and on the phone. Log in
   to the same account on both.
2. In the Tailscale admin console, DNS page: turn on MagicDNS and HTTPS Certificates.
3. On the PC: `tailscale serve --bg 7337` (setup does this for you when Tailscale is logged in).
4. On the phone, open `https://<pc>.<tailnet>.ts.net` (`tailscale serve status` shows the exact address) and log in.
5. Browser menu > Add to Home Screen.

**Android app:** run `phone/build.sh` on the PC, then open `/phone.html` on the phone. The same page as an app, with a sound of its own for each kind of alert and ALLOW / DENY buttons on them: [docs/PHONE-APP.md](docs/PHONE-APP.md).

**Phone keyboard:** a phone keyboard that takes a custom OpenAI-style server (Dictate Keyboard on Android) can use the
PC's speech engine: SETTINGS > VOICE > PHONE KEYBOARD has the address, the key and the steps. Free, no word limit.

**Never use `tailscale funnel`.** Funnel puts the app on the public internet, and this app can run commands on your
PC. The server listens on `127.0.0.1` only; `tailscale serve` is the only way in, and it reaches only devices on your
own tailnet. More: [SECURITY.md](SECURITY.md).

## Dictate anywhere

Talk into any app on the PC, free and with no word limit: the speech engine runs on your PC (the same one as the app's DICTATE).

- **`Ctrl + Space`** in any app (desktop flavor): press, talk, press again. The words go in where the cursor is, in the window that has the keyboard when you stop (with Omarchy's focus-follows-mouse, the window the pointer last passed over). If the keyboard moves to another window before they are ready, they stay on the clipboard and a notification says so. In Phosphor-OS itself the key is the app's own DICTATE. The key is taken from other apps, so an editor's code completion on `Ctrl + Space` does not get it.
- A box above the bar shows what you said while the take runs.
- A list you count off ("number one ... number two", "first, ... second, ...", "bullet point ...") goes in as a list; "new line" and "new paragraph", said on their own, break the line.
- **CLEAN UP** (SETTINGS > VOICE > CLEAN UP IN ANY APP, off by default) tidies the words first (filler words, false starts); without it, or if it fails, they go in as said.
- The words are pasted (terminals get `Ctrl + Shift + V`, on one line) and your clipboard comes back afterwards. Needs wl-clipboard (`setup-linux.sh` offers it).

## Optional extras

- Calendar in TODAY and the clock popup: [docs/CALENDAR.md](docs/CALENDAR.md)
- Your Unraid server's health (array, disks, temperatures, parity, Docker, VMs, alerts) and a 24-hour uptime strip per
  service on the STATION screen, read-only: [docs/STATION.md](docs/STATION.md)
- Local models on your own GPU (AMD, about 27 GB of disk): [docs/LOCAL-MODEL.md](docs/LOCAL-MODEL.md). The easy way:
  Phosphor-OS is made for Claude Code, so let your agent do it. In a chat, ask: "Set up a local model for
  Phosphor-OS. Follow docs/LOCAL-MODEL.md." It checks your GPU, runs the setup with you and asks before anything
  that needs sudo. Then the local models show up in the model picker next to Claude.
- Local image generator on your own GPU (AMD, about 19 GB of disk): [docs/IMAGE-MODEL.md](docs/IMAGE-MODEL.md)
- Local video generator (short clips from words, a photo, or a clip to change; needs the image generator): [docs/VIDEO-MODEL.md](docs/VIDEO-MODEL.md)
- Gemini pictures with a Google AI Pro or Ultra account (no API key, no GPU): [docs/IMAGE-MODEL.md](docs/IMAGE-MODEL.md#gemini-pictures-cloud-optional)
- New chats ask before they run commands or change files. SETTINGS > NEW CHATS START IN picks another mode for all of them, such as BYPASS (does not ask, except for a delete with an open target; your command hooks still run).
- Gemini chat with the same account: pick a Gemini model and follow the window (it shows Google's install line and starts `agy login`). Gemini cannot stop to ask, so the mode picker decides what it may do: ASK FIRST reads and answers, PLAN ONLY writes a plan, AUTO-EDIT may change files in the chat's folder, AUTO also runs commands in agy's sandbox, BYPASS runs anything. AUTO and BYPASS run commands only after `node scripts/agy-guards.mjs install`, which makes agy run your Claude Code PreToolUse hooks (such as a block on production writes) on every Gemini step: [docs/GEMINI-GUARDS.md](docs/GEMINI-GUARDS.md). Type `/quota` in a Gemini chat to see your Gemini limits. Details: PLAN.md, "Gemini chat".
- GPT chat with a ChatGPT plan: pick a GPT model and follow the window (it installs nothing by itself; it shows OpenAI's install line and starts `codex login`). The picker follows OpenAI's list, the newest model of each kind (`PHOSPHOR_GPT_MODELS` fixes it to your own). GPT asks in the chat before commands and file changes, like Claude; your Claude Code PreToolUse hooks guard every GPT step, and BYPASS is offered only when there are such hooks. Details: PLAN.md, "GPT chat".
- Hermes Agent chat on your local models (browser, commands, files, under Claude Code's hooks): [docs/HERMES.md](docs/HERMES.md)
- Settings (`PHOSPHOR_*`) are listed in `.env.example`

## Update

```
git -C ~/phosphor-os pull
bash ~/phosphor-os/scripts/setup-linux.sh
```

Setup rebuilds the page and changes only what differs. New server code loads at the next server restart:
`systemctl --user restart phosphor-os-server`. Do that when no chat is working: it cuts off a reply in progress.
After an update of the bar parts, `omarchy restart shell`. Windows: `git pull`, `npm ci`, run `npm start` again.
Mac: see [docs/MAC.md](docs/MAC.md#update).

## Uninstall

- Linux: `bash ~/phosphor-os/scripts/setup-linux.sh --undo`, then log out and in. It puts back the look, removes the
  Hyprland line it added, and asks before removing the service, Tailscale serve, Electron and the dictation engine.
  Only the look: `bash ~/phosphor-os/os/omarchy/desktop.sh --undo`.
- Windows: delete the "Phosphor-OS" desktop shortcut and `%LOCALAPPDATA%\PhosphorOS`.
- Mac: `bash ~/phosphor-os/scripts/setup-mac.sh --undo`.
- Add `--dry-run` to see first what would be undone.

## Troubleshooting

1. **Chat says you are not logged in.** Reload the page and pick a Claude model marked "(log in)", or run `claude` in a terminal and log in. Setup warns when it finds no login.
2. **The screen is stuck or Phosphor-OS does not open.** `Super + Alt + T` gives a terminal. If the whole screen
   hangs, `Ctrl + Alt + F2` is a text login; run `bash ~/phosphor-os/scripts/setup-linux.sh --undo` there.
3. **`tailscale serve` is refused, or the phone cannot connect.** Run `sudo tailscale set --operator=$USER` once, turn
   on HTTPS Certificates (Phone, step 2), and use the address from `tailscale serve status`. Fingerprint login is per
   address: add it again if the PC's tailnet name changes.
4. **Setup or a restart killed a running chat.** The server is the parent of the agent processes, so restarting it
   stops them. Restart only when idle. Heavy work (installs, builds) can also run the PC out of memory and take the
   whole service down; wrap it in `systemd-run --user --scope -p MemoryMax=6G -- <command>`.
5. **Bar changes do not show.** Bar modules and shell plugins do not reload by themselves: `omarchy restart shell`.
   Also: do not keep the project inside a sync folder, and do not edit files under `/usr/share/omarchy/`.

## Contributing and security

[CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md). Build record: [PLAN.md](PLAN.md).

## License

MIT, see [LICENSE](LICENSE).

## Credits

- [Omarchy](https://omarchy.org): the Arch and Hyprland desktop this is built on
- [Claude Code](https://code.claude.com) and the Claude Agent SDK, by Anthropic: the agent
- The pictures in the themes: pixel art by CraftPix.net (OGA-BY 3.0), Luis Zuno (ansimuz; CC0, one CC-BY 3.0) and FabinhoSC (CC0) from [OpenGameArt](https://opengameart.org); paintings, prints and maps in the public domain from [Wikimedia Commons](https://commons.wikimedia.org), with NASA's space paintings by Rick Guidice and Don Davis. Each one with its artist, year and page: [docs/ART.md](docs/ART.md)
- PARCHMENT and DUNGEON are built from old prints, all in the public domain: Walter Crane's pictures for Spenser's Faerie Queene (1894), William Morris's borders for the Kelmscott Chaucer (1896), the metalwork in Franz Sales Meyer's Handbook of Ornament (1892), maps by Abraham Ortelius (1590) and Olaus Magnus (1539), Gustave Doré's engravings and John Martin's paintings; page scans by the Internet Archive ([docs/ART.md](docs/ART.md))
- NAUTILUS shows plates from Ernst Haeckel's Kunstformen der Natur (1904), the drawings by Alphonse de Neuville and Édouard Riou for Twenty Thousand Leagues Under the Sea (1871), and paintings by Ivan Aivazovsky (1850) and Walter Crane (1892), all in the public domain ([docs/ART.md](docs/ART.md))
- ChiKareGo 2 by Giles Booth (CC BY), Pixel Operator by Jayvee Enaguas (CC0), Chakra Petch, Share Tech Mono, DotGothic16, IM Fell English SC, Alegreya, Pirata One, Vollkorn, Amarante, Alegreya Sans, Courier Prime, Geist and Geist Mono (SIL Open Font License)
- VT323 and Antonio (SIL Open Font License), Electron, Tailscale, llama.cpp, sherpa-onnx and the NVIDIA Parakeet model
  (dictation)
