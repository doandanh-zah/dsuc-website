import { gradeMockRequests } from "@/lib/mock-server/grade";
import type { MockGradeRequest } from "@/lib/api/mock-grading";

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_API_MOCK !== "1") return new Response(null, { status: 404 });
  const raw = await request.text();
  if (raw.length > 64_000) return new Response(null, { status: 413 });
  try {
    const body: unknown = JSON.parse(raw);
    if (!Array.isArray(body) || body.length > 20) return new Response(null, { status: 400 });
    return Response.json(gradeMockRequests(body as MockGradeRequest[]));
  } catch {
    return new Response(null, { status: 400 });
  }
}
