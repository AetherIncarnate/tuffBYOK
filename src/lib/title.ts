// Cleaning for LLM-generated chat titles. Models are asked for a rough
// 3–8 word title; this strips the usual decorations and rejects junk so a
// bad generation can never replace a sensible fallback title.

export function cleanAutoTitle(raw: string): string | null {
  if (!raw) return null;
  let t =
    raw
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.length > 0) ?? "";
  t = t.replace(/^#{1,6}\s*/, "");
  t = t.replace(/^(title|chat title|\"title\")\s*:\s*/i, "");
  t = t.replace(/^["'`“”‘’«»*]+/, "").replace(/["'`“”‘’«»*]+$/, "");
  t = t
    .replace(/\s*\*+$/, "")
    .trim()
    .replace(/\.$/, "")
    .trim();
  if (!t) return null;
  if (/^(sorry|i can'?t|i cannot|as an ai|here'?s)/i.test(t)) return null;
  const words = t.split(/\s+/);
  if (words.length > 10) t = words.slice(0, 8).join(" ");
  if (t.length > 60) t = t.slice(0, 60).trim();
  return t || null;
}
