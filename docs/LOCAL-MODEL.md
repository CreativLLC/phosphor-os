# Local models (Qwen on your own GPU)

**Optional. Skip this file unless you want models on your own machine.** Phosphor-OS works without it, with Claude only.
What it takes: Arch or Omarchy, an AMD GPU with about 18 GB of free VRAM (ROCm; another GPU needs a different
`device` in the preset), and about 31 GB of disk for the model files (downloaded to `~/models`, or the folder in
`PHOSPHOR_MODELS_DIR`). The sizes and speeds below were measured on one 20 GB AMD card; yours will differ.

Four entries in the model picker: "Qwen3.8 27B (local)", "Qwen3.6 35B MoE (local)", "Gemma 4 26B MoE (local)" and "Gemma 4 E4B (local)". They run on your PC: no plan
limits, no network. Claude Code (the Agent SDK) talks to a llama.cpp server in Claude's own API format, so tools,
edits and permission cards work. Only one model fits in GPU memory: picking the other one swaps them (the first
message waits about 30 to 50 s, the activity line says "Loading local model").
All four see images (screenshots Claude reads, pictures you attach): each loads its own vision file (`mmproj`,
about 1 GB, on the GPU with the model). Without it a model fails on any image with "image input is not supported".

## Set up

1. `sudo pacman -S llama-cpp ggml-hip` (llama.cpp with the ROCm backend; `llama-server --list-devices` shows `ROCm0`).
2. `bash scripts/setup-local-model.sh` (downloads about 31 GB to `~/models`, installs the service, writes `.env`).
   `--dry-run` prints every step first.
3. `systemctl --user restart phosphor-os-server` (when idle: it stops the running chats).

Undo: `bash scripts/setup-local-model.sh --undo` (model files stay). Re-running the script is safe: it rewrites the
unit, the preset and the `.env` lines (an older single-model install moves to the new layout).

## What it is

| Part | Choice | Why |
|---|---|---|
| Engine | llama.cpp, ROCm backend (Arch `llama-cpp` + `ggml-hip`) | Speaks Claude's API (`/v1/messages`); vLLM did not fit a 20 GB card |
| Models | Unsloth `Qwen3.8-27B-UD-IQ3_S.gguf` (12 GB); `Qwen3.6-35B-A3B-UD-IQ3_S.gguf` (13.7 GB, mixture of experts); `gemma-4-26B-A4B-it-UD-IQ4_XS.gguf` (13.6 GB, mixture of experts, about 16 GB VRAM loaded); `gemma-4-E4B-it-Q4_K_M.gguf` (5 GB, about 5.5 GB VRAM loaded) | Q4 of the 27B (17 GB) leaves too little VRAM for a long chat |
| Speed-up (27B only) | MTP: `mtp-Qwen3.8-27B-Q4_0.gguf` guesses 3 words ahead, the big model checks them | Same answers, faster. Measured 69 tok/s, 89% of guesses kept |
| Context | 98304 tokens, KV cache q8_0 | About 18.8 GB VRAM (27B) or 16.1 GB (35B) in use with the desktop running |
| Chat template | `os/local-model/qwen3.8-chat-template.jinja`, both models | Stock one refuses the mid-chat system notes Claude Code sends (HTTP 500) |
| Service | `phosphor-local-model.service` (user), port 8081, 127.0.0.1, API key | One llama-server in router mode, see below |

## Router mode: how two models share one port

The service runs `llama-server --models-preset ~/.config/phosphor-os/local-models.ini --models-max 1`. The preset file
has a `[*]` section (GPU, context, cache types, template, 15 min idle sleep) and one section per model. The `model` field
of a request (`qwen3.8-27b`, `qwen3.6-35b`, `gemma4-26b`, `gemma4-e4b`) selects the section; llama-server starts a child process for it and stops the
other one first (`--models-max 1`). The settings stay per model: the MTP draft file and `spec-type` are only in the 27B's
section. The 35B's section sets a default thinking level of low for callers that send none (the template's own default
is xhigh); Claude Code through the picker always sends a level. `GET /v1/models` (with the key) lists both with
`status.value` loaded or unloaded. Something else calling the server (Home Assistant, curl) names the model it wants;
`qwen3.8-27b` is the 27B. Add a model: a new section in the preset and a `name=label` in `PHOSPHOR_LOCAL_MODELS`.

## How the picker works

