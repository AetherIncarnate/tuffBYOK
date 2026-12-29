import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TuffBYOK — Bring Your Own Key AI Chat",
    short_name: "TuffBYOK",
    description:
      "A sleek BYOK AI chat workspace. OpenAI, Claude, Gemini, OpenRouter, LiteRouter, LinkAPI & more — keys stay in your browser, chats in IndexedDB.",
    start_url: "/",
    display: "standalone",
    background_color: "#0A0A0B",
    theme_color: "#0A0A0B",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
