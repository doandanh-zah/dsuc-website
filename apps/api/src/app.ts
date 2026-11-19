import type { RequestListener, ServerResponse } from "node:http";
export interface HealthDatabase { query(sql: string): Promise<unknown> }
function json(res: ServerResponse, status: number, value: unknown) {
  const bytes = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(bytes.length),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(bytes);
}
export function createApp(db: HealthDatabase): RequestListener {
  return (req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path !== "/health") {
      json(res, 404, { error: { code: "not_found", message: "Resource not found" } });
      return;
    }
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      json(res, 405, { error: { code: "method_not_allowed", message: "Method not allowed" } });
      return;
    }
    void db.query("SELECT 1").then(() => {
      json(res, 200, { status: "ok", service: "dsuc-api" });
    }).catch(() => {
      json(res, 503, { error: { code: "service_unavailable", message: "Service unavailable" } });
    });
  };
}
