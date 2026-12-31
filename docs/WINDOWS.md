# Windows

Install: README, "Install the app on Windows". This page: what differs there, and how to use the same second brain as on Linux.

## What works, what does not

| | Windows |
| --- | --- |
| Chats, DOCS, TODAY, IDEAS, the desktop app, dictation | yes |
| Second brain: hints, `search_notes`, `read_note` | yes (needs Python 3) |
| PRIVATE chats, JOBS, LAB, the home server tools | no: they need Linux (bubblewrap, systemd) |
| The note saver and its health check, RULES TO CHECK | no: run them on Linux |

## Second brain

In `.env`:

```
PHOSPHOR_BRAIN=C:\path\to\notes
PHOSPHOR_PRIVATE_NOTES=C:\path\to\private-notes
PHOSPHOR_PYTHON=C:\Users\me\AppData\Local\Programs\Python\Python312\python.exe
```

`PHOSPHOR_PYTHON` is the full path of a real Python: `python3` in Windows is often a link to the Microsoft Store. Without it the app calls `python`.

## Private notes

On Linux every chat runs under a cover where the private folder is empty (docs/PRIVATE-NOTES.md). Windows has no such cover, so a hook is the only lock: `scripts/private-notes-hook-win.mjs`. It is stricter than the Linux one and knows the ways to write a path in Windows (`C:\x`, `/c/x`, `%USERPROFILE%`, short names, links). In `~/.claude/settings.json`:

```json
{
  "matcher": "Bash|PowerShell|Monitor|Read|Write|Edit|MultiEdit|NotebookEdit|Grep|Glob|apply_patch|mcp__.*",
  "hooks": [{ "type": "command", "command": "node \"C:/path/to/phosphor-os/scripts/private-notes-hook-win.mjs\" \"C:/path/to/private-notes\"" }]
}
```

- It looks at paths and words. A script file that opens the folder is not seen: this guards against accidents, not against a program that wants in.
- It works for Claude. GPT and Gemini chats have no guard for private notes in Windows: with private notes on the PC, leave them off (`PHOSPHOR_GPT_MODELS=off`, `PHOSPHOR_GEMINI_IMAGE=off`, `PHOSPHOR_AGY=C:\none`).
- Test, on any system: `npx tsx tests/private-notes-hook-win.ts`.

## One PC, two systems

Keep the notes on the Windows drive: both systems can read it. Claude Code's memory folder (`~/.claude/projects/<folder>/memory`), its `CLAUDE.md` and your skills can live there once too: a link on Linux (`ln -s`), a junction in Windows (`New-Item -ItemType Junction`), and in Windows a `CLAUDE.md` with one line, `@~/.claude/shared/rules.md`. Paths in the notes stay as Linux writes them (`/mnt/c/x`); say in that `CLAUDE.md` that it means `C:\x`.

Tested 2026-12-31 with Windows' own Node and Python under Wine on Linux: build, server, login, the notes tool, the hook. Not yet on a real Windows with this version: the desktop app, sign-in, chats.