`.env` gets `PHOSPHOR_LOCAL_URL`, `_MODELS`, `_KEY`, `_CONTEXT`. `PHOSPHOR_LOCAL_MODELS` is `name=label,name=label`: the name
is what a request calls the model (a preset section), the label is the picker text. The first entry is the picker value
`local` (so saved tabs keep working), the others are `local:<name>`. An older `.env` with `PHOSPHOR_LOCAL_MODEL` and
`_LABEL` (one model) still works. `server/config.ts` reads them; `server/tabs.ts` adds the entries to `/api/models`;
`server/tab.ts` starts that tab's Claude Code with `ANTHROPIC_BASE_URL` pointing at the local server and the chosen
model name as every Claude model alias. Switching a chat between Claude and a local model, or between the two local
models, restarts its Claude Code process and resumes the same session. AUTO only picks Claude models; choosing a
local model turns AUTO off for that tab.

## Thinking levels

The picker shows THINK: LOW, HIGH, XHIGH for local models (Qwen4's own levels are off, low, high and xhigh; its default is high).
The level goes into the chat template as `reasoning_effort`. Qwen4's template refuses any other value with an error, so `server/localrelay.ts` maps Claude Code's levels: MEDIUM (older saved chats) counts as HIGH, MAX as XHIGH.
Claude Code sends the level on every request (`output_config.effort`). `server/localrelay.ts` (127.0.0.1, server port + 1) turns it into the chat template's `reasoning_effort` and forwards the request. Changing the level needs no restart.

## Qwen4 35B Uncensored on Strata, this PC's default (2026-12-17)

Since 2026-12-17 the default is AtomicChat's [Qwen4-35B-A3B-Uncensored](https://huggingface.co/AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF) `AD-Q4_K_M` (v6 GGUFs, MTP layers inside), installed as a Strata custom build (`strata install --family qwen4-35b-a3b --model UD-Q4_K_XL --gguf-dir ... --gguf-file shard1=/shard2=/mmproj= --custom-label ... --prepared-beside-files`). `.env`: `qwen4-35b-uncensored`, http://127.0.0.1:8086, `phosphor-strata-qwen4-uncensored.service`, 524288. The official build below was removed on 2026-12-18 (its picture file was copied to the new folder first).

- Files: `/mnt/c/strata-q4-data/models/qwen4-atomic-q4km` (24.5 + 14.1 GB, plus the prepared trunk and MTP runtime), pack `/mnt/c/strata-q4-data/packs/qwen4-35b-a3b-custom-...`; settings `~/projects/strata-q4/qwen4-uncensored.json` (Strata's custom file plus the same hand edits as `qwen4-strata.json`); the Unsloth `mmproj-BF16.gguf` for pictures.
- `--vram-reserve-mib 4096`: with 3584 the card fell to 1,175 MiB free (the file is 2.4 GB bigger); 4096 keeps 1.73 GB free, also at a 282K-token prompt.
- Measured: writing 82-112 tokens/s, a 10K prompt read at 2,870 tokens/s, 44K at 3,480, 282K at 3,230 (87 s); RAM 21.5 GB in use plus 15.6 GB file cache. No refusal on a crude-joke test, pictures read in 2.4 s.
- Undo: `.env` from `~/.config/phosphor-os/phosphor-env.bak-20261217-uncensored`.

## Qwen4 35B on Strata, the default from 2026-12-12 to 2026-12-17

Since 2026-12-12 the picker's default local model is Qwen4 35B on [Strata](https://github.com/Niko1221/Strata) 0.2.29, not on the router: `qwen4-35b-strata` in `.env` (`PHOSPHOR_LOCAL_MODELS` first, `_URLS` http://127.0.0.1:8085, `_UNITS` `phosphor-strata-qwen4.service`, `_CONTEXTS` 524288). The router keeps the Gemma models. The section below (llama.cpp) is how it ran before.

- Files: Strata's Terminal in its own folder (`~/projects/strata-q4`, `env.sh` sets its own XDG folders), models in `/mnt/c/strata-q4-data` (NVMe). Model: Unsloth `UD-Q4_K_XL` GGUF (24.7 GB + the 11.5 GB n-gram table), run by Strata's GGUF engine with the MTP draft layer (`mtp-rt`) and the CPU picture reader (`mmproj-BF16`). Start script `run-qwen4-strata.sh`, settings `qwen4-strata.json`.
- Settings by hand in `qwen4-strata.json` (`strata install` writes 256K and a 512 MiB reserve): `--max-context 524288` (the GGUF says 1,048,576; Strata's setup still thinks 262,144 and would add YaRN), `--vram-reserve-mib 3584`, `STRATA_HIPBLASLT_TABLE=on`, `idle_unload_s` 900, `before_load` = `local-model.sh unload --keep` (callers that skip the relay). Older chat memory past 32K lives in RAM (`--kv-resident 32768`), so card memory stays flat as a chat grows.
- Measured (RX 7900 XT 20 GB, i7-12700K, 54 GB RAM; same prompts as llama.cpp): writing 78-118 tokens/s (llama.cpp UD-IQ3_XXS: 58-70), a 10K prompt read at 2,600-3,400 tokens/s (1,752), a repeated prompt reused at once; 1.42 GB card memory free and steady. A 514K-token prompt with 3 hidden codes: read in 204 s, all 3 found. 1M also passed (987K tokens in 522 s) but writes 76-80 tokens/s and leaves about 8 GB of RAM, so 512K.
- Strata's own packs (Compact, Balanced, Ultra) run slower here: on gfx1100 they take another engine path (Balanced 58-62 tokens/s writing, prompts 830-1,600 with `--chunk 1024`). Their chat memory grows on the card down to a fixed 1 GiB free, too little next to the desktop; `--elastic off` (not passed by Strata's server) fixes that.
- Thinking: Strata takes Qwen4's off, low, high, xhigh in `output_config.effort` (medium and max read as high), so `server/localrelay.ts` maps Claude Code's levels like for llama.cpp (`ownLevel`). It ignores `chat_template_kwargs.enable_thinking`; the relay turns that switch into `thinking: {type: "disabled"}` (`ownNoThinking`), and CLEAN UP sends that itself.
- ask_local runs on a Strata model that holds the card, and loads the default when the card is free; CLEAN UP uses it when its `/health` says loaded.
- Undo: `systemctl --user disable --now phosphor-strata-qwen4.service`, restore `.env` from `~/.config/phosphor-os/phosphor-env.bak-20261212-1301-strata-qwen4` and the preset from `local-models.ini.bak-20261212-1301-strata-qwen4` (the old GGUF was deleted: download Unsloth `UD-IQ3_XXS` again).

## Qwen4 35B on this PC (2026-12-04, replaced by Strata on 2026-12-12)

- Qwen4 (`qwen4_moe`) needs llama.cpp b12969 or newer; the Arch package (0.6.0) is older. On this PC llama.cpp is built from source (tag b12992, ROCm, gfx1100) in `/mnt/c/models/qwen4/llama.cpp`, and a systemd drop-in (`~/.config/systemd/user/phosphor-local-model.service.d/qwen4-llama.conf`) points the router at it. Undo: delete the drop-in, `systemctl --user daemon-reload`, restart the unit. Gemma 4 runs on the same build (tested).
- Quant: Unsloth `UD-IQ3_XXS` (17.2 GB of weights + an 11.5 GB "engram" n-gram table). The engram stays in RAM (`override-tensor = per_layer_token_embd=CPU`).
- **The GPU also draws the desktop.** With all weights on a 20 GB card, about 1 GB was left before an answer and Hyprland crashed when the GPU filled during it. GPU use grows with the prompt (attention scratch space), so measure at a full-context prompt. The preset: `ctx-size = 131072` (128K; Gemma keeps 96K), `n-cpu-moe = 7` (7 of 40 layers' experts in RAM), `no-mmproj-offload` (picture reading on the CPU, about 1 s per picture), q8_0 KV cache, one slot. Measured: 1.16 GB free at a 127K-token prompt; about 81 tokens/s on short answers, 51 tokens/s and 1,030 tokens/s prompt reading at 127K. `.env` `PHOSPHOR_LOCAL_CONTEXTS` has `qwen4-35b=131072` (the CTX gauge and auto-compact). Other points tried: 96K with 4 layers in RAM, 89 tokens/s; 128K with 6 layers, only 0.74 GB free at 120K. Test a change on a spare port or with a VRAM watchdog first.
- No default `reasoning_effort` in the Qwen4 preset: ask_local and CLEAN UP send `enable_thinking: false`, and the template raises an error when both are set.
- ToolSearch: Claude Code answers a tool search with `tool_reference` parts, which Qwen4's template refuses (the chat stalled in retries). `server/localrelay.ts` turns them into text (`plainToolRefs`).
- The web: Claude Code's own WebSearch runs on Anthropic's servers. On a local model it asks that model for the "results", which are then made up, and WebFetch asks Anthropic about each site. So local chats and jobs on a local model have two tools of this app instead (`server/webtools.ts`): `web_search` (DuckDuckGo, no account; `PHOSPHOR_SEARCH_URL` in `.env` names your own SearXNG server, with the json format allowed in its settings) and `open_page` (a page as text; no PDF, no login, no scripts).
- MTP speed-up: `spec-type = draft-mtp`, `spec-draft-n-max = 2` (the draft head is inside every Qwen4 GGUF; about 0.85 of drafts accepted in a code test).

## On and off

`bash scripts/local-model.sh on|off|status|unload`. Off stops the service and frees the GPU at once (19 GB -> 1.5 GB).
Unload keeps the router running and gives back every model it holds.
On starts the router only; a model loads on the first request that names it. Idle: each model's child sleeps after
15 minutes (`sleep-idle-seconds` in the preset): GPU memory drops to about 1.9 GB, the model shows as `sleeping`
in `/v1/models`, and the next request wakes it (about 17 s measured for the 35B). The relay answers "not reachable" while the service is off.

Gemma uses the chat template inside its own file (the Qwen template is set per Qwen section). The THINK levels
are Qwen's: Gemma ignores them (it thinks on its own; tested: a short answer came back with a thinking block).

## Strata: a 125B model beside the router (optional)

[Strata](https://github.com/Niko1221/Strata) runs one model family, Qwen3.8-Flash-Next (125B mixture of experts,
about 6B active per token), on a card far smaller than the model: it keeps the experts used most on the GPU, the
rest in RAM, and reads what does not fit from the SSD. `bash scripts/setup-strata.sh` (`--dry-run`, `--undo`)
installs one size and adds its picker entry; run it again with another size for a second entry (e.g.
`STRATA_FAMILY=qwen STRATA_MODEL=IQ3_XXS`). Settings are environment variables at the top of the script (folder,
model files, size, port, context); the files can live on another drive (`STRATA_DATA_DIR`). Sizes share the engine
and a 29 GB file.

| Part | Choice | Why |
|---|---|---|
| Engine | Strata, pinned release (`STRATA_VERSION`, v0.2.7.1), compiled for the card (HIP on AMD) | the only engine built around this model's small experts |
| Model | ISTA-DASLab's Coder (`IQ1_M` by name, experts stored like IQ3_S; 256 of the 512 experts per layer kept, chosen for code and tools; 23 GB of experts, plus a 29 GB table read from the SSD) | Strata's pick for a 32 GB PC; weaker outside code. `STRATA_FAMILY=qwen` installs a size with every expert (`IQ2_XS`: 35.5 GB of experts, `IQ3_XXS`: 43 GB; see the RAM note below) |
| Server | its own per size: the Coder on port 8082, a qwen size on 8083; `phosphor-strata-<size>.service` (user), not started at login | not a llama.cpp model, so not in the router |
| AUTO mode | runs as ACCEPT EDITS on a model with its own server: edits and read-only commands go ahead, other commands ask | AUTO's safety check uses the chat's model, and Strata reads its long prompt too slowly: the check timed out and blocked most Bash calls |
| VRAM reserve | 3072 MiB | Strata's docs: an AMD card that drives the desktop lost the compositor with less |
| Idle | unloads after 15 minutes (`idle_unload_s`), RAM and GPU go back | it holds tens of GB |
| Context | 131072 (`STRATA_CONTEXT`) | the window Claude Code compacts to (`PHOSPHOR_LOCAL_CONTEXTS`). Past 32K the older KV cache lives in RAM (`--kv-resident 32768`, about 13.7 KB a token, 1.7 GB at 128K), not on the card. A 57K-token prompt read in 74 s (Coder) and 90 s (`IQ3_XXS`) |
| Output cap | `fit_max_tokens` | Claude Code asks for 32000 output tokens on every request; Strata refused (400) once prompt + 32000 passed the context. With the switch it shortens the output to the room left |

One model on the GPU at a time: the relay sends a request for the Strata entry to Strata's server
(`PHOSPHOR_LOCAL_URLS`), and before that has the router unload its models and starts the service when it does not
answer (`PHOSPHOR_LOCAL_UNITS`; the first start reads tens of GB and takes 1-3 minutes, the activity line says
"Loading local model"). Another Strata size unloads first too. Before a router model runs, the relay asks Strata to unload (`POST /unload?wait=300`, a
running answer finishes first). Strata also runs `local-model.sh unload --keep <its own URL>` before it loads
(`before_load` in its config), for callers that do not go through the relay: the router and the other sizes unload. Callers that talk to the router directly (Home Assistant)
are not covered the other way: while Strata holds the GPU, such a request would load a second model. Tests:
`npx tsx tests/localrelay.ts`.

Measured on one PC (20 GB AMD card, 31 GB RAM unless noted, model files on an NVMe SSD), all through Claude Code:

| Size | First prompt (Claude Code's, 16-22K tokens) | Writing | RAM tier that fit |
|---|---|---|---|
| Coder | 16.6K tokens in 25 s; later turns 2 s | 52-62 tok/s; a 4-turn bug fix (read, edit, run) took 36 s | 11.2 of 12.8 GB |
| `IQ3_XXS` (48 GB RAM) | 17K tokens in about 28 s (about 20 s with the hipBLASLt table, below); later turns 1-2 s | 53-65 tok/s (828 tokens of code at 59 tok/s); the same bug fix took 40 s | 31.4 GB, all of it |
| `IQ2_XS` | 22K tokens in 80 s | 1-3 tok/s; the engine stopped once (`verify: timed out`, #267) and Strata restarted it | 7 of 21.5 GB |

With `IQ2_XS` most experts a code prompt needs are read from the SSD for every token; the Coder's fit in RAM and
VRAM. A short plain-English answer from `IQ2_XS` ran at 44 tok/s, so a quick chat test does not show this. Strata keeps
the reading of earlier turns (at each turn's end, every 16K tokens and the end of the system prompt), so a chat's later
turns read only what is new.

RAM: a size runs fast when the part of its experts the card does not hold fits in RAM (the start log's
`FileExpertSource` line says how much did); Strata's own table: 48 GB of RAM for `Q2_0` and `IQ2_XS`, 64 GB for every
size. Quality, Strata's measurement (same top token as Q8_0): `IQ3_S` 87.7%, `IQ3_XXS` 84.5%, `Q2_0` 80.6%.

**Strata 0.2 (tested 0.2.7.1).** Its setup picks the memory mode itself and keeps what it should not touch in the
config's `user_args` (the installer puts its context and `--kv-resident` there). On a PC just too small for a size it
can pick the mode that loads every expert into RAM: `IQ3_XXS` on 55 GB tried to (40 GB of experts), reached the service's
`MemoryMax` and stopped; the desktop was fine. Then add `--resident-experts` to `args` and `user_args` of that size's
`strata-*.json` (the 0.1 setup chose it there by itself). Measured against 0.1.44.1 on one PC, same prompts:
`IQ3_XXS` (resident) 4K tokens in 5 s (was 7), 20K in 21 s (was 20), writing 61-67 tok/s (65-72); the Coder, now with
every expert in RAM (its cap raised to 32G), writes 70-72 tok/s (was 52-62) and reads 20K tokens in 14 s.

**AMD: faster prompts with a hipBLASLt table (optional).** Strata reads a prompt through hipBLASLt when its engine is
built with it and has a table tuned for the card and the hipBLASLt version; without it, plain hipBLAS. Arch has no
hipBLASLt by default (`sudo pacman -S hipblaslt`, about 5 GB; Strata's setup then says "hipBLASLt (version unknown)"
no more). Then, in Strata's folder (a few minutes; the tuner itself took 36 s):

```sh
cmake -S . -B build-hip -Dhipblaslt_DIR=/opt/rocm/lib/cmake/hipblaslt
cmake --build build-hip --target strata tune_hipblaslt
cp build-hip/strata engine/strata
mkdir -p local && ./build-hip/tune_hipblaslt $(awk 'NR>2 {printf " --case %s,%s,%s,%s,%s", $1, $5, $2, $3, $4}' \
  tools/hip/gfx1100-hipblaslt-100401.txt) --tuning-out local/gfx1100-hipblaslt-$VERSION.txt
```

(`tools/hip/gfx1100-hipblaslt-100401.txt` only supplies the 43 matrix shapes; `$VERSION` is the number on the table's
second line, 100202 for hipBLASLt 1.2.2.) Then `"STRATA_HIPBLASLT_TUNING": "<that file>"` in the `env` of each
`strata-*.json`; the start log says `hipBLASLt tuning enabled (43 rows, ...)`. Measured (RX 7900 XT, hipBLASLt 1.2.2,
`IQ3_XXS`, fresh prompts): 3-4K tokens 435-477 -> 694-753 tok/s, 21K tokens 640 -> 1,046-1,051 tok/s; writing and
answers unchanged. The table lives outside Strata's tracked files, so `git pull` keeps it; a ROCm update that changes
the hipBLASLt version needs a new one (the engine refuses a table of another version and falls back).

Picker entries from this installer live in `PHOSPHOR_LOCAL_MORE_MODELS` (labels without commas: the lists split on
them), so re-running `setup-local-model.sh` keeps them. An install from before per-size units
(`phosphor-strata.service`) moves to the new unit when the installer runs again for that size. Strata's THINK levels: low, medium, high (XHIGH and MAX count as high). No pictures (Strata's AMD image
encoder runs on the CPU; turned off here).

## DeepSeek V4.1 Flash 1214 on Project Maya (2026-12-16, chat only)

A 552B model in the chat picker and Lab, for the owner to try. Slow: about 10 tok/s writing, 270 tok/s reading.

| Part | Choice | Why |
|---|---|---|
| Engine | Project Maya v1.2.19 (`~/projects/project-maya`, MIT), `build-hip/maya-ds4` for gfx1100 | the only engine that runs this model on a 20 GB card |
| Model | Maya-XS (IQ1_S experts, 278 GB in 5 files on the NVMe, `/mnt/c/maya-data/models/`) | about 117 GB in use, the 161 GB Engram tables stay on the SSD |
| Server | port 8093, `phosphor-maya-deepseek.service` (user, `MemoryMax=48G`), not started at login | its own server, like Strata |
| Config | `maya-deepseek-1214-maya-xs-hip.json`: `--reserve-mib 4608`, `--max-context 65536`, `MAYA_DS4_ROUTE_PRIOR=0.1`, `MAYA_DS4_RAM_SKIP_W=0.10`, `MAYA_NO_OPEN=1`, `idle_unload_s: 900` | a lower reserve left 688 MiB free (desktop risk); the two speed knobs took 6-7 to about 10 tok/s; NO_OPEN stops a browser tab at each start |
| Chat only | `PHOSPHOR_LOCAL_CHAT_ONLY=deepseek-1214` | ask_local answers BUSY while it holds the card and never runs on it (too slow for jobs) |

Its `/health` has no `loaded` key: `unloaded: true` after an idle unload, otherwise it holds the card (`holdsGpu` in
`server/localrelay.ts`, also used by ask_local, CLEAN UP and SYS). To free the card the relay posts `/models/unload`
(asked again on 409 while an answer runs, up to 5 minutes); if it still holds the card, the relay stops its unit.

## Mistral 5 Nano 95B on Project Maya (2026-12-23)

A 95B mixture-of-experts model (7B active) in the chat picker. Slower than Qwen4 35B, better scores (Artificial Analysis 36 against 24-25).

| Part | Choice | Why |
|---|---|---|
| Engine | Project Maya v1.2.38 (`~/projects/project-maya-mistral`, own copy, own `.venv`), `build-hip/maya-nemochonk` for gfx1100 | the DeepSeek copy (v1.2.19) stays as it is |
| Model | Maya-M (IQ3_S, 46 GB, `/mnt/c/maya-data/models/`) | Maya-S is about 10% faster but further from the original; 4-bit needs more RAM than is free (not tested) |
| Server | port 8094, `phosphor-maya-mistral.service` (user, `MemoryMax=46G`), started by the relay | its own server, like DeepSeek |
| Config | `mistral-m.json`: `--max-context 262144`, `--kv q8`, `--reserve-gb 3.5`, `--drafting mtp`, `--cpu-threads 8` (only the fast cores), `MAYA_NC_CPU_FLOW=0`, `--mmproj <file>`, `idle_unload_s: 900` | the fastest safe set; lowest free VRAM 1.5 GB with a 200K prompt plus the largest picture |
| Expert profile | `MAYA_NC_PROFILE=profile-mistral-m.bin` | the most used experts go on the card: 46 -> about 70 tok/s |

Measured on one PC (20 GB RDNA 3 card, 12-core desktop CPU, DDR4): writing 68 tok/s (short prompt), 61 tok/s with 200K tokens in the window. Reading 640 tok/s at 23K tokens, 351 tok/s over a 200K prompt (570 s); it found a hidden fact in that prompt.

The profile is saved only when the engine ends by itself, so the unit has `KillMode=mixed` (only the server gets the stop signal). Thinking levels: low, high, max (`MISTRAL_LEVEL` in `server/localrelay.ts`); thinking off counts as low, the model always thinks a little. Pictures: `--mmproj` with the BF16 file (3.3 GB, folder `vision/` of the model's repo). The engine reads them on the card and gives the memory back: 0.4 GB and 2 s (560x364) to 1.0 GB and 17 s (1540x1540, the largest). On the CPU the small one takes 11-13 s and a 1400x924 one more than a minute, so do not use `--vision-cpu`.

Load stalls (found 2026-12-26): the engine asks for huge pages (`MADV_HUGEPAGE`) for its 24 GB of experts. After days of uptime free memory is in small pieces, so every request waits while the kernel moves memory (85% memory pressure with 26 GB free). systemd-oomd watches `app.slice` as one group: it closed Mistral while it loaded, and other apps and the app server too. Two fixes: a small engine patch (`tune/thp-wait.patch`; `MAYA_NC_THP_WAIT=0` in the config's `env`: take huge pages only when they are free), and `Slice=models.slice` with `OOMScoreAdjust=800` in the unit, so a model load never counts against the other apps. Load: never finished before, 19 s after; writing speed unchanged (70 tok/s). Apply the patch again after an engine update.

Speed tests: `python3 tune/bench.py NAME ...` in the engine folder (port 8094, with a VRAM watchdog); results in `tune/results.txt`.

## Speed in the SYS panel

With a local model set up, SYS shows its speed under LOADED (`server/localmeter.ts`, measured in the relay on a copy
of each streamed answer; only numbers and the model name are kept). While a request runs: LOADING MODEL, READING
PROMPT, THINKING or WRITING, the live speed over the last 3 s, tokens so far (estimated from the stream, about 4
characters a token) and time since the request came in. After it (dim): LAST `write` = answer tokens / time from the
first to the last piece, `read` = prompt tokens read (cache left out) / time to the first token (`~`: estimated this
way; without `~` the model server sent its own number), `first token` = time from sending to the first piece of
thinking or text (a model switch before that is not counted), then the server's token count and the total time.
RECENT is the middle value of the last 5 finished requests, so one odd request does not move it. LAST STOPPED /
FAILED: the answer was cancelled or broke. Tests: `npx tsx tests/localmeter.ts`.

## Pictures

A local image model can share the card with these: [IMAGE-MODEL.md](IMAGE-MODEL.md). While it paints, the chat models
are unloaded; the next local chat message loads its model again.

## Decision model (CPU, always on, optional)

A decision model ("system one") does not write text: it answers typed questions about a text in one pass. `noul` is yes/no (a probability), `choice` picks one of named options (a probability each), `score` a level. All engines share one API, `POST /v1/systemone` (TypeSafe's format): llama.cpp's `llama-server` 0.6.0 and newer serves decision models with it, and TypeSafe's Jev is the same API in the cloud. `server/decide.ts` is the one client (settings below); AUTO can ask it before Haiku (`PHOSPHOR_AUTO_DECIDE=on`), and other parts (the talk prompter) can ask it about once a second.

Set up: `bash scripts/setup-decide-model.sh` (`--dry-run` first, `--undo` to remove; the model file stays). It downloads Kev-0.8B (ggml-org GGUF, Q8_0, 0.8 GB, Apache-2.0) to `~/models` and installs `phosphor-decide.service` (user): `llama-server` on 127.0.0.1:8090, CPU only (the unit hides every GPU, so it never takes VRAM from the big models), 12 threads, 16 slots (up to 16 questions of one call run side by side and share the reading of the state), at most 3 GB of RAM, asleep after 15 minutes idle. Then restart the Phosphor-OS server when idle.

| Setting (`.env`) | Default | What |
|---|---|---|
| `PHOSPHOR_DECIDE_URL` | `http://127.0.0.1:8090` | the engine (a base URL or the full `/v1/systemone` URL) |
| `PHOSPHOR_DECIDE_KEY` | none | Bearer key, for a cloud engine |
| `PHOSPHOR_DECIDE_MODEL` | none | the request's `model` (the cloud needs one: `jev-latest`) |
| `PHOSPHOR_DECIDE` | on | `off`: never asked (AUTO uses Haiku only) |
| `PHOSPHOR_AUTO_DECIDE` | off | `on`: AUTO asks the decision model before Haiku (off by default: Kev-0.8B picks worse than Haiku, see below) |

Measured on one PC (12-core desktop CPU, 16 threads unless noted, the GPU hidden), warm, with `npx tsx scripts/decide-bench.ts` on a hand-made set (`tests/fixtures/decide-cases.ts`): 24 AUTO messages with the model and thinking level a person would pick, and 20 talk chunks of about 20 seconds with an 8-point list each (which points has the speaker started on, by idea, not words; 30 of the 160 are started).

| Model (GGUF) | File | RAM awake | 1 choice, ~330-token state | 10 noul, same state | AUTO: model / level right (of 24) | Talk points right (of 160), started found (of 30), false alarms |
|---|---|---|---|---|---|---|
| Julia-1, Q8_0 (8 threads) | 0.17 GB | 1.3 GB | 0.09 s | 0.6 s | 9 / 7 | 78, 16, 68 |
| Laya, Q8_0 (8 threads) | 0.45 GB | 0.8 GB | 0.58 s | 4.0 s | 15 / 12 | 139, 15, 6 |
| **Kev-0.8B, Q8_0** | 0.81 GB | 2.1 GB (0.2 asleep) | 0.95 s | 1.2 s | 16 / 14 | 148, 27, 9 |
| Kev-0.8B, Q4_0 (made here from Q8_0) | 0.50 GB | 1.9 GB | 0.62 s | 0.81 s | 12 / 11 | 136, 26, 20 |
| Kev-4B, Q4_K_M | 3.0 GB | 8.2 GB | 3.2 s | 4.1 s | 14 / 13 | 156, 26, 0 |
| Clef-Flash 9B, Q3_K_S (bartowski) | 4.8 GB | 6.5 GB | 6.3 s | 17.5 s | 19 / 18 | 154, 26, 2 |
| Claude Haiku (AUTO before this) | cloud | | 3.0 s (median) | | 19 / 18 | |

The real calls: AUTO's three questions (about 490 tokens in all) take 0.87 to 0.93 s on Kev-0.8B with 12 to 20 threads (1.3 s with 8); 15 noul questions on one 20-second chunk 1.1 to 1.2 s (1.5 s with 8). Waking from sleep adds about 0.7 s. So on this CPU nothing small answers "well under a second": Kev-0.8B is the one that comes close, in 2 GB. Faster CPU quants cost accuracy (the Q4_0 row). Clef-Flash and Kev-4B judge better but are many seconds on a CPU; on a GPU they should answer in a fraction of a second (untested), but there they compete with the chat models for VRAM. TypeSafe's Jev in the cloud (about $0.042 per million input tokens: an AUTO pick is about 500 tokens, the prompter at one 1,600-token call a second about $0.25 an hour) is the other way; not measured here (no key).

AUTO with Kev-0.8B (only with `PHOSPHOR_AUTO_DECIDE=on`; off by default since 2026-10-28, because Kev-0.8B was right less often than Haiku and sure enough for only a third of the messages): it trusts the decision model only when its model pick is at least 25% sure (`ROUTE_MIN_CONFIDENCE`, `shared/router.ts`), else Haiku decides as before (also when the engine is off, down, or slower than 2 s). On the set: 8 of 24 messages decided locally, together 20 / 18 right (Haiku alone 19 / 18). With Clef-Flash the same rule decides 23 of 24 locally at Haiku's accuracy. Live: a pick the decision model makes takes 0.8 to 0.9 s (1.6 s waking from sleep); one it leaves to Haiku costs both (about 0.9 + 3 s); a stopped engine costs nothing (refused at once).

Not usable here: Tev1 (Together AI) GGUFs either need their own engine (`dohnuts.cpp`) or are the plain text model without a decision head; Bespoke-Nimble-9B is non-commercial (CC BY-NC) and 9B (as slow as Clef-Flash on a CPU).

## Traps

- Claude Code assumes a 200k window; `CLAUDE_CODE_AUTO_COMPACT_WINDOW` is set to the local context so it compacts in time.
- Local thinking blocks have empty signatures. Switching a chat back to Claude after local turns may be refused
  by the Claude API (untested). Start a new chat if it is.
- A 27B model at 3-bit is weaker than Claude at long, many-step jobs (untested here; quality is not measured).
- Another quant or engine (EXL3 + DFlash via TabbyAPI) was faster at long context in one third-party test; not tried.
