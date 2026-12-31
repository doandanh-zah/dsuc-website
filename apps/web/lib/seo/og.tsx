import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { getCloudflareContext } from "@opennextjs/cloudflare";

// Shared renderer for app/verify/[code]/opengraph-image.tsx and twitter-image.tsx (one 1200x630 card).
// Colors mirror the tokens in app/globals.css; next/og cannot read CSS variables.

export const OG_SIZE = { width: 1200, height: 630 };

const BG = "#07090c";
const TEXT = "#ffffff";
const SOFT = "#c3cae6";
const DIM = "#8790b8";
const YELLOW = "#f9fe4d";

async function readPublicAsset(path: string) {
  if (process.env.DSUC_CLOUDFLARE === "1") {
    const { env } = getCloudflareContext();
    const response = await env.ASSETS.fetch(new URL(path, "https://dsuc.website"));
    if (!response.ok) throw new Error(`Missing share image asset: ${path}`);
    return Buffer.from(await response.arrayBuffer());
  }
  return readFile(join(process.cwd(), "public", path));
}

async function loadAssets() {
  const [mark, semiBold, bold] = await Promise.all([
    readPublicAsset("/dsuc-mark.png"),
    readPublicAsset("/og/ChakraPetch-SemiBold.ttf"),
    readPublicAsset("/og/ChakraPetch-Bold.ttf"),
  ]);
  return {
    markSrc: `data:image/png;base64,${mark.toString("base64")}`,
    semiBold: semiBold.toString("base64"),
    bold: bold.toString("base64"),
  };
}

/** next/og wants fonts as an ArrayBuffer. */
function toArrayBuffer(base64: string): ArrayBuffer {
  const bytes = Buffer.from(base64, "base64");
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export type CertificateOgData = { holder_name: string; course_title: string; issued: string; code: string };

/**
 * Share card for /verify/<code>: holder and course of a valid certificate, or a generic
 * "certificate check" card when the code is unknown, revoked or the API is down.
 */
export async function renderCertificateOgImage(cert: CertificateOgData | null) {
  const assets = await loadAssets();
  const semiBold = toArrayBuffer(assets.semiBold);
  const bold = toArrayBuffer(assets.bold);
  const label = { fontSize: 22, fontWeight: 600, color: DIM, letterSpacing: "0.08em" } as const;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          padding: 48,
          backgroundColor: BG,
          backgroundImage: `radial-gradient(ellipse 60% 55% at 50% 0%, rgba(1,29,228,0.55) 0%, rgba(75,63,209,0.22) 45%, rgba(7,9,12,0) 100%)`,
          fontFamily: "Chakra Petch",
          color: TEXT,
        }}
      >
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "44px 56px",
            borderRadius: 24,
            border: `2px solid ${cert ? YELLOW : "rgba(255,255,255,0.16)"}`,
            backgroundColor: "#0e1116",
            boxShadow: cert ? "0 0 48px rgba(249,254,77,0.35)" : "none",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- next/og renders a plain <img> */}
              <img src={assets.markSrc} width={48} height={48} alt="" />
              <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "0.04em" }}>DSUC</div>
            </div>
            <div style={{ ...label, color: YELLOW }}>XÁC MINH CHỨNG CHỈ</div>
          </div>

          {cert ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={label}>CHỨNG NHẬN HOÀN THÀNH</div>
              <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1, textTransform: "uppercase" }}>{cert.holder_name}</div>
              <div style={{ fontSize: 28, fontWeight: 600, color: SOFT }}>đã hoàn thành khoá học</div>
              <div style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.15, color: YELLOW }}>{cert.course_title}</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>Xác minh chứng chỉ DSUC</div>
              <div style={{ fontSize: 30, fontWeight: 600, color: SOFT }}>
                Nhập mã trên chứng chỉ để kiểm tra chứng chỉ do DUT Superteam University Club cấp.
              </div>
            </div>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 20,
              borderTop: "1px solid rgba(255,255,255,0.08)",
              ...label,
            }}
          >
            <div style={{ display: "flex", gap: 40 }}>
              {cert ? <span>NGÀY CẤP {cert.issued}</span> : <span>DUT SUPERTEAM UNIVERSITY CLUB</span>}
              {cert ? <span>MÃ {cert.code}</span> : null}
            </div>
            <span>dsuc.website</span>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Chakra Petch", data: semiBold, weight: 600, style: "normal" },
        { name: "Chakra Petch", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}
