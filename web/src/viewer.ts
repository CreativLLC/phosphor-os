import '@fontsource/vt323';
import './theme.css';
import './canvas.css';
import { mountModel } from './model3d.ts';

// OPEN for a 3D model in the CANVAS: the same viewer, on its own page (viewer.html?src=/canvas/v/...&name=...).
// Only canvas addresses of this server: the page never loads a model from elsewhere.
import.meta.glob('./themes/*.css', { eager: true });
const q = new URLSearchParams(location.search);
const src = q.get('src') ?? '';
const name = q.get('name') ?? '';
const host = document.getElementById('m3-host')!;
document.getElementById('m3-name')!.textContent = name;
document.title = `${name || 'Model'} · Phosphor-OS 3D`;
if (src.startsWith('/canvas/v/')) mountModel(host, src, name);
else host.textContent = 'No model to show.';
