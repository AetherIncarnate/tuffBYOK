import type { ToolCallRecord } from "./types";

// Tool-call plumbing shared by the provider adapters + chat rendering.
// Adapters normalize every wire format (OpenAI streamed/message tool_calls,
// Anthropic tool_use/server_tool_use blocks, Gemini functionCall parts,
// inline <tool_call> text) into ToolCallRecord[] StreamChunks; the store
// merges them into the live message; the UI renders chips.

export interface ToolCallAccum {
  id?: string;
  name: string;
  args: string;
}

/** Accumulate OpenAI-style streamed tool_call deltas, keyed by delta.index. */
export function applyToolCallDeltas(map: Map<number, ToolCallAccum>, deltas: unknown): void {
  if (!Array.isArray(deltas)) return;
  for (const d of deltas) {
    if (!d || typeof d !== "object") continue;
    const rec = d as Record<string, any>;
    const idx = typeof rec.index === "number" ? rec.index : 0;
    let acc = map.get(idx);
    if (!acc) {
      acc = { name: "", args: "" };
      map.set(idx, acc);
    }
    if (typeof rec.id === "string" && rec.id) acc.id = rec.id;
    const fn = (rec.function ?? rec) as Record<string, any> | undefined;
    if (typeof fn?.name === "string" && fn.name) acc.name = fn.name;
    if (typeof fn?.arguments === "string") acc.args += fn.arguments;
    else if (fn?.arguments != null && typeof fn.arguments === "object") {
      try {
        acc.args = JSON.stringify(fn.arguments);
      } catch {
        /* keep accumulated string */
      }
    }
  }
}

export function toolCallAccumRecords(map: Map<number, ToolCallAccum>): ToolCallRecord[] {
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => {
      const rec: ToolCallRecord = { name: v.name || "(tool)" };
      if (v.id) rec.id = v.id;
      if (v.args) rec.args = v.args;
      return rec;
    });
}

/** Non-streamed shape: tool_calls (or legacy function_call) on choice.message. */
export function toolCallsFromMessage(message: any): ToolCallRecord[] | undefined {
  if (!message || typeof message !== "object") return undefined;
  const out: ToolCallRecord[] = [];
  if (Array.isArray(message.tool_calls)) {
    for (const tc of message.tool_calls) {
      const name = tc?.function?.name ?? tc?.name;
      if (typeof name !== "string" || !name) continue;
      const rawArgs = tc?.function?.arguments ?? tc?.arguments;
      const rec: ToolCallRecord = { name };
      if (typeof tc.id === "string" && tc.id) rec.id = tc.id;
      if (typeof rawArgs === "string") rec.args = rawArgs;
      else if (rawArgs != null) {
        try {
          rec.args = JSON.stringify(rawArgs);
        } catch {
          /* ignore */
        }
      }
      out.push(rec);
    }
  }
  if (!out.length && typeof message.function_call?.name === "string") {
    const rec: ToolCallRecord = { name: message.function_call.name };
    if (typeof message.function_call.arguments === "string") {
      rec.args = message.function_call.arguments;
    }
    out.push(rec);
  }
  return out.length ? out : undefined;
}

/**
 * Merge freshly-streamed tool records into the accumulated list.
 * - Same id → replace/extend in place (Anthropic yields a call at block stop
 *   and later the same id with its result).
 * - Result-only record (no args) → attach to the most recent same-name call
 *   that has no result yet.
 * - Otherwise append.
 */
export function mergeToolCalls(
  existing: ToolCallRecord[],
  incoming: ToolCallRecord[],
): ToolCallRecord[] {
  const out = existing.slice();
  for (const tc of incoming) {
    if (tc.id) {
      const i = out.findIndex((t) => t.id === tc.id);
      if (i >= 0) {
        out[i] = {
          ...out[i],
          ...tc,
          name: tc.name || out[i].name,
          args: tc.args ?? out[i].args,
          result: tc.result ?? out[i].result,
        };
        continue;
      }
    }
    if (tc.result !== undefined && tc.args === undefined) {
      let attached = false;
      for (let i = out.length - 1; i >= 0; i--) {
        if (out[i].name === tc.name && out[i].result === undefined) {
          out[i] = { ...out[i], result: tc.result };
          attached = true;
          break;
        }
      }
      if (attached) continue;
    }
    out.push(tc);
  }
  return out;
}

// ─── Anthropic content-block tracking ────────────────────────────────────────

function summarizeAnthropicContent(content: any): string | undefined {
  if (typeof content === "string") return content || undefined;
  if (Array.isArray(content)) {
    const parts = content
      .map((b: any) => {
        if (typeof b?.text === "string") return b.text;
        try {
          return JSON.stringify(b);
        } catch {
          return "";
        }
      })
      .filter(Boolean);
    const joined = parts.join("\n");
    return joined ? joined.slice(0, 4000) : undefined;
  }
  return undefined;
}

/**
 * Tracks Anthropic streamed content blocks: accumulates input_json_delta
 * partials for tool_use / server_tool_use blocks and surfaces *_tool_result
 * blocks (web search, code execution) as result records matched by id.
 */
export class AnthropicToolTracker {
  private pending = new Map<
    number,
    { id?: string; name: string; kind: "tool" | "server"; args: string }
  >();

