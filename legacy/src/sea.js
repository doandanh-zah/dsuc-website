/* DSUC: a sea of light points, in Three.js.
   The whole page is one flight over the sea off Da Nang. Every point is a person.
   The camera moves forward as you scroll; at each chapter some of the points leave the
   swell and gather into a shape behind the words (a team number, the map, the last ring).
   Build: see README (esbuild bundles this with three into assets/sea.js). */
import {
  WebGLRenderer, Scene, PerspectiveCamera, BufferGeometry, BufferAttribute, Points,
  ShaderMaterial, AdditiveBlending, Vector3, SRGBColorSpace
} from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

/* chapters, in order. Each one may own a shape the free points gather into. */
export const CHAPTERS = 9;
const SHAPE_AT = [-1, -1, 0, 1, 2, 3, -1, 5, 6];  // chapter -> shape index (chapter 6 shows real photos instead)
const STEP = 46;                                    // world units flown per chapter

/* the map of Viet Nam, the same outline as the old page (viewBox 640 x 700), with both archipelagos */
const VN_LAND = 'M239,87L237.1,87.4L232.3,87.5L228.3,91.3L225.4,92.9L221.1,94.2L216.4,96.3L215.1,100.1L214.9,102.8L214.2,105.9L206.6,110.3L204.4,109.8L203,108.2L200.8,108.5L199.2,109.3L197.5,109.3L195.5,110.2L192.9,109.9L190.4,108.5L189,108.2L187.3,108.1L187,109.8L189.4,116.2L190.1,119.2L182.1,127.8L182.9,133.5L180.8,137.7L175.9,141.2L166.7,150.1L162.5,150.3L159.3,152.3L152.6,166.9L152.4,172L151.4,175.6L151.7,179.1L148.7,186L145.5,189L144.9,192.8L149.3,200.6L149.8,201.9L152.3,206.1L153.6,209.1L155.6,212L162.6,219.8L165.8,222.1L169.6,223.8L176.5,230.7L179.9,235.2L178.3,238.2L179.2,244.6L174.2,242.7L174.9,243.5L180.6,247L189.4,259.3L197.1,265.3L204.8,272.3L207.3,278.8L214.2,283.2L222,289.5L221.7,290.8L223.7,292.6L229,295.9L232.2,299.4L233.3,302.7L235.2,303.2L237.5,302.5L239.7,302.2L241.1,302.4L243.6,306.1L246.7,309.4L248.3,312.3L249.6,312L250.6,312.4L250.9,314.9L251.5,316.6L255.8,321.4L257.8,326L263.2,333.4L266.9,337.6L269.8,340L272.8,342L276,350.3L277.6,357.7L280.9,365.9L283.5,369.5L283.5,376.4L285.5,383.4L287.6,388.1L288.4,392.9L288.9,395.3L289.8,397.1L292.1,405.4L291.5,409.1L289.9,405.4L290.1,416.4L291.5,422.2L290.8,429.3L292.4,431.9L295.1,439.9L297,442.8L296.9,452.7L297.9,457.6L295.3,454.7L293.4,451.3L290.9,453.1L288.8,455.7L292.2,466.3L288.2,465.3L288.6,479.5L290.2,482.9L290.4,484.4L289.9,486.4L288.8,484.3L288.6,482.1L287.9,482.6L288.1,483.7L286.6,486.2L286.3,489.4L287.6,492L287.9,494L286.9,496.5L285.3,499.2L281.6,499.5L280.7,504.7L279.4,510.2L272.8,511L268.1,515.9L262,517.7L256.7,522.5L250.9,526.9L247,527.5L243.9,528.4L240.1,535.8L233.8,536.7L222.5,542.7L218.8,545.5L215.3,546.7L210.5,549.2L209.4,548.3L207.7,546.1L203.5,545L201.4,542.7L200.8,539.5L200.2,538.3L199.4,540.1L198.6,547.4L197.9,549.1L196.1,549.8L192.5,547.7L189.1,543.4L184.2,546.4L185.7,546.8L188,546.5L189.7,547.3L191.2,550.1L191,551.7L190.3,553.5L185.7,553.8L179.6,553.1L178.6,553.3L184.1,556.2L189.1,557.7L191.4,559.5L191.4,560.9L188.6,563.2L186.4,566.1L186.3,567.9L186.3,569.9L183.8,571.6L182.2,571.2L177.9,568.3L165.5,556.5L167.4,559.8L180.4,573.2L182.5,577.6L182.9,580.7L181.5,582.2L179.3,584.1L175.2,584.2L168.1,579.3L157,567.3L153.3,565.8L164.5,579.3L166.4,582.7L168.3,586.5L167.7,588.7L166.7,590.9L140,603.5L136,608.9L132.8,615.7L127.7,619.3L124.6,622.8L115.7,624.7L110.8,624.1L115.8,617.9L112.7,615.6L112.5,599.6L113.8,582.2L116.1,573.4L119.4,571.2L123.8,569.9L123.8,568.1L123.3,565.9L121.2,562.9L118.6,561.6L115,561L112.1,557.3L109.9,557.5L106.5,558.7L104.5,557.1L103.7,554.6L100.6,551.6L97.1,548.6L98.7,548.2L100.6,546.5L102.6,544.3L107.6,544L112.7,544.1L114,543.5L116,541.2L119.3,538.2L121.9,536.6L122.5,535.2L121.5,532.1L120.9,528.9L121.9,527.8L126.4,528.4L131.4,529.9L132.5,530.6L135.4,526.6L136.3,526.2L138.2,526.2L143.1,525.5L148,524.4L150.3,524.6L152.4,527.3L154.1,529.9L155,530L157.5,528.9L159.6,530.3L163.9,532.6L166.5,532.7L165.2,527.4L166.7,523.7L166.4,522.6L163.9,520.9L155.7,514L154.3,511.9L154.4,508.6L154.1,503.9L153.4,500.9L153.6,499.2L154,497.7L155.6,497.2L157,497L158.2,495.8L160.2,492.6L164.1,492.9L169.6,494.7L173.6,495.8L176,495.6L176.5,495.1L176.5,493.5L176.8,486.2L176.6,484.7L179.9,484L185.3,483.9L188,483.4L190.6,480.4L197.2,479.3L202.1,475.3L206.4,471L208.4,469.9L211.2,469.2L213.2,469.3L215.8,471.7L217.8,470.3L220.2,467.4L221.5,464.6L222.3,460.1L221.7,453.2L220.5,447.8L219.2,443.7L218.9,439.7L221.8,431.6L224.3,422.8L223.7,419.2L221.1,413.7L218.5,407L215.6,399.7L214.5,398.6L213.8,396.5L213.2,394.1L214.5,386.6L214.6,384L217.9,380.6L219.7,376.6L221.4,372.3L220.8,370L220.5,365.4L221,363.1L220.2,361.2L219.2,358.6L219.8,356.8L222.3,355.4L223.6,352.9L225.3,349.8L226.1,347.2L224.9,344.8L222.5,341.5L218.4,338.3L213.6,334.4L211.2,332L209.3,329.5L207.6,326.6L206.7,324.4L207.6,322.9L214.5,319.4L215.6,318.2L216.4,316.2L215.9,314.4L214.1,313.4L211.9,312.6L208.7,310.5L202.8,304.5L200.1,303.2L197.2,301.4L195.8,299.6L194,294.7L193.3,294.3L191.7,295.7L189.6,297.3L187.8,297L186.3,295.7L185.5,293.8L183.8,291.2L181.8,289.1L181.4,282L181.1,279.7L180.1,276.5L178.6,275.3L177,274.4L173.3,268.6L170.9,265.6L160.2,257.3L158.9,255.9L156.2,252.6L151.1,247.8L147.7,243.9L145.1,239.8L143.9,236.4L143.5,233.6L140.8,229.7L138.3,226.6L136,225.5L133.4,225L131,223.2L126.5,218.9L124.6,216.1L123.5,214.2L123.5,212.3L124.5,209.1L125.8,207.3L125.9,205.9L124.6,204.7L119.7,202.6L108.6,199.5L104.5,197.2L100.7,194.1L97.8,192L84.3,183.2L80.3,181.8L76.7,180.2L75.7,178.7L75.8,177.2L77.2,176.1L81.1,173.8L82.6,171.3L82,167.9L80.6,164.4L81.3,163.3L82.6,163.1L85,163L90.4,162.9L101.9,166L103.5,165.6L109.8,160L112.1,156.6L112.7,153.8L113.8,152L117.1,149L117.1,146.3L115.6,142.7L114,141.3L112.5,140.8L107.9,141.2L107.1,140.4L106.5,137.7L106.2,136.1L104.8,134.2L99.9,132.5L95.7,132.1L94.7,131.4L96.3,129.6L99.1,127.8L101.3,126.7L103,124.8L103.3,122.8L101.2,121.1L98.4,119.2L94,115.6L87.8,111.7L84,110.4L82.1,110.6L75.2,113.9L71.6,116.1L68.6,120L65.4,120.8L62.1,119.1L58.5,117.3L48.4,114.8L44.1,112.7L35.3,99.7L34,97.1L34.9,94.1L35.5,89.8L36.4,87.1L37.9,84.4L38.4,82.1L37.9,79.8L36.6,78.5L35.1,78.1L33.8,77.6L32.6,74.6L31.9,75L30.9,78.7L29.6,80L27.9,80.6L26.4,80L25.7,78.6L25.3,76.1L24.4,72.7L23.2,70.6L19.5,68.3L17.8,65.4L12,59.2L7.3,54.7L5.1,50.8L7,49.3L9.4,47.2L12.2,43.8L15,39.7L16.2,37.1L17.1,36L18.8,35.3L20.7,35.8L24,37.4L28.9,39.6L33.2,42.1L34.9,44.7L37.4,47.2L39.2,47.9L40.2,47.7L43,45.9L45.4,44L45.6,41.9L47.7,40L50.6,36.9L52,34.7L53.1,34.5L54.2,35.2L58.8,41.7L59.7,42.1L61,41.1L62.8,36L64.9,34L65.4,34.5L76.5,44.2L77.7,44.1L78.8,43.6L79.7,42.2L80.6,38.9L82.1,35.2L85.7,33.3L88.5,32.9L89.5,34.6L91.9,36.9L94.8,37.3L101,33.1L103.2,32.4L105.3,32.5L107.5,32.4L109.6,30.8L111.8,28.7L112.5,24.5L113.1,20.8L114.5,19.3L116.4,18.3L119.9,16.9L127.5,13.3L129.5,11.6L131,10.6L134,12.1L137.6,15.2L139.7,17.4L141.2,19.9L141.9,22L147.7,23.7L151.3,26.2L153.7,28.2L156.2,28.1L158.5,27.6L160.1,26L162.8,26L166,26.2L167.4,26.8L170,30.4L171.1,30.9L173.6,30.6L178.1,29.4L181.7,28.7L185,30.2L191.2,34.2L189.4,37L188.1,40L185.4,42.2L183.2,42.7L182.1,45.7L181.5,50.1L182.1,52.4L183.7,53.1L185.4,54.5L186.1,56.5L186.4,60.9L186.3,65.8L186.5,67.5L187.8,67.2L189.1,66.5L191.7,67.3L195,68.6L197.1,69.9L198.8,69.7L200.2,71L200.8,73.5L202.5,75.1L207.1,78.4L210.9,78.6L214.1,82.8L217.4,81.5L218.8,83.3L225.6,82.6L230.3,80.9L232.1,81.3L236.4,84.9L239,87Z';
const VN_ISLANDS = [[368, 295.4], [384, 297.4], [412, 289.1], [400, 276.6], [390, 324.5], [422, 276.6], [380, 314.1], [428, 314.1], [360, 324.5],
  [493.2, 550], [494.4, 521.7], [491.2, 527.5], [474, 565.8], [506, 560.8], [520, 540.8], [396.8, 622.3], [436, 607.4], [452, 636.5], [484, 590.7], [540, 557.4], [476, 613.6], [512, 507.5], [560, 528.3], [412, 611.5]];
