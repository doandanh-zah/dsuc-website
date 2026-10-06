/* DSUC hero: a galaxy drawn from light points, in Three.js.
   The camera dives one stage at a time. At each team stage a few thousand stars leave
   their orbit and gather into the team number behind the headline.
   Build: see README (esbuild bundles this with three into assets/galaxy.js). */
import {
  WebGLRenderer, Scene, PerspectiveCamera, BufferGeometry, BufferAttribute, Points,
  ShaderMaterial, AdditiveBlending, Vector3, Color, CatmullRomCurve3, Matrix4, Quaternion, SRGBColorSpace
} from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

/* brand colours, linear-ish for additive light */
const CORE = new Color('#ffe7b0'), WARM = new Color('#e8d3a0'), ARM = new Color('#7fb2ff'),
  DEEP = new Color('#5470ff'), EDGE = new Color('#4a9ad8'), ACCENT = new Color('#f9fe4d'), WHITE = new Color('#eef3ff');

/* ---------------- the dive: one key per stage, with waypoints between ---------------- */
// [position], [look target], fov
const KEYS = [
  { p: [-28, 46, 62], l: [-14, -6, 0], f: 50 },     // 0 the whole galaxy
  { p: [6, 24, 50], l: [-2, 0, 0], f: 50 },        // 1 diving toward the disk
  { p: [34, 4, 28], l: [8, 13, -6], f: 54 },        // 2 Technical
  { p: [26, 3.5, -20], l: [-4, 13.5, -18], f: 54 },     // 3 Business
  { p: [-22, 4, -26], l: [-18, 14, 4], f: 54 },     // 4 Media
  { p: [-6, 10, -46], l: [28, 25, 30], f: 50 },     // 5 through the far side, into the quiet
];
const GLYPH = [null, null, '01', '02', '03', null];

