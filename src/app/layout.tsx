import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "TuffBYOK — Bring Your Own Key AI Chat",
  description:
    "A sleek, frosted-glass BYOK AI chat workspace. OpenAI, Claude, Gemini, OpenRouter, LiteLLM, Groq & more — keys stay in your browser, chats in IndexedDB.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
