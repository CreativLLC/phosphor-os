import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';

// Serving a web page an AI model made (LAB results, server/lab.ts; the CANVAS, server/canvas.ts). The page is unknown
// code: it is sent sandboxed and framed only by this app. These helpers make such a page work from a sub-path
// (<prefix><key>/...): root paths point at its own folder, and a small script mends what a sandbox breaks.

export const SITE_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.opus': 'audio/ogg',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.stl': 'model/stl',
  '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
  '.ktx2': 'image/ktx2',
  '.otf': 'font/otf',
};

// A sandboxed page has no origin, so every file it loads counts as from another site, and some browser parts are shut.
// This script (put in front of each page) mends what pages trip on most:
// - localStorage, sessionStorage, document.cookie: reading them throws, and many pages stop right there. They get
//   stand-ins, kept in memory for the page's life.
// - service workers: reading navigator.serviceWorker throws. It is taken away, so "'serviceWorker' in navigator" is false.
// - root paths in code ("/models/car.glb" in fetch, XMLHttpRequest, picture and sound sources) are pointed at the
//   site's folder, as rewriteSite() does for the page itself.
// - alert, confirm and prompt: a blocking box would cover the whole app, so they show a short note inside the page
//   (confirm says yes, prompt gives its default). A broken page once called alert() on every brush stroke.
// - pictures and sounds from this server load the CORS way (crossOrigin "anonymous"; the viewer allows any origin).
//   One loaded the plain way "taints" a canvas, so WebGL textures and canvas reads (toDataURL, getImageData) throw.
//   <img> tags in the page get the attribute in rewriteSite().
function pageShim(site: string, prefix: string): string {
  const js = `(function(){
var S=${JSON.stringify(site).replace(/</g, '\\u003c')},P=${JSON.stringify(prefix).replace(/</g, '\\u003c')};
function mem(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}
["localStorage","sessionStorage"].forEach(function(n){try{window[n].length}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}});
try{document.cookie}catch(e){var ck={};try{Object.defineProperty(Document.prototype,"cookie",{configurable:true,get:function(){return Object.keys(ck).map(function(k){return k+"="+ck[k]}).join("; ")},set:function(v){var p=String(v).split(";")[0],i=p.indexOf("=");if(i>0)ck[p.slice(0,i).trim()]=p.slice(i+1).trim()}})}catch(_){}}
try{navigator.serviceWorker}catch(e){try{delete Navigator.prototype.serviceWorker}catch(_){}}
function fix(u){try{var s=String(u);if(s.charAt(0)==="/"&&s.charAt(1)!=="/")return s.indexOf(P)===0?s:S+s;var x=new URL(s,location.href);if(x.host===location.host&&x.pathname.indexOf(P)!==0){x.pathname=S+x.pathname;return x.href}}catch(e){}return u}
function cors(el,u){try{if(el.crossOrigin===null&&new URL(u,location.href).host===location.host)el.crossOrigin="anonymous"}catch(e){}}
[HTMLImageElement,HTMLMediaElement].forEach(function(C){var p=C.prototype,d=Object.getOwnPropertyDescriptor(p,"src");if(d&&d.set)Object.defineProperty(p,"src",{configurable:true,enumerable:d.enumerable,get:d.get,set:function(v){v=fix(v);cors(this,v);d.set.call(this,v)}})});
var sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){if((this instanceof HTMLImageElement||this instanceof HTMLMediaElement)&&String(n).toLowerCase()==="src"){v=fix(v);cors(this,v);return sa.call(this,n,v)}return sa.apply(this,arguments)};
var F=window.fetch;if(F)window.fetch=function(i,o){if(typeof i==="string"||i instanceof URL)i=fix(i);else if(i&&i.url&&fix(i.url)!==i.url)i=new Request(fix(i.url),i);return F.call(this,i,o)};
var O=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=fix(u);return O.apply(this,arguments)};
var nb,nt;function note(m){try{if(!document.body)return;if(!nb){nb=document.createElement("div");nb.style.cssText="position:fixed;top:8px;right:8px;z-index:2147483647;max-width:60%;padding:8px 12px;background:#111;color:#ffb000;font:13px/1.4 monospace;border:1px solid #ffb000;white-space:pre-wrap;pointer-events:none"}nb.textContent=String(m).slice(0,400);document.body.appendChild(nb);clearTimeout(nt);nt=setTimeout(function(){nb.remove()},5000)}catch(e){}}
window.alert=function(m){note(m)};window.confirm=function(m){note(m);return true};window.prompt=function(m,d){note(m);return d===undefined?"":String(d)};
})();`;
  return `<script>${js}</script>`;
}

// Built sites (Vite and the like) point at "/assets/...": the root of a website. Here a site lives under
// /lab/v/<key>/<test>/<result>/<folder>/, so those paths are pointed at the site's own folder (the nearest folder
// above the file that has an index.html). Only what is sent changes, never the file on disk.
export function rewriteSite(text: string, type: string, site: string, prefix: string): string {
  if (type.startsWith('text/html')) {
    text = text.replace(/(\s(?:src|href|poster|action|data-src)\s*=\s*)(["'])\/(?!\/)/gi, `$1$2${site}/`).replace(/url\(\s*(["']?)\/(?!\/)/g, `url($1${site}/`);
    // <img> tags with a picture from this server load it the CORS way (see pageShim)
    text = text.replace(/<img\b(?![^>]*\bcrossorigin)(?=[^>]*\ssrc\s*=\s*["']?(?![a-z][\w+.-]*:|\/\/))/gi, '<img crossorigin="anonymous"');
    const head = text.search(/<head[^>]*>/i);
    if (head >= 0) {
      const end = text.indexOf('>', head) + 1;
      return text.slice(0, end) + pageShim(site, prefix) + text.slice(end);
    }
    return pageShim(site, prefix) + text;
  }
  if (type.startsWith('text/css')) return text.replace(/url\(\s*(["']?)\/(?!\/)/g, `url($1${site}/`).replace(/@import\s+(["'])\/(?!\/)/g, `@import $1${site}/`);
  if (type.startsWith('text/javascript')) return text.replace(/(["'`])\/assets\//g, `$1${site}/assets/`);
  return text;
}


// The folder a page's root paths ("/assets/x.js") mean: the nearest folder above `file` (inside `root`) that has an
// index.html, else `root` itself.
export function siteDirOf(file: string, root: string): string {
  const inside = (p: string) => p === root || p.startsWith(root + sep);
  for (let d = file.slice(0, file.lastIndexOf(sep)); inside(d); d = d.slice(0, d.lastIndexOf(sep))) if (existsSync(join(d, 'index.html'))) return d;
  return root;
}
