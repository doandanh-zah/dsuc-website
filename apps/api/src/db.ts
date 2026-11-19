import pg from "pg";
const { Pool } = pg;
export function makePool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const url = new URL(connectionString);
  // pg accepts a query-string host override; reject it before deciding whether
  // this is loopback. Otherwise a localhost URL could silently target a remote.
  if (url.searchParams.has("host") || url.searchParams.has("hostaddr")) {
    throw new Error("DATABASE_URL host overrides are not allowed");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  // URL options must not override the private search path or TLS verification.
  url.searchParams.delete("options");
  if (!local) {
    for (const key of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) url.searchParams.delete(key);
  }
  return new Pool({
    connectionString: url.toString(),
    ...(!local ? { ssl: { rejectUnauthorized: true, ...(process.env.DATABASE_CA_CERT ? { ca: process.env.DATABASE_CA_CERT } : {}) } } : {}),
    // No public fallback: application relations live outside the Data API.
    options: "-c search_path=dsuc,pg_catalog,pg_temp",
    max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000
  });
}
export type Database = ReturnType<typeof makePool>;
