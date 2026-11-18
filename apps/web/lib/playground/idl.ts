// A trimmed, Anchor-style IDL for the program an exercise calls, plus the Borsh encoding the
// Playground needs: instruction data, account decoding and Anchor error parsing from logs.
// Only the types the exercises use are supported; anything else is rejected when the IDL is parsed.

export const IDL_TYPES = ["u8", "u16", "u32", "u64", "i64", "bool", "pubkey", "string"] as const;
export type IdlType = (typeof IDL_TYPES)[number];

export type IdlField = { name: string; type: IdlType };

export type IdlInstructionAccount = {
  name: string;
  writable: boolean;
  signer: boolean;
  /** Fixed address (e.g. the System Program); filled in automatically. */
  address: string | null;
};

export type IdlInstruction = {
  name: string;
  /** First 8 bytes of sha256("global:<name>"). */
  discriminator: number[];
  accounts: IdlInstructionAccount[];
  args: IdlField[];
};

export type IdlAccount = {
  name: string;
  /** First 8 bytes of sha256("account:<Name>"). */
  discriminator: number[];
  fields: IdlField[];
};

export type IdlError = { code: number; name: string; msg: string };

export type Idl = { instructions: IdlInstruction[]; accounts: IdlAccount[]; errors: IdlError[] };

export type ChainAccountMeta = { address: string; signer: boolean; writable: boolean };
export type ChainInstruction = { programAddress: string; accounts: ChainAccountMeta[]; data: Uint8Array };

export class IdlEncodeError extends Error {}

// ---- Parsing (the IDL comes from the API) ----

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

function name(v: unknown): string | null {
  return typeof v === "string" && NAME.test(v) ? v : null;
}

function discriminator(v: unknown): number[] | null {
  return Array.isArray(v) && v.length === 8 && v.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)
    ? (v as number[])
    : null;
}

function fields(v: unknown): IdlField[] | null {
  if (!Array.isArray(v)) return null;
  const out: IdlField[] = [];
  for (const f of v) {
    if (!isRecord(f)) return null;
    const n = name(f.name);
    if (!n || !IDL_TYPES.includes(f.type as IdlType)) return null;
    out.push({ name: n, type: f.type as IdlType });
  }
  return out;
}

/** Validated IDL, or null when anything is missing or uses an unsupported type. */
export function parseIdl(v: unknown): Idl | null {
  if (!isRecord(v) || !Array.isArray(v.instructions)) return null;
  const instructions: IdlInstruction[] = [];
  for (const ix of v.instructions) {
    if (!isRecord(ix) || !Array.isArray(ix.accounts)) return null;
    const n = name(ix.name);
    const d = discriminator(ix.discriminator);
    const args = fields(ix.args ?? []);
    if (!n || !d || !args) return null;
    const accounts: IdlInstructionAccount[] = [];
    for (const a of ix.accounts) {
      if (!isRecord(a) || !name(a.name)) return null;
      accounts.push({
        name: a.name as string,
        writable: a.writable === true,
        signer: a.signer === true,
        address: typeof a.address === "string" && a.address ? a.address : null,
      });
    }
    instructions.push({ name: n, discriminator: d, accounts, args });
  }
  const accounts: IdlAccount[] = [];
  for (const acc of Array.isArray(v.accounts) ? v.accounts : []) {
    if (!isRecord(acc)) return null;
    const n = name(acc.name);
    const d = discriminator(acc.discriminator);
    const f = fields(acc.fields);
    if (!n || !d || !f) return null;
    accounts.push({ name: n, discriminator: d, fields: f });
  }
  const errors: IdlError[] = [];
  for (const e of Array.isArray(v.errors) ? v.errors : []) {
    if (!isRecord(e) || !Number.isInteger(e.code) || !name(e.name)) return null;
    errors.push({ code: e.code as number, name: e.name as string, msg: typeof e.msg === "string" ? e.msg : "" });
  }
  return { instructions, accounts, errors };
}

// ---- Borsh ----