const VN_CITIES = [[248.8, 314.1], [154, 106.9], [188, 533.3]];   // Da Nang, Ha Noi, TP.HCM: where DSUC goes most

/* pixel samples of a shape, normalised so the shape is 1 unit tall, centred */
function sampleCanvas(w, h, draw, step = 3) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; draw(g);
  const data = g.getImageData(0, 0, w, h).data, pts = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 128) pts.push([x, y]);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = 1 / Math.max(1, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const tf = (x, y) => [(x - cx) * s, -(y - cy) * s];
  const out = pts.map(([x, y]) => tf(x, y)); out.tf = tf;
  return out;
}

export async function createSea(canvas, { tick, small = false } = {}) {
  try { await document.fonts.load('500 300px "Be Vietnam Pro"'); } catch {}
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no webgl2');
  const renderer = new WebGLRenderer({ canvas, context: gl, antialias: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x02040b, 1);
  let dprCap = small ? 1.5 : 1.75;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));

  const scene = new Scene();
  const camera = new PerspectiveCamera(52, 16 / 9, 0.1, 600);
  scene.add(camera);
  const r = rng(2026);

  const uni = {
    uTime: { value: 0 }, uPx: { value: 1 }, uCamZ: { value: 0 }, uSwell: { value: 1 }, uFade: { value: 1 },
    uMorph: { value: new Array(7).fill(0) }, uFlow: { value: 0 }, uMapX: { value: 13 }, uYou: { value: 0 }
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

  /* ---------- the sea ---------- */
  const NX = small ? 170 : 290, NZ = small ? 160 : 260, W = 190, DEPTH = 190;
  {
    const n = NX * NZ, grid = new Float32Array(n * 2), seed = new Float32Array(n);
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const k = i * NZ + j;
      grid[k * 2] = (i / (NX - 1) - 0.5) * W + (r() - 0.5) * 0.6;
      grid[k * 2 + 1] = -(j / NZ) * DEPTH + (r() - 0.5) * 0.6;
      seed[k] = r();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));   // unused, three wants it
    g.setAttribute('aGrid', new BufferAttribute(grid, 2));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    const m = new ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      vertexShader: `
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
      fragmentShader: `
        varying vec3 vC; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, r); gl_FragColor = vec4(vC * a * vA, 1.0); }`
    });
    const p = new Points(g, m); p.frustumCulled = false; scene.add(p);
  }

  /* ---------- haze: big soft lights that hang over the swell ---------- */
  {
    const n = small ? 260 : 520, grid = new Float32Array(n * 3), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) { grid.set([(r() - 0.5) * W * 0.9, -r() * DEPTH, r()], i * 3); seed[i] = r(); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aGrid', new BufferAttribute(grid, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    const m = new ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      vertexShader: `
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
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vC * a * a * vA, 1.0); }`
    });
    const p = new Points(g, m); p.frustumCulled = false; scene.add(p);
  }

  /* ---------- the free points, and the shapes they gather into (they ride with the camera) ---------- */
  const K = small ? 5200 : 10000;
  {
    const font = '500 360px "Be Vietnam Pro", system-ui, sans-serif';
    const glyph = t => sampleCanvas(900, 460, g => { g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 450, 240); });
    const vn = sampleCanvas(640, 700, g => {
      g.fill(new Path2D(VN_LAND));
      for (const [x, y] of VN_ISLANDS) { g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); }
    }, 2);
    // the cities stand out: give each a small dense knot of points
    const knots = VN_CITIES.map(([x, y]) => vn.tf(x, y)), isles = VN_ISLANDS.map(([x, y]) => vn.tf(x, y));
    const shapes = [glyph('01'), glyph('02'), glyph('03'), vn, glyph('04'), glyph('05'), null];
    const H = [15, 15, 15, 30, 15, 15, 0];     // world height of each shape
    const C = [[0, 2.6, -42], [0, 2.6, -42], [0, 2.6, -42], [0, 0, -46], [0, 2.6, -42], [0, 2.6, -42], [0, 0, 0]];

    const dust = new Float32Array(K * 3), seed = new Float32Array(K), T = shapes.map(() => new Float32Array(K * 3));
    for (let i = 0; i < K; i++) {
      dust.set([(r() - 0.5) * 100, -7 + Math.pow(r(), 1.4) * 32, r() * 96], i * 3);
      seed[i] = r();
      shapes.forEach((pts, s) => {
        let x, y, z;
        if (s === 6) {   // the last ring: a tunnel of spiral lines, open in the middle
          const d = 10 + Math.pow(r(), 0.7) * 110, line = Math.floor(r() * 96), a = line / 96 * Math.PI * 2 + d * 0.03;
          const rad = 7.5 + d * 0.13 + (r() - 0.5) * 0.15;
          x = Math.cos(a) * rad; y = Math.sin(a) * rad; z = -d;
        } else if (s === 3 && i % 6 === 1) {   // both archipelagos, Hoang Sa and Truong Sa, each island its own knot
          const [kx, ky] = isles[(i / 6 | 0) % isles.length], a = r() * 7, rr = Math.sqrt(r()) * 0.006;
          x = C[s][0] + (kx + Math.cos(a) * rr) * H[s]; y = C[s][1] + (ky + Math.sin(a) * rr) * H[s]; z = C[s][2] + (r() - 0.5) * 0.4;
        } else if (s === 3 && i % 9 === 0) {   // city knots on the map
          const [kx, ky] = knots[(i / 9 | 0) % knots.length], a = r() * 7, rr = Math.sqrt(r()) * 0.012;
          x = C[s][0] + (kx + Math.cos(a) * rr) * H[s]; y = C[s][1] + (ky + Math.sin(a) * rr) * H[s]; z = C[s][2] + (r() - 0.5) * 0.4;
        } else {
          const p = pts[Math.floor(r() * pts.length)];
          x = C[s][0] + p[0] * H[s] + (r() - 0.5) * 0.14; y = C[s][1] + p[1] * H[s] + (r() - 0.5) * 0.14; z = C[s][2] + (r() - 0.5) * 1.4;
        }
        T[s].set([x, y, z], i * 3);
      });
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(dust, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    T.forEach((t, s) => g.setAttribute('aT' + s, new BufferAttribute(t, 3)));
    const m = new ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      vertexShader: `
        attribute float aSeed; attribute vec3 aT0, aT1, aT2, aT3, aT4, aT5, aT6;
        uniform float uTime, uPx, uFlow, uMorph[7], uMapX;
        varying vec3 vC; varying float vA;
        vec3 pull(vec3 p, vec3 t, float raw, inout float mm){
          float m = smoothstep(aSeed * 0.4, aSeed * 0.4 + 0.6, raw);
          mm = max(mm, m);
          vec3 q = mix(p, t, m);
          return q + vec3(0.0, sin(m * 3.14159) * (aSeed - 0.5) * 7.0, 0.0);   // they arc on the way, a flock, not a slide
        }
        void main(){
          vec3 p = vec3(position.x, position.y, -3.0 - mod(position.z - uFlow, 96.0));
          p += vec3(sin(uTime * 0.3 + aSeed * 50.0), cos(uTime * 0.25 + aSeed * 70.0), 0.0) * 0.35;
          float mm = 0.0, ring = 0.0;
          vec3 jit = vec3(sin(uTime * 0.8 + aSeed * 40.0), cos(uTime * 0.7 + aSeed * 30.0), 0.0) * 0.04;
          if (uMorph[0] > 0.0) p = pull(p, aT0 + jit, uMorph[0], mm);
          if (uMorph[1] > 0.0) p = pull(p, aT1 + jit, uMorph[1], mm);
          if (uMorph[2] > 0.0) p = pull(p, aT2 + jit, uMorph[2], mm);
          if (uMorph[3] > 0.0) p = pull(p, aT3 + vec3(uMapX, 0.0, 0.0) + jit, uMorph[3], mm);
          if (uMorph[4] > 0.0) p = pull(p, aT4 + jit, uMorph[4], mm);
          if (uMorph[5] > 0.0) p = pull(p, aT5 + jit, uMorph[5], mm);
          if (uMorph[6] > 0.0) {
            float a = uTime * 0.12; vec3 t = aT6; t.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * t.xy;
            t.z = -10.0 - mod(-t.z - 10.0 - uTime * 6.0, 110.0);   // the tunnel streams toward you
            p = pull(p, t, uMorph[6], ring);
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          float tw = 0.7 + 0.3 * sin(uTime * (1.5 + aSeed * 3.0) + aSeed * 60.0);
          float s = (0.8 + aSeed * 1.0) * mix(0.8, 1.0, mm) * tw;
          gl_PointSize = clamp(s * uPx * 105.0 / d, 0.0, 10.0 * uPx);
          vC = mix(vec3(0.45, 0.58, 1.0), vec3(0.72, 0.8, 1.0), mm);
          vA = smoothstep(0.5, 6.0, d) * smoothstep(130.0, 70.0, d) * mix(0.55, 0.62, mm);
          vC = mix(vC, vec3(0.62, 0.74, 1.0), ring);
          vA = mix(vA, smoothstep(0.5, 8.0, d) * smoothstep(120.0, 60.0, d) * 1.5, ring);
          vA *= gl_PointSize < uPx ? gl_PointSize / uPx : 1.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vC; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); a *= a; gl_FragColor = vec4(vC * a * vA * 1.6, 1.0); }`
    });
    const p = new Points(g, m); p.frustumCulled = false; camera.add(p);
  }

  /* ---------- you: one yellow point at the end of the ring ---------- */
  {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, -30]), 3));
    const m = new ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      vertexShader: `uniform float uPx, uTime, uYou; varying float vA;
        void main(){ gl_PointSize = uPx * (34.0 + sin(uTime * 2.2) * 6.0); vA = uYou; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - 0.5);
        float core = smoothstep(0.12, 0.0, r), glow = smoothstep(0.5, 0.0, r);
        gl_FragColor = vec4(vec3(0.98, 1.0, 0.3) * (core * 1.4 + glow * glow * 0.6) * vA, 1.0); }`
    });
    const p = new Points(g, m); p.frustumCulled = false; camera.add(p);
  }

  /* ---------- the flight ---------- */
  let aspect = 16 / 9, baseFov = 52;
  const look = { x: 0, y: 0, tx: 0, ty: 0 }, _t = new Vector3();
  const bump = (u, c, w) => Math.exp(-(u - c) * (u - c) * w);
  function pose(u, t) {
    const z = -u * STEP;
    const y = 9 + Math.sin(u * 0.9) * 1.6 + bump(u, 1, 1.4) * 3 + smooth(7, 8, u) * 6;
    camera.position.set(look.x * 1.6 + Math.sin(t * 0.19) * 0.6, y - look.y * 0.8 + Math.sin(t * 0.23) * 0.3, z);
    _t.set(look.x * 3, y - 5 + smooth(7, 8, u) * 5, z - 34);
    camera.lookAt(_t);
    camera.fov = baseFov; camera.updateProjectionMatrix();
    uni.uCamZ.value = z;
    uni.uFlow.value = u * 26;
    uni.uSwell.value = 1 + bump(u, 1, 2.2) * 1.15 + smooth(1, 2, u) * 0.2;
    uni.uFade.value = 1 - smooth(7.1, 8, u) * 0.8;
    const m = uni.uMorph.value;
    for (let s = 0; s < 7; s++) m[s] = 0;
    for (let c = 0; c < CHAPTERS; c++) {
      const s = SHAPE_AT[c]; if (s < 0) continue;
      const d = Math.abs(u - c);
      m[s] = c === CHAPTERS - 1 ? smooth(c - 0.55, c - 0.1, u) : 1 - smooth(0.1, 0.55, d);
    }
    uni.uYou.value = smooth(CHAPTERS - 1.35, CHAPTERS - 1, u);
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false); aspect = w / h; camera.aspect = aspect;
    baseFov = aspect < 0.8 ? 72 : aspect < 1.3 ? 60 : 52;
    uni.uPx.value = renderer.getPixelRatio() * (h / 900);
    uni.uMapX.value = aspect < 1.1 ? 0 : Math.min(15, 8 + (aspect - 1.1) * 9);
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; look.tx = (e.clientX / innerWidth - 0.5) * 2; look.ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });

  let running = false, raf = 0, last = performance.now(), t = 0, slow = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1); last = now; t += dt;
    const u = tick ? tick(dt) : 0;
    look.x += (look.tx - look.x) * Math.min(1, dt * 1.5); look.y += (look.ty - look.y) * Math.min(1, dt * 1.5);
    uni.uTime.value = t;
    pose(u, t);
    renderer.render(scene, camera);
    if (dt > 0.034) { if (++slow > 50 && dprCap > 1) { dprCap = 1; renderer.setPixelRatio(1); resize(); } } else slow = Math.max(0, slow - 1);
  }
  function start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  pose(0, 0); renderer.render(scene, camera);
  return { start, stop, resize };
}
