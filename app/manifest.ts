import type { MetadataRoute } from "next";
import { SITE_NAME } from "@/lib/site-info";

// Permette di installare il sito come app (icona sulla schermata del telefono).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME}: guide e viaggi`,
    short_name: SITE_NAME,
    description: "Guide di viaggio, itinerari e una community di viaggiatori.",
    start_url: "/",
    display: "standalone",
    lang: "it",
    background_color: "#fff7f9",
    theme_color: "#dd2166",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Trova la tua meta", url: "/trova-meta" },
      { name: "Enciclopedia", url: "/enciclopedia" },
    ],
  };
}
