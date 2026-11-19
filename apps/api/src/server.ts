import { createServer } from "node:http";
import { createApp } from "./app.ts";
import { makePool } from "./db.ts";
const portValue = Number(process.env.PORT ?? "4000");
if (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535) {
  throw new Error("PORT must be a valid TCP port");
}
const pool = makePool();
const server = createServer(createApp(pool));
server.listen(portValue, "0.0.0.0", () => {
  process.stdout.write("API listening on configured port\n");
});
async function stop() {
  server.close();
  await pool.end();
}
process.once("SIGTERM", () => { void stop(); });
process.once("SIGINT", () => { void stop(); });
