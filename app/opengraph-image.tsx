import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "WikiTravels — il portale social per viaggiatori";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Generata una volta sola durante la build. La mascotte è un file del progetto:
// con un'emoji, il disegno verrebbe scaricato ogni volta da un sito esterno.
export default async function OpengraphImage() {
  const mascot = await readFile(join(process.cwd(), "public/icon-512.png"), "base64");
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #dd2166 0%, #f13e7e 45%, #28a19d 100%)",
          fontFamily: "sans-serif",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={`data:image/png;base64,${mascot}`} width={190} height={190} />
        <div
          style={{
            marginTop: 24,
            fontSize: 96,
            fontWeight: 800,
            color: "white",
            display: "flex",
          }}
        >
          WikiTravels
        </div>
        <div
          style={{
            marginTop: 16,
            fontSize: 36,
            color: "rgba(255,255,255,0.9)",
            display: "flex",
          }}
        >
          Guide pratiche, itinerari e viaggiatori come te
        </div>
      </div>
    ),
    { ...size }
  );
}
