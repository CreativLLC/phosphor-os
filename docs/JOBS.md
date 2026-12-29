# JOBS

Work a model does later, or again and again, with nobody watching.

## Use

- Tell a chat: "every Monday at 8, check X". It plans the job with its `jobs` tool. In ASK FIRST mode you see the whole plan and say OK. Every new job, and every change of its prompt, schedule, folders or model, also sends an alert.
- MENU > WORK > JOBS shows each job: schedule, next run, state, model, cost, last result. Buttons: RUN NOW / STOP, PAUSE / RESUME, DELETE (tap twice). Open a card for the prompt, limits, past runs and OPEN CHAT.
- A PRIVATE chat cannot use the tool. Helpers (subagents) cannot either.

## What a run can do

A run is in a box made by the kernel (bubblewrap, `server/jobbox.ts`):

- It sees its own folder, the folders named for it (read, or change), the system's programs and the public web (ports 80 and 443). Nothing else of yours.
- It cannot reach this PC's own services, the router or the home network (`server/jobnet.ts`).
- It cannot send mail, push or publish: it has no login for that. No sudo, no Docker, no other processes.
- Tools: Bash, files, web (on a local model `web_search` and `open_page` of this app, docs/LOCAL-MODEL.md). No connectors, no project tools, no private notes.
- It holds the short-lived Claude sign-in of its own run (never the refresh token). With `ANTHROPIC_API_KEY` set, it holds that key instead. A run on the local model holds none.

Still possible, so plan with it in mind:

- A web page can try to steer a run, and a run can send what it reads to the web. Name only folders it needs.
- A run that may change a folder can leave files there that you or a later chat run or obey.

Never allowed as a folder: the private notes, this app's `data/`, hidden settings folders, and any folder that contains one of them. `.env` files in a named folder (up to three levels down) are blank in the box.

## Schedule and limits

| What | Value |
|---|---|
| Schedules | every N minutes (15 or more); at HH:MM daily or on weekdays; a day of the month (the last day in shorter months); once |
| Time zone | the PC's local time |
| Models | haiku, sonnet (default), opus, or a local model (free; chat-only ones are refused) |
| Per run | 20 min and $1 (1 to 120 min, $0.05 to $10) |
| Per day, all jobs | $5, `PHOSPHOR_JOBS_DAY_USD`. A run gets at most what is left of it; with less than $0.05 left, runs on Claude are skipped |
| Jobs | at most 30, one runs at a time |
| Missed runs | run once if less than 12 h late, else marked SKIPPED |
| Failures | 3 in a row pause the job |
| Kept | the last 30 runs of each job |

- A run stopped or cut off before it told its cost counts as its whole money limit for the day.
- When the job list cannot be saved (disk full), no job runs until it can.
- Alerts follow the job's setting (every run, only news, only problems). Quiet hours hold them back, as for other alerts.
- Jobs run only while the server runs. Nothing is scheduled in the first 2 minutes after it starts.

## Files

- `data/jobs/jobs.json`: the jobs and their runs. A file that cannot be read is kept as `jobs.json.broken-<time>`.
- `data/jobs/<id>/files`: the job's own folder.
- `data/jobs/trash/`: folders of deleted jobs. Nothing empties it.
- Each run is also a saved Claude chat (not listed in HISTORY unless ALL CHATS is on).

## Needs, and turning it off

- Linux with bubblewrap (`/usr/bin/bwrap`). Without it (Mac, Windows) no job runs and chats get no `jobs` tool.
- `PHOSPHOR_JOBS=off` in `.env`, then restart the server: no runs and no tool. The list stays.