  onBlockStart(index: number, block: any): ToolCallRecord | undefined {
    if (!block || typeof block !== "object") return undefined;
    const type = typeof block.type === "string" ? block.type : "";
    if (type === "tool_use" || type === "server_tool_use") {
      this.pending.set(index, {
        id: typeof block.id === "string" ? block.id : undefined,
        name:
          typeof block.name === "string" && block.name
            ? block.name
            : type === "server_tool_use"
              ? "server_tool"
              : "tool",
        kind: type === "server_tool_use" ? "server" : "tool",
        // Anthropic seeds tool_use blocks with input:{} and streams the real
        // JSON via input_json_delta — only seed non-empty inputs.
        args:
          block.input != null &&
          typeof block.input === "object" &&
          Object.keys(block.input).length > 0
            ? JSON.stringify(block.input)
            : "",
      });
      return undefined;
    }
    if (type === "tool_result" || type.endsWith("_tool_result")) {
      const result = summarizeAnthropicContent(block.content);
      if (!result) return undefined;
      return {
        id: typeof block.tool_use_id === "string" ? block.tool_use_id : undefined,
        name: type.replace(/_tool_result$/, "") || "tool",
        result,
        kind: "server",
      };
    }
    return undefined;
  }

  onDelta(index: number, delta: any): void {
    if (delta?.type === "input_json_delta" && typeof delta.partial_json === "string") {
      const p = this.pending.get(index);
      if (p) p.args += delta.partial_json;
    }
  }

  onBlockStop(index: number): ToolCallRecord | undefined {
    const p = this.pending.get(index);
    if (!p) return undefined;
    this.pending.delete(index);
    const rec: ToolCallRecord = { name: p.name, kind: p.kind };
    if (p.id) rec.id = p.id;
    if (p.args) rec.args = p.args;
    return rec;
  }
}

// ─── Inline text tool calls (<tool_call> XML / ```tool_call fences) ──────────

function parseToolCallJson(s: string): ToolCallRecord | undefined {
  try {
    const j = JSON.parse(s);
    const name = j?.name ?? j?.tool?.name;
    if (typeof name !== "string" || !name) return undefined;
    const rawArgs = j?.arguments ?? j?.args ?? j?.input ?? j?.tool?.arguments;
    const rec: ToolCallRecord = { name };
    if (typeof rawArgs === "string") rec.args = rawArgs;
    else if (rawArgs != null) rec.args = JSON.stringify(rawArgs);
    return rec;
  } catch {
    return undefined;
  }
}

function parseToolCallInner(inner: string): ToolCallRecord | undefined {
  const asJson = parseToolCallJson(inner);
  if (asJson) return asJson;
  // Qwen/Hermes XML style: <function=NAME><parameter=KEY>value</parameter>…</function>
  const fn = /<function=([\w.-]+)>([\s\S]*?)<\/function>/.exec(inner);
  if (fn) {
    const params: Record<string, unknown> = {};
    const re = /<parameter=([\w.-]+)>([\s\S]*?)<\/parameter>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(fn[2])) !== null) {
      const val = m[2].trim();
      try {
        params[m[1]] = JSON.parse(val);
      } catch {
        params[m[1]] = val;
      }
    }
    return {
      name: fn[1],
      args: Object.keys(params).length ? JSON.stringify(params) : undefined,
    };
  }
  const invoke = /<invoke\s+name="([^"]+)">([\s\S]*?)<\/invoke>/.exec(inner);
  if (invoke) return { name: invoke[1], args: invoke[2].trim() || undefined };
  return undefined;
}

/**
 * Extract inline tool-call markup from assistant text (Hermes/Qwen
 * `<tool_call>` XML and ```tool_call JSON fences — common when open models
 * are given tools via chat templates). Matched segments are removed from
 * the returned text; unparseable segments are left untouched.
 */
export function extractTextToolCalls(content: string): {
  text: string;
  calls: ToolCallRecord[];
} {
  if (!content || (!content.includes("<tool_call") && !content.includes("```tool_call"))) {
    return { text: content, calls: [] };
  }
  const calls: ToolCallRecord[] = [];
  let text = content;
  text = text.replace(/```tool_call[^\S\r\n]*\r?\n?([\s\S]*?)```/g, (m, inner) => {
    const c = parseToolCallJson(String(inner).trim());
    if (c) {
      calls.push(c);
      return "";
    }
    return m;
  });
  text = text.replace(/<tool_call>([\s\S]*?)<\/tool_call>/g, (m, inner) => {
    const c = parseToolCallInner(String(inner).trim());
    if (c) {
      calls.push(c);
      return "";
    }
    return m;
  });
  if (calls.length) text = text.replace(/\n{3,}/g, "\n\n").trim();
  return { text, calls };
}

/** Pretty-print tool arguments for display (JSON if parseable), capped. */
export function prettyToolArgs(args?: string): string | undefined {
  if (!args) return undefined;
  const s = args.trim();
  if (!s) return undefined;
  let out = s;
  try {
    out = JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    /* keep raw */
  }
  return out.length > 3000 ? out.slice(0, 3000) + "…" : out;
}
