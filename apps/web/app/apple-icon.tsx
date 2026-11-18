import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: the DSUC mark on the page background (--bg). */
async function loadMark() {
  "use cache";
  const mark = await readFile(join(process.cwd(), "public", "dsuc-mark.png"));
  return `data:image/png;base64,${mark.toString("base64")}`;
}

export default async function AppleIcon() {
  const src = await loadMark();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#07090c" }}>
        <img src={src} width={120} height={120} alt="" />
      </div>
    ),
    size,
  );
}
