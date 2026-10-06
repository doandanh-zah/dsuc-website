/* DSUC hero, drawn in Three.js.
   A sea-blue castle on a sea of clouds. The camera flies to the glass dome, drops through its
   oculus into a light well, and spirals down past three floors (Technical, Business, Media)
   to the ground floor, where three empty chairs wait in a pool of light.
   Build: see README (esbuild bundles this file with three into assets/scene.js). */
import * as THREE from 'three';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

/* ---------------- palette, pulled from the site tokens ---------------- */
const P = {
  skyTop: '#04132a', skyMid: '#164f7c', horizon: '#86b8dc', dusk: '#e8d3a0',
  stone: '#dfe8f0', stoneIn: '#7f95aa', roof: '#2343d6', trim: '#e8d3a0',
  winWarm: '#ffd88a', wood: '#8a5a36', woodDark: '#4a2f1d', brass: '#cfa75a',
  velvet: '#2340b8', cloud: '#eaf2f9', beige: '#ddd0b2', ink: '#4a2e17',
  leather: '#2b1d16', accent: '#f9fe4d', parchment: '#e8d3a0'
};

/* ---------------- world layout ---------------- */
const R_IN = 6.0, R_OUT = 6.6, TOWER_TOP = 17.4, DOME_R = 3.6, WELL_R = 1.6;
const FLOOR = { ground: 0, media: 4.4, business: 8.6, tech: 12.8 };
// a yaw angle (degrees) to a point on the floor ring; yaw 0 looks toward -z
const at = (yaw, r, y) => new THREE.Vector3(-Math.sin(yaw * DEG) * r, y, -Math.cos(yaw * DEG) * r);
const YAW = { tech: 0, business: -120, media: -240, ground: -360 };

/* ---------------- the camera path: positions, yaw, pitch, fov ---------------- */
// index: 0 castle | 2 dome | 5 Tech | 7 Business | 9 Media | 11 chairs  (others are waypoints)
const KEYS = [
  { p: [-11, 8.5, 50], yaw: 0, pitch: 3.5, fov: 38 },
  { p: [-5, 19, 30], yaw: -4, pitch: -12, fov: 40 },
  { p: [0, 27.5, 11.5], yaw: 0, pitch: -38, fov: 42 },
  { p: [0, 22.4, 1.0], yaw: 0, pitch: -74, fov: 50 },
  { p: [0, 17.2, 0.4], yaw: -2, pitch: -40, fov: 54 },
  { ...stopAt(YAW.tech, FLOOR.tech, -13, -9) },
  { p: [0, 12.0, 0], yaw: -62, pitch: -32, fov: 56 },
  { ...stopAt(YAW.business, FLOOR.business, 13, -9) },
  { p: [0, 7.8, 0], yaw: -182, pitch: -32, fov: 56 },
  { ...stopAt(YAW.media, FLOOR.media, 13, -9) },
  { p: [0, 3.8, 0.6], yaw: -300, pitch: -30, fov: 54 },
  { p: [0, 1.95, 5.1], yaw: -360, pitch: -11, fov: 46 }
];
function stopAt(yaw, floorY, aim, pitch) {
  const back = at(yaw, -1.15, floorY + 1.75);       // stand on the far side of the well
  return { p: [back.x, back.y, back.z], yaw: yaw + aim, pitch, fov: 50 };
}
export const STOPK = [0, 2, 5, 7, 9, 11];

