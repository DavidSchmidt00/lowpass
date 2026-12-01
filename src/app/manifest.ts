import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Briefing — AI & SDLC",
    short_name: "Briefing",
    description: "Tägliches kuratiertes Briefing für AI, LLMs, Coding Tools & SDLC.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#111110",
    theme_color: "#111110",
    lang: "de",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
