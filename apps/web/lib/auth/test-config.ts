/** Test login is limited to development and an explicitly configured loopback API. */
export function testAuthEnabled(mode: string | undefined, flag: string | undefined, mock: boolean, apiUrl: string): boolean {
  if (mode !== "development" || flag !== "1" || mock) return false;
  try {
    const url = new URL(apiUrl);
    return url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  } catch { return false; }
}
