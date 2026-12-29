# Second brain, private notes and PRIVATE chats

Your own notes, for every model in the app: Claude, GPT, Gemini and local models. One folder more, for private things, that only PRIVATE chats can open. And no chat reads another chat.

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

PRIVATE chats need a local model (`PHOSPHOR_LOCAL_MODELS`) and bubblewrap (`bwrap`, in every distribution).

## The shared notes

- **Hints.** When you send a message, the app looks for pages that clearly fit it (about 0.05 s) and sends up to three names, one-line summaries and paths along. You see them as `NOTES → ...` under your message. No good match: nothing is added. Each page goes along once per chat. SETTINGS > NOTE HINTS turns it off for one device.
- **Tools.** Claude and local chats have `search_notes` and `read_note`. GPT and Gemini run a `brain` command (a two-line script on your PATH that starts `brain.py`).
- A hint is an extra: if the tool fails, the message goes out without it. Hints never name private pages.

## PRIVATE chats

**+ > PRIVATE CHAT**, or **Make private…** at the end of the model list (also in the tab's menu). The chat has a lock in the tab bar and is called "PRIVATE" plus date and time until you rename it.

- It runs on a model on this PC, and only there. No AUTO, no Claude, GPT or Gemini, no picture models. When its model is gone, it goes to another local model. No local model: it does not send.
- It can read and change the private notes. It can read the shared notes and the files you attach.
- It sees nothing else: no internet, no home folder, no projects, no other chats, no connectors, no canvas. Its files are in a folder of its own.
- It stays PRIVATE for good.
- A chat can become PRIVATE while no cloud model has read it: a new one, or one that only ran on a local model. A chat in a project cannot.
- Alerts say "PRIVATE chat" and never its name.

A normal chat on a local model cannot open the private notes. It asks before it goes to a cloud model: that model would read all of it, so you pick it twice. (A Gemini picture model does not ask: it gets your picture text and the chat's last picture, not the chat.)

## How the lock works

1. **PRIVATE chats: a closed box** (`server/privatechat.ts`, the box of the scheduled jobs in `server/jobbox.ts`). Bubblewrap shows the program only what the list above names. The box has no network; its one door goes to the local model.
2. **All other chats: the cover** (`server/cover.ts`). Claude, GPT, Gemini, Hermes and normal local chats run under bubblewrap too. They see this PC as it is, but the private notes, the PRIVATE chats, the packed old chats and the chats of the other makers are empty folders. So a script finds nothing there either.
3. **The hook** (`scripts/private-notes-hook.mjs`), the second layer. It looks at each tool call and says why something is closed. It also keeps a chat away from the saved text of other chats: a chat opens only its own. Claude Code runs it in every chat and terminal session. GPT and Gemini chats run the same hook (docs/GEMINI-GUARDS.md).

Put the hook in `~/.claude/settings.json` (leave the folder out when you have no private notes; the rule about other chats works alone):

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

## Where a PRIVATE chat is kept

`data/private/chats/<key>/`: `desk/` (its working folder), `claude/` (its text), `uploads/`, `history/` (file copies for UNDO) and `tab.json` (name and settings). `data/tabs.json` has only the key. In `~/.claude/projects` there are links to the text, so HISTORY and FORK work; for other chats these links lead nowhere.

`data/local-chats.json` lists the chats that ran on a local model ('local') and the PRIVATE ones ('private'); a copy lies beside it. A chat marked 'private' whose text is still in the old place moves at the next start.

## Limits

- It guards against accidents and against normal scripts, not against a program that wants out: `systemd-run --user` and `docker run -v` start things outside the cover. Closing them would break docker and sign-ins.
- Claude Code in a terminal, outside the app, has the hook only.
- Without bubblewrap there are no PRIVATE chats, and other chats have the hook only. The app says so once.
- The databases that Codex, agy and Hermes keep of their chats have the hook only: with an empty one, `codex exec` or `agy` in a chat would break.
- Files you attach in normal chats are in one folder, `data/uploads`, that every normal chat may read. Those of a PRIVATE chat are in its own.
- What you type in a Claude, GPT or Gemini chat goes to that company, also when it is about a private matter. Use a PRIVATE chat for those.
- Text that was in shared notes before you moved it can still be in backups and in git history.

## Check it

- Ask a Claude chat to read a file in the folder: the step fails with BLOCKED. Let it write a script that lists the folder: the list is empty.
- Tests: `npx tsx tests/privatechat.ts` (a whole copy of the app with a made-up model and made-up notes), `tests/cover.ts`, `tests/private-notes-hook.ts`, `tests/brain.ts`.

## Undo

Take the hook entry out of `~/.claude/settings.json`, take the two lines out of `.env`, and restart the server.
