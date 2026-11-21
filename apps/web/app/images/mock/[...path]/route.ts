// Keep legacy fixture URLs working locally without putting demo media in public/.
export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_API_MOCK !== "1") {
    return new Response(null, { status: 404 });
  }
  const { path } = await context.params;
  const name = path.join("/");
  const types: Record<string, string> = {
    "course-1.jpg": "image/jpeg", "course-2.jpg": "image/jpeg", "course-3.jpg": "image/jpeg",
    "project-1.jpg": "image/jpeg", "slides/token-account.pdf": "application/pdf",
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`slides/token-account-0${n}.png`, "image/png"])),
  };
  if (!Object.hasOwn(types, name)) return new Response(null, { status: 404 });
  const { readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  try {
    const bytes = await readFile(join(process.cwd(), "test/fixtures/media/mock", ...path));
    return new Response(new Uint8Array(bytes), {
      headers: { "Content-Type": types[name], "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
