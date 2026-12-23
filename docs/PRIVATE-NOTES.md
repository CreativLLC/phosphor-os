# Second brain and private notes

Your own notes, for every model in the app: Claude, GPT, Gemini and local models. And one folder that only local models may read.

## What you need

A folder of markdown notes with the search tool `tools/search/brain.py` in it (plain Python, no packages, no GPU). The app calls it like this:

| Call | Gives |
| --- | --- |
| `brain.py hint --json --skip <paths>` (message on stdin) | the pages that clearly fit a message, or nothing |
| `brain.py search -n 8 -- <words>` | the best pages, with paths |
| `brain.py read --from N -- <page>` | one page |

In `.env` (both optional; without them these parts are off):

```
PHOSPHOR_BRAIN=/path/to/notes
PHOSPHOR_PRIVATE_NOTES=/path/to/private-notes
```

## How it works

- **Hints.** When you send a message, the app looks for pages that clearly fit it (about 0.05 s) and sends up to three names, one-line summaries and paths along. You see them as `NOTES → ...` under your message. No good match: nothing is added. Each page goes along once per chat. SETTINGS > NOTE HINTS turns it off for one device.
- **Tools.** Claude and local chats have `search_notes` and `read_note`. GPT and Gemini run a `brain` command (a two-line script on your PATH that starts `brain.py`).
- A hint is an extra: if the tool fails, the message goes out without it.

## Private notes

A chat on a local model (`PHOSPHOR_LOCAL_MODELS`) may read the private folder. No other chat may.

1. The app starts local chats with `PHOSPHOR_LOCAL_CHAT=1` and the model's address on this PC. Nothing else gets that mark.
2. A PreToolUse hook keeps all others out: `scripts/private-notes-hook.mjs`. Claude Code runs it in every chat and terminal session. GPT and Gemini chats run the same hook (docs/GEMINI-GUARDS.md). It blocks reading, writing and searching the folder, searches of the folders above it, and the saved text of private chats.
3. When a local chat opens a private note, the chat becomes PRIVATE: it stays on local models (the picker shows only those), web and outside tools and network commands are off in it, and it may not write to the shared notes or to memory. HISTORY opens it on the local model again.

Put the hook in `~/.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell|Read|Write|Edit|MultiEdit|NotebookEdit|Grep|Glob|apply_patch|mcp__.*",
        "hooks": [{ "type": "command", "command": "node \"/path/to/phosphor-os/scripts/private-notes-hook.mjs\" \"/path/to/private-notes\"" }]
      }
    ]
  }
}
```

## Limits

- A seat belt, not a wall. All programs run as the same user, so a script file that opens the folder is not seen by the hook.
- What you type in a Claude, GPT or Gemini chat goes to that company, also when it is about a private matter. Use a local chat for those.
- Text that was in shared notes before you moved it can still be in backups, in git history and in old chats.

## Check it

- Ask a Claude chat to read a file in the folder: the step fails with BLOCKED.
- Tests: `npx tsx tests/private-notes-hook.ts` and `npx tsx tests/brain.ts`.

## Undo

Take the hook entry out of `~/.claude/settings.json`, take the two lines out of `.env`, and restart the server.