export async function createGalaxy(canvas, { onProgress, small = false, reduced = false } = {}) {
  try { await document.fonts.load('600 300px "Chakra Petch"'); } catch {}
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no webgl2');
  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x03080f, 1);
  let dprCap = small ? 1.5 : 1.75;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));

  const scene = new Scene();
  const camera = new PerspectiveCamera(46, 16 / 9, 0.1, 2000);

  /* ---------- stars of the galaxy ---------- */
  const R = 64, ARMS = 3;
  const N = small ? 42000 : 95000;
  const GN = small ? 2600 : 5200;                    // stars per glyph
  const pos = new Float32Array(N * 3), tgt = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const size = new Float32Array(N), grp = new Float32Array(N), seed = new Float32Array(N);
  const r = rng(2026), c = new Color();
  for (let i = 0; i < N; i++) {
    let x, y, z, d;
    const u = r();
    if (u < 0.16) {                                   // the bulge
      d = Math.abs(gauss(r)) * 5.5;
      const a = r() * Math.PI * 2, b = Math.acos(2 * r() - 1);
      x = Math.sin(b) * Math.cos(a) * d; z = Math.sin(b) * Math.sin(a) * d; y = Math.cos(b) * d * 0.55;
    } else {                                          // the arms
      d = Math.pow(r(), 1.35) * R + 2;
      const arm = (i % ARMS) / ARMS * Math.PI * 2;
      const a = arm + d * 0.1 + gauss(r) * (0.1 + 0.2 * (1 - d / R)) * (u > 0.88 ? 3.2 : 1);
      const spread = Math.pow(r(), 2) * (1.5 + d * 0.09);
      x = Math.cos(a) * d + gauss(r) * spread; z = Math.sin(a) * d + gauss(r) * spread;
      y = gauss(r) * (0.5 + 2.2 * Math.exp(-d / 10)) * 0.6;
    }
    pos.set([x, y, z], i * 3);
    const t = clamp(Math.hypot(x, z) / R, 0, 1);
    if (t < 0.12) c.copy(CORE).lerp(WARM, t / 0.12);
    else if (t < 0.45) c.copy(WARM).lerp(ARM, (t - 0.12) / 0.33);
    else c.copy(ARM).lerp(t < 0.8 ? DEEP : EDGE, (t - 0.45) / 0.55);
    const k = r();
    if (k > 0.985) c.copy(WHITE); else if (k > 0.978) c.copy(ACCENT);
    const dim = (0.75 + r() * 0.5) * 1.35;
    col.set([c.r * dim, c.g * dim, c.b * dim], i * 3);
    size[i] = k > 0.985 ? 3 + r() * 3 : 0.9 + Math.pow(r(), 3) * 3;
    seed[i] = r();
    grp[i] = -1;
  }

  /* ---------- glyphs: sample the team numbers from a canvas ---------- */
  const keyPose = KEYS.map(k => { const m = new Matrix4().lookAt(new Vector3(...k.p), new Vector3(...k.l), new Vector3(0, 1, 0)); return new Quaternion().setFromRotationMatrix(m); });
  function samplesFor(text) {
    const cw = 900, ch = 460, cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 400px "Chakra Petch", sans-serif'; g.fillText(text, cw / 2, ch / 2 + 10);
    const data = g.getImageData(0, 0, cw, ch).data, pts = [];
    for (let y = 0; y < ch; y += 3) for (let x = 0; x < cw; x += 3) if (data[(y * cw + x) * 4 + 3] > 140) pts.push([(x - cw / 2) / ch, -(y - ch / 2) / ch]);
    return pts;
  }
  let gi = 0;
  const pool = []; for (let i = 0; i < N; i++) pool.push(i);
  for (let i = N - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  GLYPH.forEach((text, s) => {
    if (!text) return;
    const pts = samplesFor(text), k = KEYS[s];
    const eye = new Vector3(...k.p), dir = new Vector3(...k.l).sub(eye).normalize();
    const D = 30, H = 2 * D * Math.tan(k.f * Math.PI / 360) * 0.4;     // glyph height in world units
    const centre = eye.clone().addScaledVector(dir, D).add(new Vector3(0, H * 0.4, 0).applyQuaternion(keyPose[s]));
    for (let n = 0; n < GN; n++) {
      const idx = pool[gi++], p = pts[Math.floor(r() * pts.length)];
      const v = new Vector3(p[0] * H + (r() - 0.5) * 0.12, p[1] * H + (r() - 0.5) * 0.12, (r() - 0.5) * 1.6).applyQuaternion(keyPose[s]).add(centre);
      tgt.set([v.x, v.y, v.z], idx * 3); grp[idx] = s;
      size[idx] = Math.max(size[idx], 1.1);
    }
  });

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('aTarget', new BufferAttribute(tgt, 3));
  geo.setAttribute('aColor', new BufferAttribute(col, 3));
  geo.setAttribute('aSize', new BufferAttribute(size, 1));
  geo.setAttribute('aGroup', new BufferAttribute(grp, 1));
  geo.setAttribute('aSeed', new BufferAttribute(seed, 1));
  const uni = {
    uTime: { value: 0 }, uPx: { value: 1 }, uMorph: { value: [0, 0, 0, 0, 0, 0] }, uSpin: { value: reduced ? 0 : 1 }
  };
  const starMat = new ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      attribute vec3 aTarget; attribute vec3 aColor; attribute float aSize; attribute float aGroup; attribute float aSeed;
      uniform float uTime; uniform float uPx; uniform float uMorph[6]; uniform float uSpin;
      varying vec3 vColor; varying float vAlpha;
      void main(){
        float r = length(position.xz);
        float ang = uTime * uSpin * 0.035 / (0.35 + r / 40.0);
        float cs = cos(ang), sn = sin(ang);
        vec3 p = vec3(position.x * cs - position.z * sn, position.y, position.x * sn + position.z * cs);
        float m = 0.0;
        if (aGroup >= 0.0) { float raw = uMorph[int(aGroup)]; m = smoothstep(aSeed * 0.45, aSeed * 0.45 + 0.55, raw); }
        vec3 t = aTarget + vec3(sin(uTime * 0.7 + aSeed * 40.0), cos(uTime * 0.9 + aSeed * 30.0), 0.0) * 0.05;
        // the trip from orbit to glyph arcs a little, so it reads as a flock and not a slide
        vec3 q = mix(p, t, m) + vec3(0.0, sin(m * 3.14159) * (aSeed - 0.5) * 6.0, 0.0);
        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        float tw = 0.75 + 0.25 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 60.0);
        float s = aSize * tw * (1.0 + m * 0.6);
        gl_PointSize = clamp(s * uPx * 110.0 / -mv.z, 0.0, 16.0 * uPx);
        float near = smoothstep(0.6, 4.0, -mv.z) * mix(0.45, 1.0, smoothstep(8.0, 34.0, -mv.z) + m);
        vAlpha = near * (gl_PointSize < uPx ? gl_PointSize / uPx : 1.0);
        vColor = mix(aColor, vec3(1.0, 0.93, 0.78), m * 0.6) * (1.0 - m * 0.25);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vAlpha;
      void main(){
        vec2 d = gl_PointCoord - 0.5; float r = length(d);
        float a = smoothstep(0.5, 0.0, r); a = a * a * (0.6 + 0.4 * smoothstep(0.18, 0.0, r));
        gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
      }`
  });
  scene.add(new Points(geo, starMat));

  /* ---------- haze: a few thousand large soft points along the arms ---------- */
  {
    const n = small ? 1400 : 2800, hp = new Float32Array(n * 3), hc = new Float32Array(n * 3), hs = new Float32Array(n);
    const hr = rng(7);
    for (let i = 0; i < n; i++) {
      const d = Math.pow(hr(), 1.1) * R * 0.95 + 1, arm = (i % ARMS) / ARMS * Math.PI * 2, a = arm + d * 0.1 + gauss(hr) * 0.14;
      hp.set([Math.cos(a) * d + gauss(hr) * 2.5, gauss(hr) * 0.8, Math.sin(a) * d + gauss(hr) * 2.5], i * 3);
      const t = d / R; c.copy(t < 0.2 ? WARM : t < 0.55 ? DEEP : EDGE).lerp(ARM, hr() * 0.4);
      const k = (t < 0.2 ? 0.11 : 0.075) * (0.5 + hr());
      hc.set([c.r * k, c.g * k, c.b * k], i * 3); hs[i] = 18 + hr() * 30;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(hp, 3)); g.setAttribute('aColor', new BufferAttribute(hc, 3)); g.setAttribute('aSize', new BufferAttribute(hs, 1));
    const m = new ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uTime; uniform float uPx; uniform float uSpin; varying vec3 vColor; varying float vA;
        void main(){ float r = length(position.xz); float ang = uTime * uSpin * 0.035 / (0.35 + r / 40.0); float cs = cos(ang), sn = sin(ang);
          vec3 p = vec3(position.x * cs - position.z * sn, position.y, position.x * sn + position.z * cs);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(aSize * uPx * 60.0 / -mv.z, 420.0 * uPx);
          vA = smoothstep(2.0, 14.0, -mv.z); vColor = aColor; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vColor; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vColor * a * a * vA, 1.0); }`
    });
    scene.add(new Points(g, m));
  }

  /* ---------- far stars all around ---------- */
  {
    const n = small ? 2500 : 5000, p = new Float32Array(n * 3), cc = new Float32Array(n * 3), s = new Float32Array(n), q = rng(99);
    for (let i = 0; i < n; i++) {
      const a = q() * Math.PI * 2, b = Math.acos(2 * q() - 1), d = 420 + q() * 300;
      p.set([Math.sin(b) * Math.cos(a) * d, Math.cos(b) * d, Math.sin(b) * Math.sin(a) * d], i * 3);
      const k = 0.35 + q() * 0.5; cc.set([k * 0.85, k * 0.9, k], i * 3); s[i] = 3 + q() * 6;
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('aColor', new BufferAttribute(cc, 3)); g.setAttribute('aSize', new BufferAttribute(s, 1));
    const m = new ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uPx; varying vec3 vColor; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(aSize * uPx * 60.0 / -mv.z, 1.0 * uPx); vColor = aColor; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vColor; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vColor * smoothstep(0.5, 0.0, r), 1.0); }`
    });
    scene.add(new Points(g, m));
  }

  /* ---------- the camera path ---------- */
  const NK = KEYS.length;
  const pc = new CatmullRomCurve3(KEYS.map(k => new Vector3(...k.p)), false, 'centripetal');
  const lc = new CatmullRomCurve3(KEYS.map(k => new Vector3(...k.l)), false, 'centripetal');
  let u = 0, tween = null, look = { x: 0, y: 0, tx: 0, ty: 0 }, aspectBoost = 1, kick = 0;
  const _p = new Vector3(), _l = new Vector3(), _side = new Vector3(), _up = new Vector3(0, 1, 0);

  function pose(t) {
    const f = clamp(u / (NK - 1), 0, 1);
    pc.getPoint(f, _p); lc.getPoint(f, _l);
    const i = Math.min(Math.floor(u), NK - 2), w = u - i;
    // drift and pointer parallax, sideways to the view
    _side.subVectors(_l, _p).cross(_up).normalize();
    _p.addScaledVector(_side, look.x * 1.2 + Math.sin(t * 0.21) * 0.5).addScaledVector(_up, -look.y * 0.8 + Math.sin(t * 0.17) * 0.35);
    camera.position.copy(_p); camera.lookAt(_l);
    camera.fov = (lerp(KEYS[i].f, KEYS[i + 1].f, w) + kick * 14) * aspectBoost;
    camera.updateProjectionMatrix();
    // each team's glyph gathers as we arrive and scatters as we leave
    const m = uni.uMorph.value;
    for (let s = 0; s < NK; s++) m[s] = GLYPH[s] ? clamp(1 - Math.abs(u - s) * 1.6, 0, 1) : 0;
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    aspectBoost = camera.aspect < 1 ? 1.45 : camera.aspect < 1.4 ? 1.15 : 1;
    uni.uPx.value = renderer.getPixelRatio() * (h / 900);
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);
  addEventListener('pointermove', e => { look.tx = (e.clientX / innerWidth - 0.5) * 2; look.ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

  let running = false, raf = 0, last = performance.now(), t = 0, slow = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1); last = now; t += dt;
    if (tween) {
      const k = clamp((now - tween.t0) / tween.dur, 0, 1);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      u = lerp(tween.from, tween.to, e); kick = Math.sin(k * Math.PI) * Math.min(1, Math.abs(tween.to - tween.from));
      onProgress && onProgress(u);
      if (k >= 1) { kick = 0; const d = tween.done; tween = null; d(); }
    }
    look.x += (look.tx - look.x) * Math.min(1, dt * 2); look.y += (look.ty - look.y) * Math.min(1, dt * 2);
    uni.uTime.value = t;
    pose(t);
    renderer.render(scene, camera);
    if (dt > 0.03) { if (++slow > 45 && dprCap > 1) { dprCap = 1; renderer.setPixelRatio(1); resize(); } } else slow = Math.max(0, slow - 1);
  }
  function start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  function goTo(step) {
    step = clamp(step, 0, NK - 1);
    if (tween) { tween.done(); tween = null; }
    return new Promise(done => {
      const span = Math.abs(step - u);
      if (reduced || !running) { u = step; onProgress && onProgress(u); pose(t); renderer.render(scene, camera); done(); return; }
      tween = { from: u, to: step, t0: performance.now(), dur: Math.min(3600, 1500 + span * 900), done };
    });
  }
  pose(0); renderer.render(scene, camera);
  return { goTo, start, stop, resize, get u() { return u; } };
}