/* ---------------- canvas textures ---------------- */
function tex(w, h, draw, { repeat, srgb = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function noiseFill(g, w, h, n, alpha, seed, dark = true) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${dark ? '0,0,0' : '255,255,255'},${(r() * alpha).toFixed(3)})`;
    const s = 1 + r() * 3; g.fillRect(r() * w, r() * h, s, s);
  }
}
const planks = () => tex(512, 512, (g, w, h) => {
  const r = rng(3); const n = 8;
  for (let i = 0; i < n; i++) {
    const l = 0.86 + r() * 0.18;
    g.fillStyle = `rgb(${Math.round(255 * l)},${Math.round(236 * l)},${Math.round(214 * l)})`;
    g.fillRect(i * w / n, 0, w / n, h);
    g.strokeStyle = 'rgba(70,40,20,.10)'; g.lineWidth = 1.2;
    for (let k = 0; k < 9; k++) {
      g.beginPath(); const x0 = i * w / n + r() * w / n;
      for (let y = 0; y <= h; y += 16) g.lineTo(x0 + Math.sin(y * 0.02 + k) * 3, y);
      g.stroke();
    }
    g.fillStyle = 'rgba(40,20,8,.45)'; g.fillRect(i * w / n, 0, 2, h);
    const cut = r() * h; g.fillRect(i * w / n, cut, w / n, 2);
  }
}, { repeat: [3, 3] });
const stoneBlocks = (seed) => tex(512, 512, (g, w, h) => {
  const r = rng(seed); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  const rows = 8, bh = h / rows;
  for (let y = 0; y < rows; y++) {
    const off = (y % 2) * 0.5, cols = 4, bw = w / cols;
    for (let x = -1; x < cols + 1; x++) {
      const l = 0.84 + r() * 0.16;
      g.fillStyle = `rgb(${Math.round(255 * l)},${Math.round(255 * l)},${Math.round(255 * l)})`;
      g.fillRect((x + off) * bw + 2, y * bh + 2, bw - 4, bh - 4);
    }
  }
  noiseFill(g, w, h, 5000, 0.06, seed + 1);
}, { repeat: [8, 4] });
const archTex = (inside) => tex(128, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  const path = () => { g.beginPath(); g.moveTo(8, h - 6); g.lineTo(8, w / 2); g.arc(w / 2, w / 2, w / 2 - 8, Math.PI, 0); g.lineTo(w - 8, h - 6); g.closePath(); };
  path(); g.fillStyle = inside ? '#2b1c12' : '#3a2a1a'; g.fill();
  g.save(); g.translate(0, 0); path(); g.clip();
  const gr = g.createLinearGradient(0, 0, 0, h);
  if (inside) { gr.addColorStop(0, '#2c5f95'); gr.addColorStop(0.6, '#79abd6'); gr.addColorStop(1, '#c9dcea'); }
  else { gr.addColorStop(0, '#ffe7a8'); gr.addColorStop(1, '#ffb655'); }
  g.fillStyle = gr; g.fillRect(14, 14, w - 28, h - 26);
  g.strokeStyle = inside ? '#20140c' : '#4a3018'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(w / 2, 10); g.lineTo(w / 2, h); g.moveTo(0, h * 0.55); g.lineTo(w, h * 0.55); g.stroke();
  g.restore();
}, { aniso: 4 });
const glowTex = () => tex(128, 128, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
}, { srgb: false });
const shadowTex = () => tex(128, 128, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
}, { srgb: false });

const CODE = [
  ['> anchor init dsuc', '  creating program...', '> anchor build', '  Compiling dsuc v0.1.0', '  Finished release', '> anchor deploy', '  Program Id: DSUC7x...', '  Deploy success', '>_'],
  ['pub fn join(ctx: Context<Join>)', '  -> Result<()> {', '  let seat = &mut ctx', '    .accounts.seat;', '  seat.team = Team::Tech;', '  seat.owner = ctx', '    .accounts.member.key();', '  Ok(())', '}'],
  ['$ solana balance', '  42.0 SOL', '$ npm run dev', '  ready on :3000', '  GET / 200 18ms', '  GET /api 200 9ms', '  build ok', '  ship it', '$_']
];
const screenTex = (i) => tex(320, 240, (g, w, h) => {
  g.fillStyle = '#071a10'; g.fillRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7);
  gr.addColorStop(0, 'rgba(60,255,150,.16)'); gr.addColorStop(1, 'rgba(0,0,0,.4)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.font = '500 17px "JetBrains Mono", monospace'; g.fillStyle = '#8dffbf';
  g.shadowColor = '#3dff9a'; g.shadowBlur = 6;
  CODE[i].forEach((l, k) => g.fillText(l, 16, 30 + k * 23));
  g.shadowBlur = 0; g.fillStyle = 'rgba(0,0,0,.22)';
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
});
const keysTex = () => tex(256, 96, (g, w, h) => {
  g.fillStyle = '#cfc2a2'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#efe6d0';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 13; x++) g.fillRect(8 + x * 18.6 + (y % 2) * 5, 8 + y * 21, 15, 17);
  g.fillRect(60, 8 + 4 * 21 - 4, 120, 10);
});
const parchmentTex = () => tex(1024, 640, (g, w, h) => {
  g.fillStyle = '#ead6a4'; g.fillRect(0, 0, w, h);
  const r = rng(11);
  for (let i = 0; i < 60; i++) {
    const x = r() * w, y = r() * h, s = 30 + r() * 120;
    const gr = g.createRadialGradient(x, y, 0, x, y, s);
    gr.addColorStop(0, `rgba(160,110,50,${(r() * 0.12).toFixed(3)})`); gr.addColorStop(1, 'rgba(160,110,50,0)');
    g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  const edge = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62);
  edge.addColorStop(0, 'rgba(90,50,20,0)'); edge.addColorStop(1, 'rgba(90,50,20,.55)');
  g.fillStyle = edge; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#4a2e17'; g.fillStyle = '#4a2e17'; g.lineWidth = 3; g.lineCap = 'round';
  // bar chart
  g.beginPath(); g.moveTo(80, 120); g.lineTo(80, 300); g.lineTo(380, 300); g.stroke();
  [70, 95, 120, 150, 172].forEach((v, i) => { g.globalAlpha = 0.78; g.fillRect(100 + i * 54, 300 - v, 34, v); });
  g.globalAlpha = 1;
  // rising line
  g.beginPath(); g.moveTo(80, 520); [[150, 500], [220, 470], [290, 480], [360, 420], [430, 380]].forEach(p => g.lineTo(p[0], p[1])); g.stroke();
  g.beginPath(); g.moveTo(430, 380); g.lineTo(412, 382); g.moveTo(430, 380); g.lineTo(424, 397); g.stroke();
  g.beginPath(); g.moveTo(80, 360); g.lineTo(80, 560); g.lineTo(460, 560); g.stroke();
  // compass rose
  g.save(); g.translate(860, 150); g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, 58, 0, Math.PI * 2); g.stroke();
  for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, -78); g.lineTo(11, 0); g.lineTo(-11, 0); g.closePath(); g.globalAlpha = k % 2 ? 0.9 : 0.5; g.fill(); }
  g.globalAlpha = 1; g.restore();
  // dotted route to the X
  g.setLineDash([4, 14]); g.lineWidth = 5;
  g.beginPath(); g.moveTo(520, 560); g.bezierCurveTo(560, 400, 720, 520, 700, 380); g.bezierCurveTo(690, 300, 820, 330, 860, 410); g.stroke();
  g.setLineDash([]);
  g.strokeStyle = '#a3321f'; g.lineWidth = 10;
  g.beginPath(); g.moveTo(842, 392); g.lineTo(882, 432); g.moveTo(882, 392); g.lineTo(842, 432); g.stroke();
  // mountains and a little castle glyph
  g.strokeStyle = '#4a2e17'; g.lineWidth = 2.5;
  [[560, 230], [610, 200], [660, 236]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x - 34, y + 40); g.lineTo(x, y); g.lineTo(x + 34, y + 40); g.stroke(); });
  g.font = 'italic 600 34px Georgia, serif'; g.fillText('DSUC', 640, 600);
  noiseFill(g, w, h, 9000, 0.07, 12);
});
const rugTex = () => tex(512, 512, (g, w) => {
  const c = w / 2;
  const rings = [['#1b2f86', 1], ['#e8d3a0', 0.93], ['#1b2f86', 0.9], ['#162564', 0.8], ['#e8d3a0', 0.56], ['#1b2f86', 0.53], ['#c9a45c', 0.2]];
  rings.forEach(([col, f]) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, c * f, 0, Math.PI * 2); g.fill(); });
  g.strokeStyle = '#e8d3a0'; g.lineWidth = 3;
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.6, c + Math.sin(a) * c * 0.6); g.lineTo(c + Math.cos(a) * c * 0.76, c + Math.sin(a) * c * 0.76); g.stroke(); }
  noiseFill(g, w, w, 14000, 0.1, 21);
});
const bannerTex = (num, name, glyph) => tex(256, 512, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w / 2, h - 70); g.lineTo(0, h); g.closePath();
  g.fillStyle = '#1a33a8'; g.fill();
  g.save(); g.clip();
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,.28)'); gr.addColorStop(0.5, 'rgba(255,255,255,.05)'); gr.addColorStop(1, 'rgba(0,0,0,.3)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e8d3a0'; g.lineWidth = 6; g.strokeRect(16, 16, w - 32, h - 120);
  g.restore();
  g.fillStyle = '#e8d3a0'; g.textAlign = 'center';
  g.font = '500 22px "JetBrains Mono", monospace'; g.fillText(num, w / 2, 70);
  g.strokeStyle = '#e8d3a0'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
  g.save(); g.translate(w / 2, 200); glyph(g); g.restore();
  g.font = '700 34px "Chakra Petch", sans-serif'; g.fillText(name, w / 2, 340);
}, { aniso: 4 });
const G = {
  tech: g => { g.beginPath(); g.moveTo(-30, -40); g.lineTo(-62, 0); g.lineTo(-30, 40); g.moveTo(30, -40); g.lineTo(62, 0); g.lineTo(30, 40); g.moveTo(12, -50); g.lineTo(-12, 50); g.stroke(); },
  business: g => { g.beginPath(); g.moveTo(-60, 40); g.lineTo(-20, 0); g.lineTo(10, 20); g.lineTo(60, -40); g.moveTo(30, -40); g.lineTo(60, -40); g.lineTo(60, -10); g.stroke(); },
  media: g => { g.beginPath(); g.arc(0, 0, 48, 0, Math.PI * 2); g.stroke(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.beginPath(); g.moveTo(Math.cos(a) * 48, Math.sin(a) * 48); g.lineTo(Math.cos(a + 1.9) * 18, Math.sin(a + 1.9) * 18); g.stroke(); } },
  x: g => { g.strokeStyle = '#f9fe4d'; g.lineWidth = 12; g.beginPath(); g.moveTo(-40, -40); g.lineTo(40, 40); g.moveTo(40, -40); g.lineTo(-40, 40); g.stroke(); }
};
const velvetX = () => tex(256, 256, (g, w) => {
  g.fillStyle = '#2340b8'; g.fillRect(0, 0, w, w);
  const gr = g.createRadialGradient(w / 2, w / 2, 10, w / 2, w / 2, w * 0.7); gr.addColorStop(0, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(0,0,0,.35)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
  g.strokeStyle = '#e8d3a0'; g.lineWidth = 14; g.lineCap = 'round';
  g.beginPath(); g.moveTo(92, 92); g.lineTo(164, 164); g.moveTo(164, 92); g.lineTo(92, 164); g.stroke();
  noiseFill(g, w, w, 3000, 0.08, 31);
});
const backdropTex = () => tex(512, 384, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1a4a78'); gr.addColorStop(0.7, '#7fb0d6'); gr.addColorStop(1, '#d9e6ef');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = rng(5);
  for (let i = 0; i < 26; i++) { const x = r() * w, y = h * 0.55 + r() * h * 0.4, s = 30 + r() * 60; const c = g.createRadialGradient(x, y, 0, x, y, s); c.addColorStop(0, 'rgba(240,246,250,.85)'); c.addColorStop(1, 'rgba(240,246,250,0)'); g.fillStyle = c; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
  g.fillStyle = '#dfe8f0'; g.fillRect(232, 150, 48, 120); g.fillRect(200, 200, 20, 70); g.fillRect(292, 200, 20, 70);
  g.fillStyle = '#2343d6'; g.beginPath(); g.moveTo(226, 150); g.lineTo(256, 104); g.lineTo(286, 150); g.fill();
});
const globeTex = () => tex(512, 256, (g, w, h) => {
  g.fillStyle = '#2c5f8a'; g.fillRect(0, 0, w, h);
  const r = rng(77); g.fillStyle = '#e2cc95';
  for (let i = 0; i < 14; i++) { const x = r() * w, y = 40 + r() * (h - 80); g.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; const s = 18 + r() * 30; g.lineTo(x + Math.cos(a) * s * 1.4, y + Math.sin(a) * s); } g.fill(); }
  g.strokeStyle = 'rgba(232,211,160,.4)'; g.lineWidth = 1;
  for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
});

/* ---------------- small builders ---------------- */
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });
function box(w, h, d, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; }
function cyl(rt, rb, h, mat, seg = 16, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); return m; }
const _up = new THREE.Vector3(0, 1, 0);
function rod(a, b, r, mat, seg = 8) {
  const d = new THREE.Vector3().subVectors(b, a); const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(_up, d.normalize()); return m;
}
function placeOnRing(obj, yaw, r, y) { obj.position.copy(at(yaw, r, y)); obj.rotation.y = yaw * DEG; return obj; }

/* ======================================================================== */
export async function createScene(canvas, { onProgress, lowPower = false } = {}) {
  try { await Promise.all(['700 34px "Chakra Petch"', '500 17px "JetBrains Mono"'].map(f => document.fonts.load(f))); } catch {}

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  let maxDpr = lowPower ? 1 : 1.75;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, maxDpr));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 1600);
  camera.rotation.order = 'YXZ';

  const T = { glow: glowTex(), shadow: shadowTex(), planks: planks(), stoneOut: stoneBlocks(1), stoneIn: stoneBlocks(9), winOut: archTex(false), winIn: archTex(true) };
  const ticks = [];   // per-frame animators: (t, dt) => void

  /* ---------- sky ---------- */
  const skyU = { top: { value: new THREE.Color(P.skyTop) }, mid: { value: new THREE.Color(P.skyMid) }, hor: { value: new THREE.Color(P.horizon) }, dusk: { value: new THREE.Color(P.dusk) }, sunDir: { value: new THREE.Vector3(0.55, 0.06, -0.83).normalize() } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 top, mid, hor, dusk; uniform vec3 sunDir; varying vec3 vP;
      void main(){ float h = vP.y;
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.28, h)); c = mix(c, top, smoothstep(0.28, 0.85, h));
        c = mix(c, mid * 0.55, smoothstep(0.0, -0.35, h));
        float s = max(dot(normalize(vP), sunDir), 0.);
        c += dusk * (pow(s, 5.) * 0.45 + pow(s, 60.) * 0.6) * (1. - smoothstep(0.0, 0.45, h));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMat); sky.renderOrder = -10; scene.add(sky);

  { // stars
    const r = rng(42), n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, y = 0.25 + r() * 0.75, rr = Math.sqrt(1 - y * y); pos.set([Math.cos(a) * rr * 1100, y * 1100, Math.sin(a) * rr * 1100], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false, depthWrite: false })));
  }
  { // the moon, high on the right
    const mPos = new THREE.Vector3(260, 300, -900);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0x9cc7ff, transparent: true, opacity: 0.45, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    halo.position.copy(mPos); halo.scale.setScalar(380); scene.add(halo);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(26, 48), new THREE.MeshBasicMaterial({ color: 0xf6f0da, fog: false }));
    disc.position.copy(mPos); disc.lookAt(0, 0, 0); scene.add(disc);
  }

  /* ---------- light rig: outside (blue hour) blends to inside (lamplight) ---------- */
  const hemi = new THREE.HemisphereLight(0xbcd8f2, 0x1d3550, 1.6); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xdbe9ff, 1.6); moon.position.set(30, 40, 20); scene.add(moon);
  const dusk = new THREE.DirectionalLight(0xffd9a0, 0.9); dusk.position.set(40, 6, -60); scene.add(dusk);
  const LIGHT = {
    out: { hemiSky: new THREE.Color(0xbcd8f2), hemiGround: new THREE.Color(0x1d3550), hemi: 1.7, moon: 1.6, dusk: 0.9 },
    in: { hemiSky: new THREE.Color(0x6f8fb3), hemiGround: new THREE.Color(0x3a2a1e), hemi: 1.05, moon: 0.25, dusk: 0.0 }
  };
  scene.fog = new THREE.Fog(new THREE.Color(P.horizon), 90, 520);
  const FOG = { out: { c: new THREE.Color(P.horizon), n: 90, f: 520 }, in: { c: new THREE.Color(0x142335), n: 9, f: 34 } };

  /* ---------- clouds: low-poly puffs, instanced ---------- */
  const puffGeo = new THREE.IcosahedronGeometry(1, 2);
  const cloudMat = std(P.cloud, { flatShading: true, roughness: 1, emissive: new THREE.Color(0x1b2c40) });
  function cloudLayer(clusters, seed) {
    const r = rng(seed), mats = [];
    clusters.forEach(([cx, cy, cz, s, n]) => {
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * s * 1.1;
        const ps = s * (0.35 + r() * 0.45) * (1 - d / (s * 1.6));
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(cx + Math.cos(a) * d * 1.3, cy + r() * s * 0.25 + ps * 0.2, cz + Math.sin(a) * d * 0.9),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)),
          new THREE.Vector3(ps * 1.15, ps * 0.8, ps));
        mats.push(m);
      }
    });
    const mesh = new THREE.InstancedMesh(puffGeo, cloudMat, mats.length);
    const col = new THREE.Color();
    mats.forEach((m, i) => { mesh.setMatrixAt(i, m); const k = 0.9 + r() * 0.1; mesh.setColorAt(i, col.setRGB(k, k * 1.0, Math.min(1, k * 1.04))); });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    return mesh;
  }
  const exterior = new THREE.Group(); scene.add(exterior);
  { // the island the castle stands on
    const r = rng(8), cl = [];
    for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + r() * 0.2, d = 12 + r() * 5; cl.push([Math.cos(a) * d, -2.4 + r() * 1.2, Math.sin(a) * d, 3.2 + r() * 2.2, 5]); }
    for (let i = 0; i < 10; i++) cl.push([(r() - 0.5) * 16, -3.5, (r() - 0.5) * 16, 5, 4]);
    exterior.add(cloudLayer(cl, 9));
  }
  const drift = [];
  { // the sea of clouds, in two rings that drift at different speeds
    for (const [seed, r0, r1, n, y, sz, spd] of [[21, 26, 120, 70, -6, [5, 10], 0.004], [33, 120, 420, 60, -14, [14, 30], 0.0016]]) {
      const r = rng(seed), cl = [];
      for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = r0 + r() * (r1 - r0); cl.push([Math.cos(a) * d, y + r() * 3, Math.sin(a) * d, sz[0] + r() * (sz[1] - sz[0]), 6]); }
      const m = cloudLayer(cl, seed + 1); exterior.add(m); drift.push([m, spd]);
    }
    // a few high wisps the camera flies past on the way up
    const hi = cloudLayer([[-22, 12, 18, 3.2, 6], [18, 16, 26, 2.8, 6], [-30, 22, -10, 4, 6], [26, 9, -18, 3.5, 6], [-9, 26, 26, 2.2, 5]], 55);
    exterior.add(hi); drift.push([hi, 0.006]);
  }
  ticks.push((t, dt) => drift.forEach(([m, s]) => { m.rotation.y += s * dt; }));

  { // the rock under the island
    const g = new THREE.ConeGeometry(14, 16, 10, 4); const pa = g.attributes.position; const r = rng(4);
    for (let i = 0; i < pa.count; i++) { if (pa.getY(i) < 7.9) { pa.setX(i, pa.getX(i) * (0.85 + r() * 0.3)); pa.setZ(i, pa.getZ(i) * (0.85 + r() * 0.3)); pa.setY(i, pa.getY(i) + (r() - 0.5) * 1.2); } }
    g.computeVertexNormals();
    const rock = new THREE.Mesh(g, std('#3c5268', { flatShading: true, roughness: 1 })); rock.rotation.x = Math.PI; rock.position.y = -9.5; exterior.add(rock);
  }

  /* ---------- the castle ---------- */
  const stoneOut = std(P.stone, { map: T.stoneOut, roughness: 0.92 });
  const stoneOut2 = std('#c9d6e3', { map: T.stoneOut, roughness: 0.92 });
  const roofMat = std(P.roof, { roughness: 0.45, metalness: 0.15 });
  const trimMat = std(P.trim, { roughness: 0.6 });
  const winOutMat = new THREE.MeshBasicMaterial({ map: T.winOut, transparent: true, alphaTest: 0.5, toneMapped: false });
  const castle = new THREE.Group(); exterior.add(castle);
  castle.add(Object.assign(cyl(14, 14.5, 1.6, stoneOut2, 40, 0, -0.8, 0)));
  { const t = new THREE.Mesh(new THREE.CylinderGeometry(R_OUT, R_OUT + 0.3, TOWER_TOP + 2, 48, 1, true), stoneOut); t.position.y = TOWER_TOP / 2 - 1; t.material.map.repeat.set(10, 5); castle.add(t); }
  { const top = new THREE.Mesh(new THREE.RingGeometry(DOME_R, R_OUT + 0.05, 48), stoneOut2); top.rotation.x = -Math.PI / 2; top.position.y = TOWER_TOP; castle.add(top); }
  [FLOOR.media, FLOOR.business, FLOOR.tech, TOWER_TOP - 0.15].forEach(y => castle.add(cyl(R_OUT + 0.36 - y * 0.017, R_OUT + 0.36 - y * 0.017, 0.22, trimMat, 48, 0, y, 0)));
  // crenellations, instanced
  const merlons = [];
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; merlons.push([Math.sin(a) * (R_OUT + 0.1), TOWER_TOP + 0.45, Math.cos(a) * (R_OUT + 0.1), a, 0.9, 0.9, 0.55]); }
  // windows, instanced
  const wins = [];
  [FLOOR.media, FLOOR.business, FLOOR.tech].forEach((fy, k) => { for (let i = 0; i < 10; i++) { const a = (i + k * 0.5) / 10 * Math.PI * 2; const rr = R_OUT + 0.34 - (fy + 2) * 0.016; wins.push([Math.sin(a) * rr, fy + 2.1, Math.cos(a) * rr, a, 0.85, 1.7]); } });
  // turrets and walls
  const TURRETS = [45, 135, 225, 315].map(d => d * DEG);
  const TR = 11.6;
  TURRETS.forEach((a, i) => {
    const x = Math.sin(a) * TR, z = Math.cos(a) * TR, h = 11 + (i % 2) * 1.6;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, h + 1, 24, 1, true), stoneOut); body.position.set(x, h / 2 - 1, z); castle.add(body);
    castle.add(cyl(2.42, 2.42, 0.22, trimMat, 24, x, h - 0.4, z));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.75, 5.2, 24, 1), roofMat); roof.position.set(x, h + 2.2, z); castle.add(roof);
    castle.add(rod(new THREE.Vector3(x, h + 4.6, z), new THREE.Vector3(x, h + 6.4, z), 0.04, trimMat));
    const fg = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.5, -0.32), new THREE.Vector2(0, -0.64)])); fg.translate(0, 0, 0);
    const flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: P.accent, emissive: new THREE.Color(P.accent), emissiveIntensity: 0.25, side: THREE.DoubleSide }));
    flag.position.set(x, h + 6.35, z); castle.add(flag);
    ticks.push(t => { flag.rotation.y = -0.6 + Math.sin(t * 1.3 + i) * 0.35; flag.scale.x = 1 + Math.sin(t * 2.1 + i) * 0.06; });
    for (let k = 0; k < 3; k++) { const wa = a + (k - 1) * 0.9 + Math.PI; wins.push([x + Math.sin(wa) * 2.28, h - 3.2 - k * 0.4, z + Math.cos(wa) * 2.28, wa, 0.55, 1.1]); }
    const b = TURRETS[(i + 1) % 4], nx = Math.sin(b) * TR, nz = Math.cos(b) * TR;
    const mx = (x + nx) / 2, mz = (z + nz) / 2, len = Math.hypot(nx - x, nz - z) - 4;
    const wall = box(len, 6.2, 1.3, stoneOut2, mx, 2.1, mz); wall.rotation.y = Math.atan2(nx - x, nz - z) + Math.PI / 2; castle.add(wall);
    const n = 9; for (let k = 0; k < n; k++) { const f = (k + 0.5) / n; merlons.push([lerp(x, nx, 0.17 + f * 0.66), 5.6, lerp(z, nz, 0.17 + f * 0.66), wall.rotation.y + Math.PI / 2, 0.75, 0.75, 1.3]); }
    if (i === 3) { // the front wall carries the gate
      const gate = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3.2), winOutMat); gate.position.set(mx, 0.9, mz + 0.67); castle.add(gate);
    }
  });
  {
    const mg = new THREE.BoxGeometry(1, 1, 1), mm = new THREE.InstancedMesh(mg, stoneOut2, merlons.length), o = new THREE.Object3D();
    merlons.forEach(([x, y, z, a, w, h, d], i) => { o.position.set(x, y, z); o.rotation.set(0, a, 0); o.scale.set(w, h, d); o.updateMatrix(); mm.setMatrixAt(i, o.matrix); });
    castle.add(mm);
    const wg = new THREE.PlaneGeometry(1, 1), wm = new THREE.InstancedMesh(wg, winOutMat, wins.length);
    wins.forEach(([x, y, z, a, w, h], i) => { o.position.set(x, y, z); o.rotation.set(0, a, 0); o.scale.set(w, h, 1); o.updateMatrix(); wm.setMatrixAt(i, o.matrix); });
    castle.add(wm);
  }

  /* ---------- the glass dome with its oculus ---------- */
  const env = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat));
  const envTex = env.fromScene(envScene, 0.02).texture;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xcdeaff, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.2, envMap: envTex, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  const brass = std(P.brass, { metalness: 0.85, roughness: 0.32, envMap: envTex, envMapIntensity: 0.8 });
  const OC = Math.asin(1.0 / DOME_R);
  const domeY = TOWER_TOP;
  { const d = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 48, 20, 0, Math.PI * 2, OC, Math.PI / 2 - OC), glass); d.position.y = domeY; d.renderOrder = 2; scene.add(d); }
  for (let i = 0; i < 12; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(DOME_R + 0.02, 0.05, 6, 28, Math.PI / 2 - OC), brass);
    rib.position.y = domeY; rib.rotation.y = i / 12 * Math.PI * 2; scene.add(rib);
  }
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 8, 40), brass); ring.rotation.x = Math.PI / 2; ring.position.y = domeY + Math.cos(OC) * DOME_R; scene.add(ring); }
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(DOME_R + 0.05, 0.12, 8, 64), brass); ring.rotation.x = Math.PI / 2; ring.position.y = domeY + 0.05; scene.add(ring); }
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(DOME_R * Math.cos(30 * DEG), 0.04, 6, 64), brass); ring.rotation.x = Math.PI / 2; ring.position.y = domeY + DOME_R * Math.sin(30 * DEG); scene.add(ring); }

  /* ---------- inside the tower ---------- */
  const interior = new THREE.Group(); scene.add(interior);
  const wallIn = std(P.stoneIn, { map: T.stoneIn, roughness: 0.95, side: THREE.BackSide });
  T.stoneIn.repeat.set(12, 6);
  { const w = new THREE.Mesh(new THREE.CylinderGeometry(R_IN, R_IN, TOWER_TOP, 56, 1, true), wallIn); w.position.y = TOWER_TOP / 2; interior.add(w); }
  const floorMat = std(P.wood, { map: T.planks, roughness: 0.75 });
  const underMat = std(P.woodDark, { roughness: 0.9 });
  { const c = new THREE.Mesh(new THREE.CircleGeometry(R_IN, 56), std('#9a8f84', { map: T.stoneIn, roughness: 0.9 })); c.rotation.x = -Math.PI / 2; interior.add(c); }
  [FLOOR.media, FLOOR.business, FLOOR.tech].forEach(y => {
    const f = new THREE.Mesh(new THREE.RingGeometry(WELL_R, R_IN, 56, 2), floorMat); f.rotation.x = -Math.PI / 2; f.position.y = y; interior.add(f);
    const u = new THREE.Mesh(new THREE.RingGeometry(WELL_R, R_IN, 56, 1), underMat); u.rotation.x = Math.PI / 2; u.position.y = y - 0.28; interior.add(u);
    const e = new THREE.Mesh(new THREE.CylinderGeometry(WELL_R, WELL_R, 0.28, 48, 1, true), underMat); e.position.y = y - 0.14; interior.add(e);
    // the brass railing around the light well
    const rail = new THREE.Mesh(new THREE.TorusGeometry(WELL_R + 0.04, 0.035, 8, 64), brass); rail.rotation.x = Math.PI / 2; rail.position.y = y + 0.95; interior.add(rail);
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 6), brass, 18), o = new THREE.Object3D();
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; o.position.set(Math.sin(a) * (WELL_R + 0.04), y + 0.475, Math.cos(a) * (WELL_R + 0.04)); o.updateMatrix(); posts.setMatrixAt(i, o.matrix); }
    interior.add(posts);
    // beams under each floor
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2; const bm = box(R_IN - WELL_R, 0.22, 0.2, underMat); bm.position.set(Math.sin(a) * (WELL_R + R_IN) / 2, y - 0.38, Math.cos(a) * (WELL_R + R_IN) / 2); bm.rotation.y = a + Math.PI / 2; interior.add(bm); }
  });
  { const c = new THREE.Mesh(new THREE.RingGeometry(DOME_R, R_IN, 56), underMat); c.rotation.x = Math.PI / 2; c.position.y = TOWER_TOP - 0.02; interior.add(c); }
  // inside windows: a blue-hour sky through mullioned arches
  {
    const m = new THREE.MeshBasicMaterial({ map: T.winIn, transparent: true, alphaTest: 0.5 });
    const list = [];
    [FLOOR.ground, FLOOR.media, FLOOR.business, FLOOR.tech].forEach((fy, k) => { for (let i = 0; i < 10; i++) { const a = (i + k * 0.5) / 10 * Math.PI * 2; list.push([a, fy + 2.1]); } });
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.85, 1.7), m, list.length), o = new THREE.Object3D();
    list.forEach(([a, y], i) => { o.position.set(Math.sin(a) * (R_IN - 0.02), y, Math.cos(a) * (R_IN - 0.02)); o.rotation.set(0, a + Math.PI, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    interior.add(im);
  }
  // the light falling down the well, and dust turning in it
  {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.9, TOWER_TOP + 3, 40, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { col: { value: new THREE.Color(0xfff0c8) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 wp = modelMatrix * vec4(position,1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vY = uv.y; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: 'uniform vec3 col; varying vec3 vN; varying vec3 vV; varying float vY; void main(){ float f = 1. - abs(dot(vN, vV)); float a = pow(f, 3.) * (0.25 + 0.75 * vY) * 0.16; gl_FragColor = vec4(col * a, a); }'
    }));
    shaft.position.y = (TOWER_TOP + 3) / 2 - 0.5; interior.add(shaft);
    const n = lowPower ? 160 : 360, pos = new Float32Array(n * 3), seed = new Float32Array(n), r = rng(17);
    for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 1.8; pos.set([Math.cos(a) * d, r() * TOWER_TOP, Math.sin(a) * d], i * 3); seed[i] = r(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(g, new THREE.PointsMaterial({ map: T.glow, color: 0xffe9b0, size: 0.06, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
    interior.add(dust);
    ticks.push((t, dt) => {
      for (let i = 0; i < n; i++) { let y = pos[i * 3 + 1] + dt * (0.05 + seed[i] * 0.08); if (y > TOWER_TOP) y -= TOWER_TOP; pos[i * 3 + 1] = y; pos[i * 3] += Math.sin(t * 0.3 + seed[i] * 40) * dt * 0.03; }
      g.attributes.position.needsUpdate = true;
    });
  }

  /* ---------- furniture kit ---------- */
  const woodMat = std(P.wood, { map: T.planks, roughness: 0.7 });
  const woodDark = std(P.woodDark, { roughness: 0.65 });
  const beige = std(P.beige, { roughness: 0.55 });
  const hatMat = std('#16213a', { roughness: 0.8, side: THREE.DoubleSide });
  const shadowMat = new THREE.MeshBasicMaterial({ map: T.shadow, transparent: true, depthWrite: false, opacity: 0.85 });
  function contact(w, d, x = 0, z = 0) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shadowMat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); return m; }
  function glow(color, size, x, y, z, op = 0.8) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending })); s.position.set(x, y, z); s.scale.setScalar(size); return s; }
  function table(w, d, h, mat = woodMat) {
    const g = new THREE.Group(); g.add(box(w, 0.07, d, mat, 0, h - 0.035, 0));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => g.add(cyl(0.035, 0.045, h - 0.07, woodDark, 8, sx * (w / 2 - 0.08), (h - 0.07) / 2, sz * (d / 2 - 0.08))));
    g.add(box(w - 0.2, 0.08, 0.03, woodDark, 0, h - 0.11, -d / 2 + 0.09));
    g.add(contact(w * 1.3, d * 1.5)); return g;
  }
  function hat() {
    const g = new THREE.Group();
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.17, 0.09, 3, 1, true), hatMat); brim.position.y = 0.05; g.add(brim);
    g.add(cyl(0.11, 0.12, 0.1, hatMat, 14, 0, 0.06, 0));
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 4, 3), trimMat); t.rotation.x = Math.PI / 2; t.position.y = 0.095; t.rotation.z = Math.PI / 6; g.add(t);
    return g;
  }
  function chair({ velvet = false, high = false } = {}) {
    const g = new THREE.Group(), sh = 0.48, bh = high ? 1.25 : 0.95;
    g.add(box(0.5, 0.06, 0.48, woodDark, 0, sh, 0));
    if (velvet) { const s = box(0.44, 0.07, 0.42, std(P.velvet, { roughness: 0.95 }), 0, sh + 0.06, 0.01); g.add(s); }
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => g.add(cyl(0.024, 0.02, sh, woodDark, 6, sx * 0.21, sh / 2, sz * 0.2)));
    [-1, 1].forEach(sx => g.add(cyl(0.028, 0.028, bh - sh, woodDark, 6, sx * 0.22, sh + (bh - sh) / 2, -0.21)));
    const crest = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 16, Math.PI), woodDark); crest.position.set(0, bh, -0.21); g.add(crest);
    if (velvet) { const back = new THREE.Mesh(new THREE.PlaneGeometry(0.38, bh - sh - 0.12), std('#ffffff', { map: velvetX(), roughness: 0.95, side: THREE.DoubleSide })); back.position.set(0, sh + (bh - sh) / 2 + 0.02, -0.2); g.add(back); }
    else for (let k = -1; k <= 1; k++) g.add(cyl(0.012, 0.012, bh - sh - 0.08, woodDark, 5, k * 0.09, sh + (bh - sh) / 2, -0.21));
    g.add(contact(0.85, 0.85)); return g;
  }
  function shelf(seed) {
    const g = new THREE.Group(), w = 1.5, h = 2.3, d = 0.38, r = rng(seed);
    g.add(box(w, 0.05, d, woodDark, 0, h, 0)); g.add(box(0.05, h, d, woodDark, -w / 2, h / 2, 0)); g.add(box(0.05, h, d, woodDark, w / 2, h / 2, 0)); g.add(box(w, h, 0.03, underMat, 0, h / 2, -d / 2));
    const COLS = ['#1d3a8a', '#e1cb93', '#6d2a22', '#24493a', '#14234d', '#b98a3a', '#3c4f6b'];
    const books = []; const o = new THREE.Object3D();
    for (let s = 0; s < 4; s++) {
      const y = 0.08 + s * 0.56; g.add(box(w, 0.04, d, woodDark, 0, y, 0));
      let x = -w / 2 + 0.06;
      while (x < w / 2 - 0.12) { const bw = 0.04 + r() * 0.05, bhh = 0.3 + r() * 0.16; if (r() < 0.08) { x += 0.12; continue; } books.push([x + bw / 2, y + 0.02 + bhh / 2, bw, bhh, COLS[Math.floor(r() * COLS.length)], r() < 0.1 ? 0.22 : 0]); x += bw + 0.005; }
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std('#ffffff', { roughness: 0.8 }), books.length); const c = new THREE.Color();
    books.forEach(([x, y, bw, bh, col, tilt], i) => { o.position.set(x, y, 0.02); o.rotation.set(0, 0, tilt); o.scale.set(bw, bh, 0.26); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.set(col)); });
    g.add(im); g.add(contact(w * 1.2, 0.9)); return g;
  }
  function banner(num, name, glyph) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2), std('#ffffff', { map: bannerTex(num, name, glyph), transparent: true, alphaTest: 0.5, roughness: 0.95, side: THREE.DoubleSide }));
    const g = new THREE.Group(); g.add(m); m.position.y = -1.1; g.add(rod(new THREE.Vector3(-0.66, 0, 0), new THREE.Vector3(0.66, 0, 0), 0.025, brass)); return g;
  }
  function sconce(parent, yaw, y) {
    const p = at(yaw, R_IN - 0.12, y); const g = new THREE.Group(); g.position.copy(p); g.rotation.y = yaw * DEG; parent.add(g);
    g.add(box(0.08, 0.3, 0.05, brass, 0, 0, 0)); g.add(cyl(0.05, 0.03, 0.08, brass, 10, 0, 0.12, 0.1));
    g.add(cyl(0.018, 0.018, 0.1, std('#f3ead6'), 8, 0, 0.21, 0.1));
    const s = glow(0xffc46b, 0.9, 0, 0.3, 0.1, 0.7); g.add(s);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a })); fl.scale.y = 2; fl.position.set(0, 0.29, 0.1); g.add(fl);
    const ph = Math.random() * 10; ticks.push(t => { const k = 0.85 + Math.sin(t * 9 + ph) * 0.06 + Math.sin(t * 23 + ph) * 0.04; s.material.opacity = 0.65 * k; });
  }
  function candle(parent, x, y, z, h = 0.16, light = false) {
    parent.add(cyl(0.03, 0.032, h, std('#f1e6cf', { roughness: 0.5 }), 10, x, y + h / 2, z));
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })); fl.scale.y = 2.2; fl.position.set(x, y + h + 0.04, z); parent.add(fl);
    const s = glow(0xffb84d, 0.55, x, y + h + 0.05, z, 0.8); parent.add(s);
    let L = null; if (light) { L = new THREE.PointLight(0xffb060, 2.4, 7, 1.6); L.position.set(x, y + h + 0.15, z); parent.add(L); }
    const ph = x * 13 + z * 7; ticks.push(t => { const k = 0.85 + Math.sin(t * 11 + ph) * 0.08 + Math.sin(t * 27 + ph) * 0.05; s.material.opacity = 0.75 * k; fl.scale.y = 2.2 * k; if (L) L.intensity = 2.4 * k; });
  }

  /* ---------- Tech floor: three CRTs ---------- */
  {
    const st = placeOnRing(new THREE.Group(), YAW.tech, 4.15, FLOOR.tech); interior.add(st);
    const desk = table(2.7, 1.0, 0.76, woodMat); st.add(desk);
    const screens = [];
    [-0.86, 0, 0.86].forEach((x, i) => {
      const g = new THREE.Group(); g.position.set(x, 0.76, -0.05); g.rotation.y = -x * 0.32; st.add(g);
      g.add(box(0.3, 0.05, 0.3, beige, 0, 0.025, 0));
      g.add(box(0.62, 0.52, 0.14, beige, 0, 0.32, 0.02));
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.33, 0.42, 4, 1), beige); back.rotation.set(Math.PI / 2, Math.PI / 4, 0); back.position.set(0, 0.31, -0.24); g.add(back);
      const sm = new THREE.MeshBasicMaterial({ map: screenTex(i), toneMapped: false });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.38), sm); s.position.set(0, 0.33, 0.095); g.add(s); screens.push(sm);
      g.add(box(0.06, 0.025, 0.01, std('#3dbb6a', { emissive: new THREE.Color('#3dff7a'), emissiveIntensity: 0.8 }), 0.22, 0.1, 0.095));
      g.add(glow(0x5dffaa, 1.4, 0, 0.33, 0.25, 0.18));
      if (i !== 2) { const k = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.03, 0.17), [beige, beige, std('#ffffff', { map: keysTex() }), beige, beige, beige]); k.position.set(0, 0.016, 0.34); k.rotation.x = 0.05; g.add(k); }
    });
    // flicker the phosphor a touch
    ticks.push(t => screens.forEach((m, i) => m.color.setScalar(0.92 + Math.sin(t * 50 + i * 3) * 0.03 + Math.sin(t * 0.7 + i) * 0.04)));
    // floppies, a lamp, a hat, a chair, cables
    [0, 1, 2].forEach(k => st.add(box(0.09, 0.008, 0.09, std(k === 1 ? '#1d3a8a' : '#1c1c22'), -1.15 + k * 0.01, 0.765 + k * 0.009, 0.3, 0)));
    { const lamp = new THREE.Group(); lamp.position.set(1.12, 0.76, 0.2); st.add(lamp);
      lamp.add(cyl(0.08, 0.09, 0.03, brass, 16, 0, 0.015, 0)); lamp.add(cyl(0.012, 0.012, 0.32, brass, 6, 0, 0.17, 0));
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 0.1, 16, 1, true), std('#1e5a3a', { side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2 })); shade.position.set(0, 0.36, 0); lamp.add(shade);
      lamp.add(glow(0xffcf7a, 0.7, 0, 0.3, 0, 0.6));
      const L = new THREE.PointLight(0xffc27a, 3.2, 8, 1.5); L.position.set(0, 0.32, 0.1); lamp.add(L); }
    { const h = hat(); h.position.set(-1.05, 0.76, 0.05); h.rotation.y = 0.6; st.add(h); }
    { const c = chair(); c.position.set(0.2, 0, 0.85); c.rotation.y = Math.PI + 0.35; st.add(c); }
    { const pts = [new THREE.Vector3(0, 0.6, -0.4), new THREE.Vector3(0.1, 0.25, -0.55), new THREE.Vector3(-0.2, 0.02, -0.5), new THREE.Vector3(-0.9, 0.02, -0.6)];
      st.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 5), std('#1a1a1a'))); }
    const sh1 = placeOnRing(shelf(1), YAW.tech + 48, R_IN - 0.45, FLOOR.tech); interior.add(sh1);
    const sh2 = placeOnRing(shelf(2), YAW.tech - 52, R_IN - 0.45, FLOOR.tech); interior.add(sh2);
    interior.add(placeOnRing(banner('TEAM 01', 'TECHNICAL', G.tech), YAW.tech, R_IN - 0.1, FLOOR.tech + 3.6));
    sconce(interior, YAW.tech + 24, FLOOR.tech + 2.2); sconce(interior, YAW.tech - 24, FLOOR.tech + 2.2);
  }

  /* ---------- Business floor: the treasure-map plan ---------- */
  {
    const st = placeOnRing(new THREE.Group(), YAW.business, 4.0, FLOOR.business); interior.add(st);
    st.add(table(2.4, 1.35, 0.8, woodMat));
    const pg = new THREE.PlaneGeometry(1.8, 1.12, 36, 4); const pa = pg.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), e = Math.max(0, Math.abs(x) - 0.72) / 0.18; pa.setZ(i, e * e * 0.05 + Math.sin(x * 3) * 0.006); }
    pg.computeVertexNormals();
    const ptex = parchmentTex();
    const parch = new THREE.Mesh(pg, std('#ffffff', { map: ptex, roughness: 0.9, emissive: new THREE.Color('#ffffff'), emissiveMap: ptex, emissiveIntensity: 0.12, side: THREE.DoubleSide }));
    parch.rotation.x = -Math.PI / 2; parch.position.set(0, 0.807, 0.05); parch.rotation.z = 0.04; st.add(parch);
    const scrollMat = std(P.parchment, { roughness: 0.85 });
    [[-0.95, 0.5, 0.3], [0.85, -0.45, -0.2]].forEach(([x, z, a]) => { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.6, 14), scrollMat); s.rotation.set(0, a, Math.PI / 2); s.position.set(x, 0.85, z); st.add(s); });
    candle(st, -1.0, 0.8, -0.45, 0.2, true); candle(st, -0.88, 0.8, -0.5, 0.12);
    // inkwell and quill
    st.add(cyl(0.05, 0.06, 0.07, std('#14213a', { roughness: 0.2, metalness: 0.3 }), 12, 0.95, 0.835, 0.4));
    { const q = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), std('#f2eee4', { roughness: 0.7 })); q.scale.set(0.03, 0.2, 0.008); q.position.set(0.98, 1.0, 0.36); q.rotation.set(0.2, 0, -0.35); st.add(q); }
    // brass compass and a stack of books
    { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 24), brass); c.position.set(0.6, 0.81, 0.48); st.add(c); }
    [['#6d2a22', 0.32], ['#1d3a8a', 0.28], ['#24493a', 0.3]].forEach(([c, w], k) => { const b = box(w, 0.05, 0.22, std(c), 0.95, 0.825 + k * 0.05, -0.35); b.rotation.y = k * 0.25; st.add(b); });
    { const h = hat(); h.position.set(-0.6, 0.8, 0.5); h.rotation.y = -0.4; st.add(h); }
    // a globe on a stand
    { const g = new THREE.Group(); g.position.set(1.55, 0, 0.35); st.add(g);
      g.add(cyl(0.18, 0.22, 0.05, woodDark, 16, 0, 0.025, 0)); g.add(cyl(0.025, 0.03, 0.7, woodDark, 8, 0, 0.38, 0));
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 20), std('#ffffff', { map: globeTex(), roughness: 0.5 })); gl.position.y = 0.98; gl.rotation.z = 0.4; g.add(gl);
      const mer = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.012, 6, 40), brass); mer.position.y = 0.98; mer.rotation.z = 0.4; g.add(mer);
      ticks.push((t, dt) => { gl.rotation.y += dt * 0.12; });
      g.add(contact(0.8, 0.8)); }
    { const c1 = chair(); c1.position.set(-0.3, 0, 0.95); c1.rotation.y = Math.PI - 0.2; st.add(c1); }
    interior.add(placeOnRing(shelf(3), YAW.business + 50, R_IN - 0.45, FLOOR.business));
    interior.add(placeOnRing(shelf(4), YAW.business - 50, R_IN - 0.45, FLOOR.business));
    interior.add(placeOnRing(banner('TEAM 02', 'BUSINESS', G.business), YAW.business, R_IN - 0.1, FLOOR.business + 3.6));
    sconce(interior, YAW.business + 24, FLOOR.business + 2.2); sconce(interior, YAW.business - 24, FLOOR.business + 2.2);
  }

  /* ---------- Media floor: a bellows camera on its tripod ---------- */
  {
    const st = placeOnRing(new THREE.Group(), YAW.media, 3.9, FLOOR.media); interior.add(st);
    const cam = new THREE.Group(); cam.position.set(-0.35, 0, 0.25); cam.rotation.y = -0.75; st.add(cam);
    const head = new THREE.Vector3(0, 1.22, 0);
    [0, 1, 2].forEach(k => { const a = k / 3 * Math.PI * 2 + 0.3; cam.add(rod(head, new THREE.Vector3(Math.sin(a) * 0.48, 0, Math.cos(a) * 0.48), 0.022, woodMat)); });
    cam.add(cyl(0.09, 0.07, 0.05, brass, 12, 0, 1.24, 0));
    cam.add(box(0.14, 0.03, 0.66, woodDark, 0, 1.28, 0.08));
    cam.add(box(0.4, 0.4, 0.07, woodMat, 0, 1.5, -0.2));
    cam.add(box(0.32, 0.27, 0.01, std('#d8dfd8', { roughness: 0.3, emissive: new THREE.Color('#9fb0a8'), emissiveIntensity: 0.15 }), 0, 1.5, -0.24));
    for (let k = 0; k < 9; k++) { const f = k / 8, s = lerp(0.36, 0.26, f); cam.add(box(s, s, 0.045, std(k % 2 ? P.leather : '#3a2820', { roughness: 0.9 }), 0, 1.5 - f * 0.03, -0.15 + f * 0.43)); }
    cam.add(box(0.3, 0.3, 0.06, woodMat, 0, 1.47, 0.31));
    { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.16, 20), brass); l.rotation.x = Math.PI / 2; l.position.set(0, 1.47, 0.42); cam.add(l);
      const gl = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), std('#0d1830', { roughness: 0.05, metalness: 0.5, envMap: envTex })); gl.position.set(0, 1.47, 0.501); cam.add(gl); }
    cam.add(contact(1.2, 1.2));
    // what it is pointed at: a stool, a hat, a painted sky backdrop
    { const stool = new THREE.Group(); stool.position.set(1.2, 0, -0.55); st.add(stool);
      stool.add(cyl(0.2, 0.2, 0.05, woodMat, 16, 0, 0.6, 0)); [0, 1, 2].forEach(k => { const a = k / 3 * Math.PI * 2; stool.add(rod(new THREE.Vector3(Math.sin(a) * 0.12, 0.6, Math.cos(a) * 0.12), new THREE.Vector3(Math.sin(a) * 0.22, 0, Math.cos(a) * 0.22), 0.018, woodDark)); });
      const h = hat(); h.position.y = 0.63; h.rotation.y = 0.9; stool.add(h); stool.add(contact(0.7, 0.7)); }
    { const bd = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.5), std('#ffffff', { map: backdropTex(), roughness: 0.95, emissive: new THREE.Color('#ffffff'), emissiveMap: null, emissiveIntensity: 0 }));
      bd.position.set(1.35, 1.3, -1.25); bd.rotation.y = -0.35; st.add(bd);
      st.add(rod(new THREE.Vector3(0.38, 0, -0.9), new THREE.Vector3(0.38, 2.2, -0.9), 0.025, woodDark)); st.add(rod(new THREE.Vector3(2.3, 0, -1.6), new THREE.Vector3(2.3, 2.2, -1.6), 0.025, woodDark));
      st.add(rod(new THREE.Vector3(0.38, 2.08, -0.9), new THREE.Vector3(2.3, 2.08, -1.6), 0.02, woodDark)); }
    // the studio umbrella light
    { const u = new THREE.Group(); u.position.set(-1.25, 0, -0.6); st.add(u);
      [0, 1, 2].forEach(k => { const a = k / 3 * Math.PI * 2; u.add(rod(new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35), 0.015, std('#222'))); });
      u.add(rod(new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(0, 1.9, 0), 0.016, std('#222')));
      const um = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.38, 12, 1, true), std('#e9eef3', { side: THREE.DoubleSide, roughness: 0.6, emissive: new THREE.Color('#fff4dc'), emissiveIntensity: 0.25 }));
      um.position.set(-0.05, 2.02, -0.08); um.rotation.set(-1.1, 0.0, 0.5); u.add(um);
      u.add(glow(0xfff2d6, 1.6, 0.1, 1.95, 0.12, 0.55));
      const L = new THREE.PointLight(0xfff0d8, 4.0, 9, 1.4); L.position.set(0.2, 1.9, 0.3); u.add(L); }
    { const crate = box(0.5, 0.35, 0.35, woodMat, 0.45, 0.175, 0.75); crate.rotation.y = 0.3; st.add(crate); st.add(contact(0.8, 0.6, 0.45, 0.75)); }
    interior.add(placeOnRing(shelf(5), YAW.media + 52, R_IN - 0.45, FLOOR.media));
    interior.add(placeOnRing(shelf(6), YAW.media - 48, R_IN - 0.45, FLOOR.media));
    interior.add(placeOnRing(banner('TEAM 03', 'MEDIA', G.media), YAW.media, R_IN - 0.1, FLOOR.media + 3.6));
    sconce(interior, YAW.media + 24, FLOOR.media + 2.2); sconce(interior, YAW.media - 24, FLOOR.media + 2.2);
  }

  /* ---------- Ground floor: three empty chairs in a pool of light ---------- */
  {
    const rug = new THREE.Mesh(new THREE.CircleGeometry(2.5, 64), std('#ffffff', { map: rugTex(), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.y = 0.01; interior.add(rug);
    [[-1.3, 0.25, 0.42], [0, -0.25, 0], [1.3, 0.25, -0.42]].forEach(([x, z, a]) => { const c = chair({ velvet: true, high: true }); c.position.set(x, 0.012, z); c.rotation.y = a; interior.add(c); });
    // a little pedestal behind, with the map and a candle
    { const p = new THREE.Group(); p.position.set(0, 0, -1.6); interior.add(p);
      p.add(cyl(0.38, 0.38, 0.05, woodMat, 24, 0, 0.8, 0)); p.add(cyl(0.06, 0.09, 0.78, woodDark, 10, 0, 0.4, 0)); p.add(cyl(0.25, 0.3, 0.04, woodDark, 16, 0, 0.02, 0));
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 14), std(P.parchment)); s.rotation.set(0, 0.5, Math.PI / 2); s.position.set(-0.05, 0.85, 0.08); p.add(s);
      candle(p, 0.18, 0.825, -0.08, 0.2, true); p.add(contact(1, 1)); }
    // the great door out to the world
    { const door = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 3.4), new THREE.MeshStandardMaterial({ map: T.winOut, transparent: true, alphaTest: 0.5, color: '#ffffff', emissive: new THREE.Color('#ffb85a'), emissiveMap: T.winOut, emissiveIntensity: 0.7 }));
      placeOnRing(door, YAW.ground, R_IN - 0.03, 1.7); interior.add(door); }
    interior.add(placeOnRing(banner('DSUC', 'CHỖ CỦA BẠN', G.x), YAW.ground + 26, R_IN - 0.1, 3.6));
    interior.add(placeOnRing(banner('DSUC', 'CHỖ CỦA BẠN', G.x), YAW.ground - 26, R_IN - 0.1, 3.6));
    interior.add(placeOnRing(shelf(7), YAW.ground + 62, R_IN - 0.45, 0));
    interior.add(placeOnRing(shelf(8), YAW.ground - 62, R_IN - 0.45, 0));
    sconce(interior, YAW.ground + 42, 2.2); sconce(interior, YAW.ground - 42, 2.2);
    const spot = new THREE.SpotLight(0xffeccc, 60, 22, 0.16, 0.7, 1.2); spot.position.set(0, 16, 0); spot.target.position.set(0, 0, 0); interior.add(spot, spot.target);
    const pool = glow(0xffe6b0, 6, 0, 0.05, 0, 0.18); pool.material.rotation = 0; interior.add(pool);
  }

  /* ---------- camera path ---------- */
  const N = KEYS.length;
  const posCurve = new THREE.CatmullRomCurve3(KEYS.map(k => new THREE.Vector3(...k.p)), false, 'centripetal', 0.5);
  const sc = (arr, u) => { // uniform Catmull-Rom on a scalar track
    const i = clamp(Math.floor(u), 0, N - 2), t = u - i;
    const p0 = arr[Math.max(i - 1, 0)], p1 = arr[i], p2 = arr[i + 1], p3 = arr[Math.min(i + 2, N - 1)];
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  const YAWS = KEYS.map(k => k.yaw), PITCH = KEYS.map(k => k.pitch), FOVS = KEYS.map(k => k.fov);
  let u = 0;                        // where we are along the path, in key index units
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  let aspectFix = 1;

  function pose(uu, t) {
    const p = posCurve.getPoint(clamp(uu / (N - 1), 0, 1));
    const rest = 1 - Math.min(1, Math.abs(uu - Math.round(uu)) * 4);   // breathe only when resting
    camera.position.set(p.x + Math.sin(t * 0.45) * 0.05 * rest, p.y + Math.sin(t * 0.62) * 0.04 * rest, p.z);
    camera.rotation.set((sc(PITCH, uu) + look.y * 1.2 + Math.sin(t * 0.3) * 0.25 * rest) * DEG, (sc(YAWS, uu) - look.x * 1.8) * DEG, 0);
    camera.fov = sc(FOVS, uu) * aspectFix; camera.updateProjectionMatrix();
    // outside to inside
    const k = smooth(2.6, 3.6, uu);
    hemi.color.lerpColors(LIGHT.out.hemiSky, LIGHT.in.hemiSky, k);
    hemi.groundColor.lerpColors(LIGHT.out.hemiGround, LIGHT.in.hemiGround, k);
    hemi.intensity = lerp(LIGHT.out.hemi, LIGHT.in.hemi, k); moon.intensity = lerp(LIGHT.out.moon, LIGHT.in.moon, k); dusk.intensity = lerp(LIGHT.out.dusk, LIGHT.in.dusk, k);
    scene.fog.color.lerpColors(FOG.out.c, FOG.in.c, k); scene.fog.near = lerp(FOG.out.n, FOG.in.n, k); scene.fog.far = lerp(FOG.out.f, FOG.in.f, k);
    exterior.visible = uu < 4.2;
    interior.visible = uu > 1.2;
  }

  /* ---------- sizing ---------- */
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    aspectFix = camera.aspect < 1.5 ? 1 + (1.5 - camera.aspect) * 0.35 : 1;    // narrower screens see a little wider
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);
  addEventListener('pointermove', e => { look.tx = (e.clientX / innerWidth - 0.5) * 2; look.ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

  /* ---------- the loop ---------- */
  const clock = new THREE.Clock();
  let running = false, raf = 0, tween = null, slowFrames = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    if (tween) {
      const k = clamp((performance.now() - tween.t0) / tween.dur, 0, 1);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      u = lerp(tween.from, tween.to, e);
      onProgress && onProgress(u);
      if (k >= 1) { const done = tween.done; tween = null; done(); }
    }
    look.x += (look.tx - look.x) * Math.min(1, dt * 2.5); look.y += (look.ty - look.y) * Math.min(1, dt * 2.5);
    ticks.forEach(f => f(t, dt));
    pose(u, t);
    renderer.render(scene, camera);
    // if frames run slow, lower the resolution once
    if (dt > 0.034) { if (++slowFrames > 40 && maxDpr > 1) { maxDpr = 1; renderer.setPixelRatio(1); resize(); } } else slowFrames = Math.max(0, slowFrames - 1);
  }
  function start() { if (running) return; running = true; clock.getDelta(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  function goTo(step, { duration } = {}) {
    const to = STOPK[clamp(step, 0, STOPK.length - 1)];
    if (tween) { tween.done(); tween = null; }
    return new Promise(done => {
      const span = Math.abs(to - u);
      const dur = duration ?? Math.min(4200, 1100 + span * 560);
      tween = { from: u, to, t0: performance.now(), dur, done };
      if (!running) { u = to; tween = null; onProgress && onProgress(u); done(); }
    });
  }
  function jump(step) { u = STOPK[clamp(step, 0, STOPK.length - 1)]; tween = null; onProgress && onProgress(u); if (!running) { pose(u, 0); renderer.render(scene, camera); } }
  // a still frame of any stop, as a JPEG data URL (used to make the fallback images)
  function still(step, w, h) {
    const keep = [canvas.style.width, canvas.style.height];
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; aspectFix = 1;
    look.x = look.y = 0; pose(STOPK[step], 0); renderer.render(scene, camera);
    const url = canvas.toDataURL('image/jpeg', 0.86);
    canvas.style.width = keep[0]; canvas.style.height = keep[1];
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, maxDpr)); resize();
    return url;
  }

  pose(0, 0); renderer.render(scene, camera);
  return { goTo, jump, start, stop, resize, still, get u() { return u; }, renderer };
}
