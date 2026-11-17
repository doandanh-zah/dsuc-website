/*
 * A sea of light points, in Three.js. Ported from the recruiting page (legacy/src/sea.js),
 * keeping only what this section shows: the swell, the haze above it and the drifting
 * free points. The chapter flight and the shapes the points gathered into are gone.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";

export type Sea = {
  start: () => void;
  stop: () => void;
  /** Stops rendering and frees every GPU resource, including the WebGL context. */
  dispose: () => void;
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/** World units the camera flies forward per second. */
const SPEED = 1.1;

export function createSea(canvas: HTMLCanvasElement, { small = false }: { small?: boolean } = {}): Sea {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("no webgl2");

  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x02040b, 1);
  let dprCap = small ? 1.5 : 1.75;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));

  const scene = new Scene();
  const camera = new PerspectiveCamera(52, 16 / 9, 0.1, 600);
  scene.add(camera);
  const r = rng(2026);

  const uni = {
    uTime: { value: 0 },
    uPx: { value: 1 },
    uCamZ: { value: 0 },
    uSwell: { value: 1 },
    uFade: { value: 1 },
    uFlow: { value: 0 },
  };

  const geometries: BufferGeometry[] = [];
  const materials: ShaderMaterial[] = [];
  const points = (geometry: BufferGeometry, vertexShader: string, fragmentShader: string) => {
    const material = new ShaderMaterial({
      uniforms: uni,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      vertexShader,
      fragmentShader,
    });
    geometries.push(geometry);
    materials.push(material);
    const p = new Points(geometry, material);
    p.frustumCulled = false;
    return p;
  };

  /* shared GLSL: the height of the sea at a world point */
  const SEA_GLSL = `
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
    float seaH(vec2 q, float t, float swell){
      float h = vnoise(q * 0.032 + vec2(t * 0.018, -t * 0.012)) * 5.0 + vnoise(q * 0.085 - vec2(0.0, t * 0.03)) * 1.6;
      h += sin(q.x * 0.05 + t * 0.32) * 0.9 + sin(q.y * 0.045 - t * 0.27 + q.x * 0.018) * 1.3;
      h *= swell;
      float side = min(abs(q.x) / 62.0, 1.6); h += side * side * 11.0;     // the sea rises at the edges, so we fly down a valley
      return h - 8.0;
    }`;

  const W = 190;
  const DEPTH = 190;

  /* ---------- the sea ---------- */
  {
    const NX = small ? 170 : 290;
    const NZ = small ? 160 : 260;
    const n = NX * NZ;
    const grid = new Float32Array(n * 2);
    const seed = new Float32Array(n);
    for (let i = 0; i < NX; i++)
      for (let j = 0; j < NZ; j++) {
        const k = i * NZ + j;
        grid[k * 2] = (i / (NX - 1) - 0.5) * W + (r() - 0.5) * 0.6;
        grid[k * 2 + 1] = -(j / NZ) * DEPTH + (r() - 0.5) * 0.6;
        seed[k] = r();
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3)); // unused, three wants it
    g.setAttribute("aGrid", new BufferAttribute(grid, 2));
    g.setAttribute("aSeed", new BufferAttribute(seed, 1));
    scene.add(
      points(
        g,
        `
        attribute vec2 aGrid; attribute float aSeed;
        uniform float uTime, uPx, uCamZ, uSwell, uFade;
        varying vec3 vC; varying float vA;
        ${SEA_GLSL}
        void main(){
          float z = uCamZ + 14.0 - mod(uCamZ + 14.0 - aGrid.y, ${DEPTH.toFixed(1)});
          vec2 q = vec2(aGrid.x, z);
          float h = seaH(q, uTime, uSwell);
          vec4 mv = modelViewMatrix * vec4(q.x, h, q.y, 1.0);
          float d = -mv.z;
          bool spark = aSeed > 0.986;
          float crest = smoothstep(-9.0, -2.0, h);
          vec3 deep = vec3(0.02, 0.06, 0.42), mid = vec3(0.08, 0.22, 1.0), top = vec3(0.55, 0.68, 1.0);
          vC = mix(deep, mid, crest) + top * pow(crest, 3.0) * 0.5;
          float tw = 0.6 + 0.4 * sin(uTime * (1.2 + aSeed * 4.0) + aSeed * 90.0);
          if (spark) vC = mix(vec3(0.8, 0.88, 1.0), vec3(0.98, 1.0, 0.55), step(0.9975, aSeed)) * (0.7 + 0.6 * tw);
          float s = spark ? 2.8 : 1.15 + aSeed * 0.5;
          gl_PointSize = clamp(s * uPx * 80.0 / d, 0.0, 5.5 * uPx);
          vA = smoothstep(${(DEPTH - 6).toFixed(1)}, 40.0, d) * mix(0.25, 1.0, smoothstep(4.0, 22.0, d)) * uFade;
          vA *= gl_PointSize < uPx ? gl_PointSize / uPx : 1.0;
          gl_Position = projectionMatrix * mv;
        }`,
        `
        varying vec3 vC; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, r); gl_FragColor = vec4(vC * a * vA, 1.0); }`,
      ),
    );
  }

  /* ---------- haze: big soft lights that hang over the swell ---------- */
  {
    const n = small ? 260 : 520;
    const grid = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      grid.set([(r() - 0.5) * W * 0.9, -r() * DEPTH, r()], i * 3);
      seed[i] = r();
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aGrid", new BufferAttribute(grid, 3));
    g.setAttribute("aSeed", new BufferAttribute(seed, 1));
    scene.add(
      points(
        g,
        `
        attribute vec3 aGrid; attribute float aSeed;
        uniform float uTime, uPx, uCamZ, uSwell, uFade;
        varying float vA; varying vec3 vC;
        ${SEA_GLSL}
        void main(){
          float z = uCamZ + 14.0 - mod(uCamZ + 14.0 - aGrid.y, ${DEPTH.toFixed(1)});
          vec2 q = vec2(aGrid.x, z);
          float h = seaH(q, uTime, uSwell) + 1.5 + aGrid.z * 3.0;
          vec4 mv = modelViewMatrix * vec4(q.x, h, q.y, 1.0);
          float d = -mv.z;
          gl_PointSize = min((26.0 + aSeed * 30.0) * uPx * 60.0 / d, 380.0 * uPx);
          vA = smoothstep(${(DEPTH - 10).toFixed(1)}, 50.0, d) * smoothstep(3.0, 16.0, d) * uFade * 0.11;
          vC = mix(vec3(0.1, 0.25, 1.0), vec3(0.3, 0.45, 1.0), aSeed);
          gl_Position = projectionMatrix * mv;
        }`,
        `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vC * a * a * vA, 1.0); }`,
      ),
    );
  }

  /* ---------- the free points: they ride with the camera and drift past ---------- */
  {
    const K = small ? 2600 : 5000;
    const dust = new Float32Array(K * 3);
    const seed = new Float32Array(K);
    for (let i = 0; i < K; i++) {
      dust.set([(r() - 0.5) * 100, -7 + Math.pow(r(), 1.4) * 32, r() * 96], i * 3);
      seed[i] = r();
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(dust, 3));
    g.setAttribute("aSeed", new BufferAttribute(seed, 1));
    camera.add(
      points(
        g,
        `
        attribute float aSeed;
        uniform float uTime, uPx, uFlow;
        varying vec3 vC; varying float vA;
        void main(){
          vec3 p = vec3(position.x, position.y, -3.0 - mod(position.z - uFlow, 96.0));
          p += vec3(sin(uTime * 0.3 + aSeed * 50.0), cos(uTime * 0.25 + aSeed * 70.0), 0.0) * 0.35;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          float tw = 0.7 + 0.3 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 60.0);
          float s = (0.8 + aSeed * 1.0) * 0.8 * tw;
          gl_PointSize = clamp(s * uPx * 105.0 / d, 0.0, 10.0 * uPx);
          vC = vec3(0.45, 0.58, 1.0);
          vA = smoothstep(0.5, 6.0, d) * smoothstep(130.0, 70.0, d) * 0.55;
          vA *= gl_PointSize < uPx ? gl_PointSize / uPx : 1.0;
          gl_Position = projectionMatrix * mv;
        }`,
        `
        varying vec3 vC; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); a *= a; gl_FragColor = vec4(vC * a * vA * 1.6, 1.0); }`,
      ),
    );
  }

  /* ---------- the flight: a slow glide forward, with a little sway ---------- */
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const target = new Vector3();
  function pose(t: number) {
    const z = -t * SPEED;
    const y = 9 + Math.sin(t * 0.05) * 1.2;
    camera.position.set(look.x * 1.6 + Math.sin(t * 0.19) * 0.6, y - look.y * 0.8 + Math.sin(t * 0.23) * 0.3, z);
    target.set(look.x * 3, y - 5, z - 34);
    camera.lookAt(target);
    uni.uCamZ.value = z;
    uni.uFlow.value = t * SPEED * 0.55;
    uni.uSwell.value = 1 + Math.sin(t * 0.07) * 0.12;
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.fov = aspect < 0.8 ? 72 : aspect < 1.3 ? 60 : 52;
    uni.uPx.value = renderer.getPixelRatio() * (h / 900);
    camera.updateProjectionMatrix();
  }

  const listeners = new AbortController();
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      look.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      look.ty = (e.clientY / window.innerHeight - 0.5) * 2;
    },
    { passive: true, signal: listeners.signal },
  );
  const resizeObserver = new ResizeObserver(() => {
    resize();
    if (!running) renderer.render(scene, camera);
  });

  let running = false;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  let slow = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t += dt;
    look.x += (look.tx - look.x) * Math.min(1, dt * 1.5);
    look.y += (look.ty - look.y) * Math.min(1, dt * 1.5);
    uni.uTime.value = t;
    pose(t);
    renderer.render(scene, camera);
    // Sustained slow frames: drop to 1x pixel ratio.
    if (dt > 0.034) {
      if (++slow > 50 && dprCap > 1) {
        dprCap = 1;
        renderer.setPixelRatio(1);
        resize();
      }
    } else slow = Math.max(0, slow - 1);
  }

  resize();
  pose(0);
  renderer.render(scene, camera);
  resizeObserver.observe(canvas);

  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      listeners.abort();
      resizeObserver.disconnect();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
