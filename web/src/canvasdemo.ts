import type { Canvas, CanvasItem, ClientEvent, TabState } from '../../shared/protocol.ts';

// Demo mode (/?demo=1&canvas=site|model|image|md|text): the first chat's CANVAS with made-up items, served from blob
// addresses (no server here), so the canvas look can be checked. Every kind is in the list; `canvas` picks the shown one.

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#0e1420;color:#e8eefc;display:grid;place-items:center;min-height:100vh}
main{max-width:520px;padding:32px;text-align:center}h1{font-size:44px;margin:0 0 8px;background:linear-gradient(90deg,#7cf,#c8f);-webkit-background-clip:text;color:transparent}
button{margin-top:18px;padding:10px 22px;border:0;border-radius:999px;background:#7cf;color:#08111f;font-weight:700}
canvas{display:block;margin:24px auto 0;border-radius:12px;background:#121c2e}</style></head><body><main>
<h1>Halcyon</h1><p>Calm project planning for small teams. Plans that update themselves.</p><button>Start free</button>
<canvas id="c" width="420" height="120"></canvas></main><script>
var c=document.getElementById('c').getContext('2d'),t=0;(function f(){t+=.03;c.clearRect(0,0,420,120);for(var i=0;i<42;i++){var h=40+30*Math.sin(t+i*.35);c.fillStyle='hsl('+(190+i*3)+',80%,65%)';c.fillRect(i*10,120-h,7,h)}requestAnimationFrame(f)})();
</script></body></html>`;

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2b53"/><stop offset="1" stop-color="#ff77a8"/></linearGradient></defs>
<rect width="960" height="540" fill="url(#g)"/><circle cx="480" cy="330" r="150" fill="#ffcc6a"/><g fill="#1d2b53">${Array.from({ length: 9 }, (_, i) => `<rect x="0" y="${330 + i * 22}" width="960" height="${4 + i * 1.5}"/>`).join('')}</g>
<path d="M0 540 L200 360 L330 470 L470 300 L640 470 L760 380 L960 540Z" fill="#0c1230"/></svg>`;

const MD = `# Launch plan\n\n**Goal:** ship the canvas this week.\n\n## Steps\n\n- [x] Server: show_canvas tool\n- [x] Layout: chat left, canvas right\n- [ ] 3D viewer polish\n\n> The canvas reloads by itself when files change.\n\n| Part | State |\n|---|---|\n| Pages | done |\n| Models | done |\n`;

const CODE = `// A small helper\nexport function clamp(n: number, lo: number, hi: number): number {\n  return Math.min(Math.max(n, lo), hi);\n}\n`;

// A low-poly ring (ASCII STL), so the 3D viewer has something to turn.
function ringStl(): string {
  const R = 2;
  const r = 0.6;
  const U = 28;
  const V = 12;
  const p = (u: number, v: number) => {
    const a = (u / U) * Math.PI * 2;
    const b = (v / V) * Math.PI * 2;
    return [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b) + r, (R + r * Math.cos(b)) * Math.sin(a)];
  };
  const out = ['solid ring'];
  const tri = (a: number[], b: number[], c: number[]) => out.push(`facet normal 0 0 0\nouter loop\nvertex ${a.join(' ')}\nvertex ${b.join(' ')}\nvertex ${c.join(' ')}\nendloop\nendfacet`);
  for (let u = 0; u < U; u++)
    for (let v = 0; v < V; v++) {
      tri(p(u, v), p(u + 1, v), p(u + 1, v + 1));
      tri(p(u, v), p(u + 1, v + 1), p(u, v + 1));
    }
  out.push('endsolid ring');
  return out.join('\n');
}

const blob = (text: string, type: string) => URL.createObjectURL(new Blob([text], { type }));

export function demoCanvas(show: string): Canvas {
  const at = Date.now();
  const item = (id: string, kind: CanvasItem['kind'], title: string, src: string): CanvasItem => ({ id, kind, title, path: `/home/user/workspace/projects/demo/${title}`, src, rev: 0, at: at - 1000, by: 'agent' });
  const items = [
    item('cv-text', 'text', 'clamp.ts', blob(CODE, 'text/plain')),
    item('cv-md', 'md', 'launch-plan.md', blob(MD, 'text/plain')),
    item('cv-image', 'image', 'sunset.svg', blob(SVG, 'image/svg+xml')),
    item('cv-model', 'model', 'ring.stl', blob(ringStl(), 'model/stl')),
    item('cv-site', 'site', 'halcyon', blob(PAGE, 'text/html')),
  ];
  const shown = items.find((i) => i.id === `cv-${show}`) ?? items.at(-1)!;
  shown.at = at;
  return { key: 'demo', items: [...items.filter((i) => i !== shown), shown], current: shown.id, open: true };
}

// The canvas buttons, in demo mode.
export function demoCanvasEvent(ev: Extract<ClientEvent, { t: 'canvas' }>, tab: TabState): Canvas | null {
  const c = tab.canvas ? structuredClone(tab.canvas) : null;
  if (!c) return null;
  if (ev.action === 'close') c.open = false;
  else if (ev.action === 'open') c.open = !!c.current;
  else if (ev.action === 'pick' && ev.item) Object.assign(c, { current: ev.item, open: true });
  else if (ev.action === 'remove') {
    c.items = c.items.filter((i) => i.id !== ev.item);
    c.current = c.items.at(-1)?.id ?? null;
    c.open = !!c.current;
  }
  return c;
}
