import { transform } from "sucrase";

// TypeScript → CommonJS in the browser with sucrase (types stripped, imports turned into require).
// Sucrase keeps line numbers, so stack traces from the sandbox point at the right lines.
// Loaded with import() from the Playground so the editor page does not ship it up front.

export type CompileError = { path: string; message: string; line: number | null };

export type CompileResult = { modules: Record<string, string>; errors: CompileError[] };

export function compileFiles(files: { path: string; content: string }[]): CompileResult {
  const modules: Record<string, string> = {};
  const errors: CompileError[] = [];
  for (const f of files) {
    if (!/\.(ts|js)$/.test(f.path)) continue;
    try {
      modules[f.path] = transform(f.content, {
        transforms: f.path.endsWith(".ts") ? ["typescript", "imports"] : ["imports"],
        filePath: f.path,
        disableESTransforms: true,
        production: true,
      }).code;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const m = /\((\d+):(\d+)\)/.exec(message);
      errors.push({ path: f.path, message: message.replace(/^Error transforming [^:]+: /, ""), line: m ? Number(m[1]) : null });
    }
  }
  return { modules, errors };
}
