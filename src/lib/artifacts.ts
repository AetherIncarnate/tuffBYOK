// Artifact detection for chat code blocks. A fenced block becomes an
// "artifact" (openable in the side panel with a live preview) when its
// language is HTML/JSX/TSX/JS and it's substantial enough to be a real
// document/component rather than a snippet.

export type ArtifactKind = "html" | "react" | "js";

export interface ArtifactData {
  title: string;
  kind: ArtifactKind;
  language: string;
  code: string;
}

const HTML_LANGS = new Set(["html", "xhtml"]);
const REACT_LANGS = new Set(["jsx", "tsx", "react"]);
const JS_LANGS = new Set(["js", "javascript", "mjs", "node"]);

export function artifactKindFor(lang: string | undefined): ArtifactKind | null {
  const l = (lang ?? "").toLowerCase();
  if (HTML_LANGS.has(l)) return "html";
  if (REACT_LANGS.has(l)) return "react";
  if (JS_LANGS.has(l)) return "js";
  return null;
}

/** Languages the inline "Run" button executes directly (plain JS). */
export function isRunnableLang(lang: string | undefined): boolean {
  return JS_LANGS.has((lang ?? "").toLowerCase());
}

export const ARTIFACT_MIN_CHARS = 200;

export function isArtifactWorthy(lang: string | undefined, code: string): boolean {
  return artifactKindFor(lang) !== null && code.trim().length >= ARTIFACT_MIN_CHARS;
}

export function artifactTitle(code: string, kind: ArtifactKind): string {
  const title = /<title[^>]*>([^<]+)<\/title>/i.exec(code)?.[1]?.trim();
  if (title) return title.slice(0, 60);
  for (const line of code.split("\n").slice(0, 14)) {
    const m =
      /^\s*(?:\/\/|#)\s*(.{3,60})$/.exec(line) ??
      /^\s*\/\*\s*(.{3,60}?)\s*\*?\//.exec(line);
    if (m) return m[1].trim();
  }
  const heading = /^#{1,3}\s+(.{3,60})$/m.exec(code)?.[1]?.trim();
  if (heading) return heading;
  return kind === "html" ? "HTML artifact" : kind === "react" ? "React artifact" : "JS artifact";
}
