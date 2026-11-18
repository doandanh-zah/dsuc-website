// Code that runs inside the sandbox: a Worker started by the sandboxed iframe (sandbox="allow-scripts", no allow-same-origin, so it
// has an opaque origin: no cookies, no localStorage, no access to the page or Privy). A CSP in the
// iframe document blocks every network request; the only way out is postMessage to the page,
// which answers a short list of operations (lib/playground/bridge.ts).
//
// It provides: a CommonJS loader over the compiled files, the "@dsuc/playground" module, a
// console that forwards to the terminal, and a mini test runner (test / expect).
//
// Kept as plain JavaScript in a string so it can be injected into the iframe as is; it is tested
// by evaluating the same string in a Node vm (test/playground-sandbox.test.ts).

export const SANDBOX_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'";

export const RUNTIME_SOURCE = String.raw`
(function () {
  "use strict";
  // Runs in a dedicated Worker created by the iframe (see SANDBOX_RELAY): its own thread, so an
  // infinite loop here cannot freeze the page, and removing the iframe ends the worker.
  var g = self;
  var pending = new Map();
  var nextId = 1;
  var started = false;
  function send(msg) { g.postMessage(msg); }

  // ---- formatting for logs and assertion messages ----
  function fmt(v, depth) {
    depth = depth || 0;
    if (typeof v === "string") return depth ? JSON.stringify(v) : v;
    if (typeof v === "bigint") return v.toString() + "n";
    if (typeof v === "number" || typeof v === "boolean" || v == null) return String(v);
    if (typeof v === "function") return "[Function " + (v.name || "anonymous") + "]";
    if (v instanceof Error) return (v.name || "Error") + ": " + v.message;
    if (v instanceof Uint8Array) return "Uint8Array(" + v.length + ") [" + Array.prototype.slice.call(v, 0, 16).join(", ") + (v.length > 16 ? ", …" : "") + "]";
    if (depth > 3) return Array.isArray(v) ? "[…]" : "{…}";
    if (Array.isArray(v)) return "[" + v.map(function (x) { return fmt(x, depth + 1); }).join(", ") + "]";
    try {
      var keys = Object.keys(v);
      return "{ " + keys.map(function (k) { return k + ": " + fmt(v[k], depth + 1); }).join(", ") + (keys.length ? " }" : "}");
    } catch (e) { return String(v); }
  }

  /** "message (client/counter.ts:12)" from an error's stack; new Function adds 2 lines on top. */
  function where(err) {
    var stack = err && typeof err.stack === "string" ? err.stack : "";
    var m = /((?:client|tests|src|programs)\/[\w./-]+\.ts):(\d+)/.exec(stack);
    return m ? m[1] + ":" + Math.max(1, Number(m[2]) - 2) : null;
  }
  function describeError(err) {
    if (!(err instanceof Error)) return "Lỗi: " + fmt(err);
    var at = where(err);
    return (err.name && err.name !== "Error" ? err.name + ": " : "") + err.message + (at ? " (" + at + ")" : "");
  }

  function makeConsole() {
    function out(level) {
      return function () {
        var parts = [];
        for (var i = 0; i < arguments.length; i++) parts.push(fmt(arguments[i]));
        send({ type: "log", level: level, text: parts.join(" ") });
      };
    }
    return { log: out("info"), info: out("info"), debug: out("info"), warn: out("warn"), error: out("error") };
  }
  var sandboxConsole = makeConsole();
  try { g.console = sandboxConsole; } catch (e) { /* read-only console */ }

  function call(op, args) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending.set(id, { resolve: resolve, reject: reject });
      send({ type: "call", id: id, op: op, args: args });
    });
  }

  // ---- @dsuc/playground ----
  function camel(s) { return s.replace(/_([a-z0-9])/g, function (_, c) { return c.toUpperCase(); }); }
  function lowerFirst(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

  class AnchorError extends Error {
    constructor(e) {
      super(e.message || "Lỗi chương trình");
      this.name = "AnchorError";
      this.code = e.code;
      this.number = e.number;
      this.errorMessage = e.errorMessage;
      this.logs = e.logs || [];
    }
  }
  class SendTransactionError extends Error {
    constructor(e) {
      super(e.message || "Giao dịch thất bại");
      this.name = "SendTransactionError";
      this.logs = e.logs || [];
      this.signature = e.signature || null;
    }
  }
  function revive(e) {
    if (!e || typeof e !== "object") return new Error(String(e));
    if (e.name === "AnchorError") return new AnchorError(e);
    if (e.name === "SendTransactionError") return new SendTransactionError(e);
    var err = new Error(e.message || "Lỗi");
    if (e.name) err.name = e.name;
    return err;
  }
  function op(name, args) { return call(name, args).catch(function (e) { throw revive(e); }); }
  function normalizeArg(a) {
    if (a == null || typeof a === "bigint" || typeof a === "number" || typeof a === "boolean" || typeof a === "string") return a;
    if (typeof a.toBase58 === "function") return a.toBase58();
    if (typeof a.toString === "function") return a.toString();
    return a;
  }
  function addr(a) { return a == null ? a : typeof a === "string" ? a : typeof a.toBase58 === "function" ? a.toBase58() : String(a); }

  function makeSdk(cfg) {
    var methods = {};
    (cfg.idl.instructions || []).forEach(function (ix) {
      methods[camel(ix.name)] = function () {
        var args = Array.prototype.map.call(arguments, normalizeArg);
        var accounts = {};
        var builder = {
          accounts: function (o) { Object.keys(o || {}).forEach(function (k) { accounts[k] = addr(o[k]); }); return builder; },
          rpc: function () { return op("invoke", { instruction: ix.name, args: args, accounts: accounts }); }
        };
        builder.accountsPartial = builder.accounts;
        builder.accountsStrict = builder.accounts;
        return builder;
      };
    });
    var account = {};
    (cfg.idl.accounts || []).forEach(function (acc) {
      account[lowerFirst(acc.name)] = {
        fetch: function (a) { return op("fetchAccount", { account: acc.name, address: addr(a), nullable: false }); },
        fetchNullable: function (a) { return op("fetchAccount", { account: acc.name, address: addr(a), nullable: true }); }
      };
    });
    var seed = {
      utf8: function (s) { return { kind: "utf8", value: String(s) }; },
      address: function (a) { return { kind: "address", value: addr(a) }; },
      u64: function (n) { return { kind: "u64", value: String(n) }; },
      bytes: function (b) { return { kind: "bytes", value: Array.prototype.slice.call(b) }; }
    };
    return Object.freeze({
      wallet: Object.freeze({ publicKey: cfg.wallet }),
      programId: cfg.programId,
      program: Object.freeze({ programId: cfg.programId, methods: Object.freeze(methods), account: Object.freeze(account) }),
      connection: Object.freeze({
        getBalance: function (a) { return op("getBalance", { address: addr(a) }); },
        getAccountInfo: function (a) { return op("getAccountInfo", { address: addr(a) }); }
      }),
      findProgramAddress: function (seeds, programId) {
        return op("findProgramAddress", { seeds: seeds, programId: addr(programId) || cfg.programId });
      },
      seed: Object.freeze(seed),
      AnchorError: AnchorError,
      SendTransactionError: SendTransactionError,
      LAMPORTS_PER_SOL: 1000000000,
      sleep: function (ms) { return new Promise(function (r) { setTimeout(r, Math.min(Number(ms) || 0, 5000)); }); }
    });
  }

  // ---- CommonJS loader over the compiled files ----
  function makeLoader(modules, sdk) {
    var cache = {};
    var has = function (p) { return Object.prototype.hasOwnProperty.call(modules, p); };
    function resolve(from, spec) {
      if (spec === "@dsuc/playground") return spec;
      if (spec.charAt(0) !== ".") {
        throw new Error('Không có module "' + spec + '" trong Playground. Dùng "@dsuc/playground" hoặc file trong dự án.');
      }
      var parts = from.split("/");
      parts.pop();
      spec.split("/").forEach(function (p) {
        if (p === "..") parts.pop();
        else if (p !== "." && p !== "") parts.push(p);
      });
      var base = parts.join("/");
      var tries = [base, base + ".ts", base + "/index.ts", base.replace(/\.js$/, ".ts")];
      for (var i = 0; i < tries.length; i++) if (has(tries[i])) return tries[i];
      throw new Error('Không tìm thấy "' + spec + '" (từ ' + from + ").");
    }
    function load(path) {
      if (path === "@dsuc/playground") return sdk;
      if (cache[path]) return cache[path].exports;
      var module = { exports: {} };
      cache[path] = module;
      var fn = new Function("require", "exports", "module", "console", modules[path] + "\n//# sourceURL=" + path);
      fn(function (s) { return load(resolve(path, s)); }, module.exports, module, sandboxConsole);
      return module.exports;
    }
    return { load: load, has: has };
  }

  // ---- mini test runner ----
  class AssertionError extends Error {
    constructor(m) { super(m); this.name = "AssertionError"; }
  }
  function isPlain(o) { return o !== null && typeof o === "object" && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null); }
  function equals(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
    if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
    if (a instanceof Uint8Array || b instanceof Uint8Array) {
      if (!(a instanceof Uint8Array && b instanceof Uint8Array) || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    }
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false;
      for (var j = 0; j < a.length; j++) if (!equals(a[j], b[j])) return false;
      return true;
    }
    if (!isPlain(a) || !isPlain(b)) {
      if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    }
    var ka = Object.keys(a).filter(function (k) { return a[k] !== undefined; });
    var kb = Object.keys(b).filter(function (k) { return b[k] !== undefined; });
    if (ka.length !== kb.length) return false;
    for (var n = 0; n < ka.length; n++) if (!equals(a[ka[n]], b[ka[n]])) return false;
    return true;
  }
  function errorMatches(err, expected) {
    if (expected === undefined) return true;
    var msg = err && err.message !== undefined ? String(err.message) : String(err);
    if (typeof expected === "string") return msg.indexOf(expected) !== -1 || (err && err.code === expected);
    if (expected instanceof RegExp) return expected.test(msg);
    if (typeof expected === "function") return err instanceof expected;
    if (expected && typeof expected === "object") {
      return Object.keys(expected).every(function (k) { return equals(err && err[k], expected[k]); });
    }
    return false;
  }

  function matchers(actual, negate) {
    function check(pass, message, negMessage) {
      if (pass === negate) throw new AssertionError(negate ? negMessage : message);
    }
    var m = {
      toBe: function (exp) { check(Object.is(actual, exp), "Mong đợi " + fmt(exp, 1) + ", nhận " + fmt(actual, 1), "Mong đợi khác " + fmt(exp, 1)); },
      toEqual: function (exp) { check(equals(actual, exp), "Mong đợi " + fmt(exp, 1) + ", nhận " + fmt(actual, 1), "Mong đợi khác " + fmt(exp, 1)); },
      toBeTruthy: function () { check(!!actual, "Mong đợi giá trị đúng (truthy), nhận " + fmt(actual, 1), "Mong đợi giá trị sai (falsy), nhận " + fmt(actual, 1)); },
      toBeFalsy: function () { check(!actual, "Mong đợi giá trị sai (falsy), nhận " + fmt(actual, 1), "Mong đợi giá trị đúng (truthy), nhận " + fmt(actual, 1)); },
      toBeNull: function () { check(actual === null, "Mong đợi null, nhận " + fmt(actual, 1), "Mong đợi khác null"); },
      toBeUndefined: function () { check(actual === undefined, "Mong đợi undefined, nhận " + fmt(actual, 1), "Mong đợi khác undefined"); },
      toBeDefined: function () { check(actual !== undefined, "Mong đợi có giá trị, nhận undefined", "Mong đợi undefined, nhận " + fmt(actual, 1)); },
      toBeGreaterThan: function (n) { check(actual > n, "Mong đợi > " + fmt(n, 1) + ", nhận " + fmt(actual, 1), "Mong đợi ≤ " + fmt(n, 1) + ", nhận " + fmt(actual, 1)); },
      toBeGreaterThanOrEqual: function (n) { check(actual >= n, "Mong đợi ≥ " + fmt(n, 1) + ", nhận " + fmt(actual, 1), "Mong đợi < " + fmt(n, 1) + ", nhận " + fmt(actual, 1)); },
      toBeLessThan: function (n) { check(actual < n, "Mong đợi < " + fmt(n, 1) + ", nhận " + fmt(actual, 1), "Mong đợi ≥ " + fmt(n, 1) + ", nhận " + fmt(actual, 1)); },
      toBeLessThanOrEqual: function (n) { check(actual <= n, "Mong đợi ≤ " + fmt(n, 1) + ", nhận " + fmt(actual, 1), "Mong đợi > " + fmt(n, 1) + ", nhận " + fmt(actual, 1)); },
      toContain: function (x) {
        var ok = actual != null && typeof actual.indexOf === "function" && actual.indexOf(x) !== -1;
        check(ok, "Mong đợi " + fmt(actual, 1) + " chứa " + fmt(x, 1), "Mong đợi " + fmt(actual, 1) + " không chứa " + fmt(x, 1));
      },
      toMatch: function (re) {
        var ok = typeof actual === "string" && (re instanceof RegExp ? re.test(actual) : actual.indexOf(re) !== -1);
        check(ok, "Mong đợi " + fmt(actual, 1) + " khớp " + String(re), "Mong đợi " + fmt(actual, 1) + " không khớp " + String(re));
      },
      toHaveLength: function (n) {
        var len = actual != null ? actual.length : undefined;
        check(len === n, "Mong đợi độ dài " + n + ", nhận " + fmt(len, 1), "Mong đợi độ dài khác " + n);
      },
      toBeInstanceOf: function (C) { check(actual instanceof C, "Mong đợi là " + (C && C.name), "Mong đợi không phải " + (C && C.name)); },
      toThrow: function (expected) {
        if (typeof actual !== "function") throw new AssertionError("toThrow cần một hàm, ví dụ expect(() => f()).toThrow()");
        var thrown = false, err;
        try { actual(); } catch (e) { thrown = true; err = e; }
        check(thrown && errorMatches(err, expected), thrown ? "Lỗi không khớp: " + describeError(err) : "Mong đợi hàm ném lỗi", "Mong đợi hàm không ném lỗi, nhưng có: " + describeError(err));
      }
    };
    return m;
  }

  function expect(actual) {
    var m = matchers(actual, false);
    m.not = matchers(actual, true);
    m.resolves = asyncMatchers(function () {
      return Promise.resolve(actual).then(function (v) { return v; }, function (e) { throw new AssertionError("Mong đợi promise thành công, nhưng lỗi: " + describeError(e)); });
    });
    m.rejects = asyncMatchers(function () {
      return Promise.resolve(actual).then(function (v) { throw new AssertionError("Mong đợi promise bị lỗi, nhưng nhận " + fmt(v, 1)); }, function (e) { return { __rejected: e }; });
    });
    return m;
  }
  function asyncMatchers(settle) {
    var out = {};
    Object.keys(matchers(undefined, false)).forEach(function (name) {
      out[name] = function () {
        var args = arguments;
        return settle().then(function (v) {
          if (v && v.__rejected !== undefined) {
            var err = v.__rejected;
            if (name === "toThrow") {
              if (!errorMatches(err, args[0])) throw new AssertionError("Lỗi không khớp: " + describeError(err));
              return;
            }
            v = err;
          }
          return matchers(v, false)[name].apply(null, args);
        });
      };
    });
    return out;
  }

  var registry = { tests: [], beforeEach: [], afterEach: [], prefix: [] };
  function test(name, fn) { registry.tests.push({ name: registry.prefix.concat([String(name)]).join(" › "), fn: fn }); }
  test.skip = function () {};
  test.only = test;
  function describe(name, fn) {
    // Test names stay bare so they match the exercise's list; describe only groups.
    fn();
  }
  describe.skip = function () {};

  function withTimeout(promise, ms, name) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error("Test \"" + name + "\" chạy quá " + ms / 1000 + " giây.")); }, ms);
      Promise.resolve(promise).then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  async function runTests(loader, files, perTestMs) {
    g.test = test; g.it = test; g.describe = describe; g.expect = expect;
    g.beforeEach = function (fn) { registry.beforeEach.push(fn); };
    g.afterEach = function (fn) { registry.afterEach.push(fn); };
    files.forEach(function (f) { loader.load(f); });
    var passed = 0, failed = 0;
    for (var i = 0; i < registry.tests.length; i++) {
      var t = registry.tests[i];
      send({ type: "test-start", name: t.name });
      var t0 = Date.now();
      try {
        for (var b = 0; b < registry.beforeEach.length; b++) await registry.beforeEach[b]();
        await withTimeout(t.fn(), perTestMs, t.name);
        for (var a = 0; a < registry.afterEach.length; a++) await registry.afterEach[a]();
        passed++;
        send({ type: "test", name: t.name, passed: true, error: null, ms: Date.now() - t0 });
      } catch (e) {
        failed++;
        send({ type: "test", name: t.name, passed: false, error: describeError(e), ms: Date.now() - t0 });
      }
    }
    return { passed: passed, failed: failed, total: registry.tests.length };
  }

  async function run(req) {
    var sdk = makeSdk(req.sdk);
    var loader = makeLoader(req.modules, sdk);
    if (req.mode === "test") return runTests(loader, req.testFiles || [], req.perTestMs || 10000);
    if (!loader.has(req.entry)) throw new Error("Không có file " + req.entry);
    var mod = loader.load(req.entry);
    if (mod && typeof mod.main === "function") await mod.main();
    return null;
  }

  g.addEventListener("unhandledrejection", function (e) {
    send({ type: "log", level: "error", text: "Promise bị lỗi mà không có catch: " + describeError(e.reason) });
  });

  g.addEventListener("message", function (e) {
    var m = e.data;
    if (!m || typeof m !== "object") return;
    if (m.type === "reply") {
      var p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok) p.resolve(m.value); else p.reject(m.error);
      return;
    }
    if (m.type === "run" && !started) {
      started = true;
      run(m).then(
        function (summary) { send({ type: "done", ok: true, summary: summary }); },
        function (err) { send({ type: "done", ok: false, error: describeError(err) }); }
      );
    }
  });

  send({ type: "ready" });
})();
`;

/**
 * Script of the iframe itself: starts the runtime in a Worker (from a blob: URL, which inherits the
 * iframe's CSP and opaque origin) and relays messages between the page and the worker.
 */
export const SANDBOX_RELAY = String.raw`
(function () {
  var src = document.getElementById("runtime").textContent;
  var url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
  var worker = new Worker(url);
  worker.onmessage = function (e) { window.parent.postMessage(e.data, "*"); };
  worker.onerror = function (e) {
    window.parent.postMessage({ type: "done", ok: false, error: "Lỗi sandbox: " + (e.message || "không chạy được") }, "*");
  };
  window.addEventListener("message", function (e) {
    if (e.source === window.parent) worker.postMessage(e.data);
  });
})();
`;

/** The iframe document: CSP first (no network at all), the runtime as inert text, then the relay. */
export function sandboxDocument(): string {
  // "</script" cannot appear inside the inline scripts; neither has one.
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}"></head><body><script type="text/plain" id="runtime">${RUNTIME_SOURCE}</script><script>${SANDBOX_RELAY}</script></body></html>`;
}
