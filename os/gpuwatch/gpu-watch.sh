#!/usr/bin/env bash
# GPU watcher (2026-11-23): the 7900 XT sat at 100% busy, ~150 W, with no program using it (a stuck job, cleared only
# by a restart). Run every minute by gpu-watch.timer. Logs one line per minute while the GPU is busy, with the GPU
# clients and model services, so the next time shows what ran just before. After 10 minutes stuck (busy >= 95%,
# under 3 GB of graphics memory used, so no model is loaded) it sends one notification. The AI servers keep the
# compute device open even when idle, so their list (ai=) is logged but not used for the test.
# Log: ~/.local/state/phosphor-os/gpu-watch.log (last 5000 lines kept).
set -u
dev=$(for c in /sys/class/drm/card*/device; do [[ -f $c/gpu_busy_percent ]] && echo "$c" && break; done)
[[ -n $dev ]] || exit 0
state="$HOME/.local/state/phosphor-os"; mkdir -p "$state"
log="$state/gpu-watch.log"; count="$state/gpu-watch.stuck"
busy=$(cat "$dev/gpu_busy_percent")
watt=$(( $(cat "$dev"/hwmon/hwmon*/power1_average 2>/dev/null || echo 0) / 1000000 ))
vram=$(awk '{printf "%.1f", $1/1e9}' "$dev/mem_info_vram_used")
kfd=""; for p in /proc/[0-9]*; do ls -l "$p/fd" 2>/dev/null | grep -q /dev/kfd && kfd+="$(cat "$p/comm" 2>/dev/null)(${p#/proc/}) "; done
units=$(systemctl --user list-units --no-legend --state=running 'phosphor-*' 2>/dev/null | awk '{print $1}' | grep -v -E 'server|decide' | tr '\n' ' ')
if (( busy >= 50 )); then
  printf '%s busy=%s%% power=%sW vram=%sGB ai=[%s] units=[%s]\n' "$(date '+%F %T')" "$busy" "$watt" "$vram" "${kfd% }" "${units% }" >> "$log"
  (( $(wc -l < "$log") > 6000 )) && sed -i 1,1000d "$log"
fi
# Stuck: busy, and little graphics memory (no model loaded, no game).
if (( busy >= 95 )) && awk -v v="$vram" 'BEGIN{exit !(v < 3)}'; then
  n=$(( $(cat "$count" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$count"
  if (( n == 10 )); then
    echo "$(date '+%F %T') STUCK for 10 min: notified" >> "$log"
    notify-send -u critical "GPU stuck at 100%" "Nothing is using it, but it works at full power (${watt} W). Restart the PC to clear it. Log: ~/.local/state/phosphor-os/gpu-watch.log" 2>/dev/null || true
  fi
else
  rm -f "$count"
fi
