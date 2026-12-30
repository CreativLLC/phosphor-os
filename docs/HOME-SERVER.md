# Your home server and Plex, for PRIVATE chats

A PRIVATE chat (docs/PRIVATE-NOTES.md) runs on a model on this PC. It can also work on your home server and in Plex, and no cloud model can. Made for Unraid; any Linux server with SSH and Docker works, when the folders you change are under `/mnt`.

## What you see

Press **+**, then **PRIVATE CHAT**, and keep "Its own private folder". Then ask: "Why does Sonarr not start?" or "Give this film the right poster".

| Tool | What it does | Card |
| --- | --- | --- |
| `server_look` | commands that only look (`docker ps`, `docker logs`, `ls`, `cat`, `grep`, `df`, ...), and `docker start`, `stop`, `restart` | no |
| `server_change` | any other command: backup first, then the command | for critical things, also in BYPASS |
| `server_log` | the last changes | no |
| `plex` | Plex's API. GET looks | for each change, but not for one film's title, text, tags or picture |

The card shows the whole command, what is backed up, and in the model's words what changes. A command with a delete in it says DELETES, and one that has nothing to back up says WITHOUT A BACKUP. PLAN ONLY changes nothing.

## When it asks

The idea: when the backup can undo it, there is no card.

| No card | A card |
| --- | --- |
| In the folder of an app (`/mnt/user/appdata/<app>/...`): a new folder, copy, move, change a line (`sed -i`), write a text file, `chmod`, `chown`, `touch` | Deleting anything |
| `docker start`, `stop`, `restart` | Adding, removing or updating an app, and a change inside an app (`docker exec`) |
| One film in Plex: title, text, tags, picture. The old values are saved | Plex settings, libraries, many films at once |
| | Films, photos, documents: all files outside `appdata`, also when a link leads there |
| | Scripts and programs, a backup of more than 10 GB, and each command the app does not fully understand |

- After 15 changes without a card, a card asks whether to go on. Your next message or your yes starts the count again.
- **ASK FIRST** in the chat brings back a card for every change (`docker start`, `stop` and `restart` never need one). So does INTERNET: a chat that has used the web asks for every change from then on, because a page could try to steer the model.
- Each change is a line in the chat. Those on the server are also in `server_log`, with their backups; the old values from Plex are in `plex-before` in the chat's folder.

## Backups

Before a change, every `/mnt/...` path in the command, and the ones the model adds, are copied to `/mnt/user/Backups/local-models/<time>/` on the server. For a plain `mv` or `cp`, only the file that would be written over is copied: what is moved can be moved back. Films that an app only gets to see (`docker run -v`) are not copied. Of a link, the file it leads to is copied too. Nothing runs when the copy fails, is not the same as the original, is bigger than 50 GB or leaves less than 50 GB free, when a path that the model named is not there, or when another change still runs. Sockets and pipes of an app that runs are left out: they hold no data. In Plex, the old values are kept first, in `plex-before` in the chat's own folder; when they cannot be read, nothing is changed. Old copies stay until you delete them. They are on the same server: they help against a wrong change, not against a dead server.

## Never from here

Disks and pools, the USB stick (`/boot`), the firewall, users and logins, whole shares, the backups (only copying from there), turning the server off, apps with full control of the server (`--privileged`, the Docker socket, a whole system folder). In Plex: deleting, emptying the trash, and the setting that lets Plex delete files.

## Set up

1. In `.env`:

   ```
   PHOSPHOR_HOME_SERVER=root@192.168.1.10
   PHOSPHOR_PLEX_URL=http://192.168.1.10:32400
   ```

   Optional: a port (`root@192.168.1.10:2200`), and `PHOSPHOR_HOME_BACKUPS=/mnt/...` for another backup folder. Without the Plex line there is no `plex` tool.
2. In a terminal of your own: `node scripts/home-server-setup.mjs`. It makes a login key, puts it on the server (you type the server's password once) and signs in to Plex with a code. A Plex key you have already: `--plex-key <file>`.
3. Restart the app's server.

## How cloud models are kept out

- The tools exist only in a PRIVATE chat in its own folder, and the app checks that again at each call. Such a chat runs only on a local model and cannot switch, cannot be part of a project, and its text and notes are closed to all other chats.
- Not in a PRIVATE chat with a work folder: other chats can read what it writes there.
- The tools run in the app, outside the chat's box. No model sees a key. The keys are in `data/private/home-server/`, which is an empty folder in every other chat, also for scripts.
- The login key works only from your home network and opens no tunnels.

## Limits

- The login is what you set in `.env`, for Unraid root. The rules above are in the app, not on the server: a seat belt, not a wall. Read the card.
- The list of commands that only look is about accidents. Plex's key and login keys are taken out of the answers, but the settings of other apps can hold passwords: the model on this PC sees them, and they stand in the text of the PRIVATE chat.
- A link inside a folder that leads to another folder: that other folder is not in the backup. The answer says so. Of links to files, the first 500 in a folder are followed.
- A new app may get the folder of all shares (`-v /mnt/user:/x`), after a card. Say no when it does not need that.
- In a look, `~` and `|&` do not work: write full paths and `2>&1 |`.
- Programs that run as you outside the app can read the key files, as with any SSH key.
- INTERNET on in the same chat: a web page could try to steer the model. Changes still show a card. Leave INTERNET off when you do not need it.
- A change that has begun goes on to its end, also when you press STOP or restart the app. `server_log` tells how it ended.

## Check it, undo it

- `npx tsx tests/homeserver.ts`: a made-up server, a made-up Plex and a copy of the app.
- Undo: take the lines out of `.env`, restart, and delete the line that ends in `phosphor-private-chats` from `/root/.ssh/authorized_keys` on the server. For Plex: Settings > Authorized Devices > Phosphor-OS.
