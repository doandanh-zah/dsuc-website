// Minimal QR Code encoder (ISO/IEC 18004): byte mode, error correction level M,
// versions 1–10 (up to 213 bytes). Enough for a Solana address or a solana: URI, and avoids
// a dependency. Returns a square matrix of booleans (true = dark module), without quiet zone.

const EC_M: { total: number; ecPerBlock: number; blocks: [count: number, dataPerBlock: number][] }[] = [
  { total: 26, ecPerBlock: 10, blocks: [[1, 16]] },
  { total: 44, ecPerBlock: 16, blocks: [[1, 28]] },
  { total: 70, ecPerBlock: 26, blocks: [[1, 44]] },
  { total: 100, ecPerBlock: 18, blocks: [[2, 32]] },
  { total: 134, ecPerBlock: 24, blocks: [[2, 43]] },
  { total: 172, ecPerBlock: 16, blocks: [[4, 27]] },
  { total: 196, ecPerBlock: 18, blocks: [[4, 31]] },
  { total: 242, ecPerBlock: 22, blocks: [[2, 38], [2, 39]] },
  { total: 292, ecPerBlock: 22, blocks: [[3, 36], [2, 37]] },
  { total: 346, ecPerBlock: 26, blocks: [[4, 43], [1, 44]] },
];

const ALIGNMENT: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// ---- Galois field GF(256), polynomial 0x11d ----
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function generator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    poly.forEach((c, j) => {
      next[j] ^= c;
      next[j + 1] ^= mul(c, EXP[i]);
    });
    poly = next;
  }
  return poly;
}

function ecBytes(data: number[], degree: number): number[] {
  const gen = generator(degree);
  const rem = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift()!;
    rem.push(0);
    for (let i = 0; i < degree; i++) rem[i] ^= mul(gen[i + 1], factor);
  }
  return rem;
}

function bchBits(value: number, poly: number, polyBits: number): number {
  let v = value << (polyBits - 1);
  for (let i = 31 - Math.clz32(v); i >= polyBits - 1; i--) if ((v >> i) & 1) v ^= poly << (i - (polyBits - 1));
  return v;
}

export function encodeQr(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = EC_M.findIndex((v, i) => {
    const dataCap = v.blocks.reduce((s, [n, d]) => s + n * d, 0);
    const countBits = i < 9 ? 8 : 16;
    return 4 + countBits + bytes.length * 8 <= dataCap * 8;
  }) + 1;
  if (version === 0) throw new Error("QR: text too long");
  const spec = EC_M[version - 1];
  const dataCap = spec.blocks.reduce((s, [n, d]) => s + n * d, 0);

  // Data bits: mode 0100 (byte), length, payload, terminator, pad.
  const bits: number[] = [];
  const push = (v: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, dataCap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0; data.length < dataCap; pad++) data.push(pad % 2 ? 0x11 : 0xec);

  // Split into blocks, add error correction, interleave.
  const blocks: number[][] = [];
  let offset = 0;
  for (const [count, size] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      blocks.push(data.slice(offset, offset + size));
      offset += size;
    }
  }
  const ecs = blocks.map((b) => ecBytes(b, spec.ecPerBlock));
  const codewords: number[] = [];
  const maxData = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxData; i++) blocks.forEach((b) => i < b.length && codewords.push(b[i]));
  for (let i = 0; i < spec.ecPerBlock; i++) ecs.forEach((e) => codewords.push(e[i]));

  // Matrix with function patterns.
  const size = version * 4 + 17;
  const grid: (boolean | null)[][] = Array.from({ length: size }, () => new Array(size).fill(null));
  const reserved: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r: number, c: number, dark: boolean) => {
    grid[r][c] = dark;
    reserved[r][c] = true;
  };

  const finder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        set(rr, cc, ring !== 2 && ring !== 4);
      }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  const centers = ALIGNMENT[version - 1];
  const last = centers.length - 1;
  centers.forEach((r, i) =>
    centers.forEach((c, j) => {
      // Skip the three centres that would sit on a finder pattern.
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dr = -2; dr <= 2; dr++)
        for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }),
  );

  set(size - 8, 8, true); // dark module

  // Reserve format and version areas (filled after masking).
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) set(8, i, false);
    if (!reserved[i][8]) set(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    set(8, size - 1 - i, false);
    set(size - 1 - i, 8, false);
  }
  if (version >= 7) {
    for (let i = 0; i < 18; i++) {
      set(size - 11 + (i % 3), Math.floor(i / 3), false);
      set(Math.floor(i / 3), size - 11 + (i % 3), false);
    }
  }

  // Place data bits in the zigzag order.
  const dataBits: number[] = [];
  codewords.forEach((cw) => {
    for (let i = 7; i >= 0; i--) dataBits.push((cw >> i) & 1);
  });
  let k = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (reserved[r][c]) continue;
        grid[r][c] = k < dataBits.length ? dataBits[k] === 1 : false;
        k++;
      }
    }
    upward = !upward;
  }

  const MASKS: ((r: number, c: number) => boolean)[] = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  const build = (mask: number): boolean[][] => {
    const m = grid.map((row, r) => row.map((v, c) => (reserved[r][c] ? Boolean(v) : Boolean(v) !== MASKS[mask](r, c))));
    // Format info: EC level M = 00, then mask.
    const formatData = (0b00 << 3) | mask;
    const format = ((formatData << 10) | bchBits(formatData, 0x537, 11)) ^ 0x5412;
    const bit = (i: number) => ((format >> i) & 1) === 1;
    // Same placement as the reference implementation (bit 0 = least significant).
    for (let i = 0; i <= 5; i++) m[i][8] = bit(i);
    m[7][8] = bit(6);
    m[8][8] = bit(7);
    m[8][7] = bit(8);
    for (let i = 9; i < 15; i++) m[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) m[8][size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) m[size - 15 + i][8] = bit(i);
    m[size - 8][8] = true;
    if (version >= 7) {
      const v = (version << 12) | bchBits(version, 0x1f25, 13);
      for (let i = 0; i < 18; i++) {
        const b = ((v >> i) & 1) === 1;
        m[size - 11 + (i % 3)][Math.floor(i / 3)] = b;
        m[Math.floor(i / 3)][size - 11 + (i % 3)] = b;
      }
    }
    return m;
  };

  let best = build(0);
  let bestScore = penalty(best);
  for (let mask = 1; mask < 8; mask++) {
    const m = build(mask);
    const score = penalty(m);
    if (score < bestScore) {
      best = m;
      bestScore = score;
    }
  }
  return best;
}

function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  const lineRuns = (get: (i: number, j: number) => boolean) => {
    for (let i = 0; i < n; i++) {
      let run = 1;
      for (let j = 1; j <= n; j++) {
        if (j < n && get(i, j) === get(i, j - 1)) run++;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
      for (let j = 0; j + 10 < n; j++) {
        const seq = Array.from({ length: 11 }, (_, t) => get(i, j + t));
        const p = [true, false, true, true, true, false, true];
        const a = seq.slice(0, 7).every((v, t) => v === p[t]) && seq.slice(7).every((v) => !v);
        const b = seq.slice(0, 4).every((v) => !v) && seq.slice(4).every((v, t) => v === p[t]);
        if (a || b) score += 40;
      }
    }
  };
  lineRuns((i, j) => m[i][j]);
  lineRuns((i, j) => m[j][i]);
  for (let r = 0; r + 1 < n; r++)
    for (let c = 0; c + 1 < n; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
  const dark = m.flat().filter(Boolean).length;
  score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return score;
}