function toBigInt(v: unknown, field: string): bigint {
  if (typeof v === "bigint") return v;
  if (typeof v === "number" && Number.isInteger(v)) return BigInt(v);
  if (typeof v === "string" && /^-?\d+$/.test(v.trim())) return BigInt(v.trim());
  throw new IdlEncodeError(`Tham số "${field}" phải là số nguyên.`);
}

function intBytes(value: bigint, size: number, signed: boolean, field: string): Uint8Array {
  const bits = BigInt(size * 8);
  const min = signed ? -(1n << (bits - 1n)) : 0n;
  const max = signed ? (1n << (bits - 1n)) - 1n : (1n << bits) - 1n;
  if (value < min || value > max) throw new IdlEncodeError(`Tham số "${field}" vượt giới hạn của kiểu ${signed ? "i" : "u"}${size * 8}.`);
  let v = signed && value < 0n ? (1n << bits) + value : value;
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

export type AddressCodec = { encode: (address: string) => Uint8Array; decode: (bytes: Uint8Array) => string };

function encodeField(f: IdlField, value: unknown, codec: AddressCodec): Uint8Array {
  switch (f.type) {
    case "u8":
      return intBytes(toBigInt(value, f.name), 1, false, f.name);
    case "u16":
      return intBytes(toBigInt(value, f.name), 2, false, f.name);
    case "u32":
      return intBytes(toBigInt(value, f.name), 4, false, f.name);
    case "u64":
      return intBytes(toBigInt(value, f.name), 8, false, f.name);
    case "i64":
      return intBytes(toBigInt(value, f.name), 8, true, f.name);
    case "bool":
      if (typeof value !== "boolean") throw new IdlEncodeError(`Tham số "${f.name}" phải là true/false.`);
      return Uint8Array.of(value ? 1 : 0);
    case "pubkey":
      if (typeof value !== "string") throw new IdlEncodeError(`Tham số "${f.name}" phải là địa chỉ.`);
      return codec.encode(value);
    case "string": {
      if (typeof value !== "string") throw new IdlEncodeError(`Tham số "${f.name}" phải là chuỗi.`);
      const bytes = new TextEncoder().encode(value);
      return concat([intBytes(BigInt(bytes.length), 4, false, f.name), bytes]);
    }
  }
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function encodeFields(defs: IdlField[], values: unknown[], codec: AddressCodec): Uint8Array {
  if (values.length !== defs.length) {
    throw new IdlEncodeError(`Cần ${defs.length} tham số (${defs.map((d) => d.name).join(", ") || "không có"}), nhận ${values.length}.`);
  }
  return concat(defs.map((f, i) => encodeField(f, values[i], codec)));
}

function readInt(data: Uint8Array, at: number, size: number, signed: boolean): bigint {
  let v = 0n;
  for (let i = size - 1; i >= 0; i--) v = (v << 8n) | BigInt(data[at + i]);
  if (signed && v >= 1n << BigInt(size * 8 - 1)) v -= 1n << BigInt(size * 8);
  return v;
}

/** u64/i64 come back as a number while they fit, else as bigint, so `expect(count).toBe(1)` works. */
function friendly(v: bigint): number | bigint {
  return v <= BigInt(Number.MAX_SAFE_INTEGER) && v >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(v) : v;
}

export function decodeFields(defs: IdlField[], data: Uint8Array, codec: AddressCodec, start = 0): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let at = start;
  const need = (n: number) => {
    if (at + n > data.length) throw new IdlEncodeError("Dữ liệu account ngắn hơn cấu trúc trong IDL.");
  };
  for (const f of defs) {
    switch (f.type) {
      case "u8":
      case "u16":
      case "u32": {
        const size = f.type === "u8" ? 1 : f.type === "u16" ? 2 : 4;
        need(size);
        out[f.name] = Number(readInt(data, at, size, false));
        at += size;
        break;
      }
      case "u64":
      case "i64":
        need(8);
        out[f.name] = friendly(readInt(data, at, 8, f.type === "i64"));
        at += 8;
        break;
      case "bool":
        need(1);
        out[f.name] = data[at] !== 0;
        at += 1;
        break;
      case "pubkey":
        need(32);
        out[f.name] = codec.decode(data.slice(at, at + 32));
        at += 32;
        break;
      case "string": {
        need(4);
        const len = Number(readInt(data, at, 4, false));
        at += 4;
        need(len);
        out[f.name] = new TextDecoder().decode(data.slice(at, at + len));
        at += len;
        break;
      }
    }
  }
  return out;
}


// ---- Instructions and accounts ----

export const camelCase = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

export function findInstruction(idl: Idl, ixName: string): IdlInstruction {
  const ix = idl.instructions.find((i) => i.name === ixName || camelCase(i.name) === ixName);
  if (!ix) throw new IdlEncodeError(`Chương trình không có lệnh "${ixName}".`);
  return ix;
}

/**
 * Instruction for `ixName`. `accounts` maps account names (snake_case or camelCase) to addresses;
 * accounts with a fixed address in the IDL may be left out.
 */
export function buildInstruction(
  idl: Idl,
  programAddress: string,
  ixName: string,
  args: unknown[],
  accounts: Record<string, unknown>,
  codec: AddressCodec,
): ChainInstruction {
  const ix = findInstruction(idl, ixName);
  const metas = ix.accounts.map((a) => {
    const given = accounts[camelCase(a.name)] ?? accounts[a.name];
    const addr = typeof given === "string" && given ? given : a.address;
    if (!addr) throw new IdlEncodeError(`Thiếu account "${camelCase(a.name)}" cho lệnh ${camelCase(ix.name)}.`);
    codec.encode(addr); // throws on an invalid address
    return { address: addr, signer: a.signer, writable: a.writable };
  });
  const data = concat([Uint8Array.from(ix.discriminator), encodeFields(ix.args, args, codec)]);
  return { programAddress, accounts: metas, data };
}

export function findAccountType(idl: Idl, accountName: string): IdlAccount {
  const lower = accountName.toLowerCase();
  const acc = idl.accounts.find((a) => a.name.toLowerCase() === lower);
  if (!acc) throw new IdlEncodeError(`IDL không có loại account "${accountName}".`);
  return acc;
}

export function decodeAccount(idl: Idl, accountName: string, data: Uint8Array, codec: AddressCodec): Record<string, unknown> {
  const acc = findAccountType(idl, accountName);
  if (data.length < 8 || acc.discriminator.some((b, i) => data[i] !== b)) {
    throw new IdlEncodeError(`Account không phải loại ${acc.name}.`);
  }
  return decodeFields(acc.fields, data, codec, 8);
}

export function encodeAccount(acc: IdlAccount, values: Record<string, unknown>, codec: AddressCodec): Uint8Array {
  return concat([Uint8Array.from(acc.discriminator), encodeFields(acc.fields, acc.fields.map((f) => values[f.name]), codec)]);
}

// ---- Errors ----

export type ProgramError = { code: string; number: number; message: string };

/** Anchor's own error codes that exercises are likely to hit. */
const ANCHOR_ERRORS: Record<number, [string, string]> = {
  2001: ["ConstraintHasOne", "A has one constraint was violated"],
  2006: ["ConstraintSeeds", "A seeds constraint was violated"],
  3012: ["AccountNotInitialized", "The program expected this account to be already initialized"],
};

/** The program error in a failed transaction's logs (Anchor format or a bare custom error), if any. */
export function parseProgramError(idl: Idl | null, logs: string[]): ProgramError | null {
  for (const line of logs) {
    const m = /Error Code: (\w+)\. Error Number: (\d+)\. Error Message: (.*?)\.?$/.exec(line);
    if (m) return { code: m[1], number: Number(m[2]), message: m[3] };
  }
  for (const line of logs) {
    const m = /custom program error: 0x([0-9a-fA-F]+)/.exec(line);
    if (!m) continue;
    const number = parseInt(m[1], 16);
    const own = idl?.errors.find((e) => e.code === number);
    if (own) return { code: own.name, number, message: own.msg };
    const builtin = ANCHOR_ERRORS[number];
    if (builtin) return { code: builtin[0], number, message: builtin[1] };
    return { code: `Custom${number}`, number, message: `Lỗi chương trình ${number}` };
  }
  return null;
}
