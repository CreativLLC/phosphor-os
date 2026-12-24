import { bootBox, part, playBoot } from './bootbox.ts';

// LCARS boot screen (boot.ts hands over when the theme's boot is 'lcars'). The frame and the status rows come in on a
// schedule set in CSS (themes/lcars.css); only opacity and transform animate.

const TOTAL_MS = 1500;

const ROWS: [label: string, value: string][] = [
  ['MEMORY BANKS', 'OK'],
  ['DISPLAY', 'PANEL'],
  ['LINK TO HOST', 'OK'],
  ['AGENT BAY', 'READY'],
  ['PRIORITY CHANNEL', 'OPEN'],
];

export function startLcarsBoot(html: HTMLElement): void {
  // Frame: elbow, top bar segments, side column blocks with static numbers.
  const top = part('lcb-top');
  top.append(part('lcb-seg lcb-a', '', 60), part('lcb-seg lcb-b', '', 100), part('lcb-seg lcb-c', '', 140), part('lcb-seg lcb-fill', '', 180), part('lcb-cap', '', 220));
  const side = part('lcb-side');
  side.append(part('lcb-blk lcb-b', '03-1185', 120), part('lcb-blk lcb-c', '22-0406', 180), part('lcb-blk lcb-d', '07-3341', 240), part('lcb-blk lcb-fill', '', 300));
  const main = part('lcb-main');
  main.append(part('lcb-title', 'PHOSPHOR-OS', 260), part('lcb-sub', 'CLAUDE 6000 SERIES  /  INTERFACE REV 2.6', 340));
  const rows = part('lcb-rows');
  ROWS.forEach(([label, value], i) => {
    const r = part('lcb-row', undefined, 460 + i * 130);
    r.append(part('lcb-key'), part('lcb-label', label), part('lcb-val', value));
    rows.append(r);
  });
  main.append(rows, part('lcb-ready', 'CLAUDE 6000 ONLINE. AWAITING INSTRUCTIONS.', 1150));
  const frame = part('lcb-frame');
  frame.append(part('lcb-elbow', '', 0), top, side, main);
  playBoot(html, bootBox('lc-boot', frame), TOTAL_MS);
}
