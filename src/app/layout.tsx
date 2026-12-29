import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: "#0A0A0B",
  colorScheme: "dark light",
};

export const metadata: Metadata = {
  title: "TuffBYOK — Bring Your Own Key AI Chat",
  description:
    "A precise, frosted-glass BYOK AI chat workspace. OpenAI, Claude, Gemini, OpenRouter, LiteLLM, Groq & more — keys stay in your browser, chats in IndexedDB.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${GeistSans.variable} ${GeistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
