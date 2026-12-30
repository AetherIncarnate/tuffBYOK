// Sandboxed code execution for chat code blocks ("Run") and artifacts.
//
// Model/user code NEVER runs in this app's context: it executes inside a
// hidden sandboxed iframe (opaque origin — no access to localStorage, API
// keys, or the parent DOM). Console output is captured in the sandbox and
// posted back to the parent via postMessage, tagged with a per-run id.

export type RunLineKind = "log" | "info" | "warn" | "error";
export interface RunLine {
  kind: RunLineKind;
  text: string;
}

let counter = 0;
export function nextRunId(): string {
  counter += 1;
  return `tuffrun-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Escape `</script` sequences so embedded code cannot break out of the
 *  sandbox document's script element. `\/` is `/` in JS strings/regexes. */
export function escapeScriptClose(s: string): string {
  return s.replace(/<\/script/gi, "<\\/script");
}

/**
 * Build the srcdoc for a plain-JavaScript run. The wrapper captures
 * console.* + window errors, runs the code inside an async IIFE (so
 * top-level await works), and posts each line + a final "done" to the parent.
 */
export function buildRunnerSrcdoc(code: string, id: string): string {
  const safe = escapeScriptClose(code);
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\"></head><body>",
    "<script>",
    `var __runId = ${JSON.stringify(id)};`,
    "function __send(kind, text) { parent.postMessage({ tuffRun: 1, id: __runId, kind: kind, text: String(text == null ? '' : text) }, '*'); }",
    "function __fmt(args) { return args.map(function (a) { if (typeof a === 'string') return a; try { var s = JSON.stringify(a); return s === undefined ? String(a) : s; } catch (e) { return String(a); } }).join(' '); }",
    "['log','info','warn','error'].forEach(function (m) { console[m] = function () { __send(m, __fmt(Array.prototype.slice.call(arguments))); }; });",
    "window.addEventListener('error', function (e) { __send('error', e.message || String(e.error || 'Unknown error')); });",
    "window.addEventListener('unhandledrejection', function (e) { __send('error', 'Unhandled rejection: ' + __fmt([e.reason])); });",
    "(async function () {",
    "  try {",
    safe,
    "  } catch (e) { __send('error', e && e.stack ? String(e.stack).split('\\n')[0] : String(e)); }",
    "  __send('done', '');",
    "})();",
    "</scr" + "ipt></body></html>",
  ].join("\n");
}

/** Best-effort detection of the component an artifact wants rendered. */
export function detectReactRootName(code: string): string | null {
  const patterns = [
    /export\s+default\s+function\s+([A-Za-z_$][\w$]*)/,
    /export\s+default\s+class\s+([A-Za-z_$][\w$]*)/,
    /export\s+default\s+([A-Za-z_$][\w$]*)\s*;?/,
    /\bfunction\s+([A-Z][\w$]*)\s*\(/,
    /\b(?:const|let|var)\s+([A-Z][\w$]*)\s*=/,
  ];
  for (const re of patterns) {
    const m = re.exec(code);
    if (m) return m[1];
  }
  return null;
}

/** Strip ES module syntax so transpiled code can run via new Function(). */
export function stripModuleSyntax(code: string): string {
  return code
    .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, "")
    .replace(/^import\s+['"][^'"]+['"];?\s*$/gm, "")
    .replace(/export\s+default\s+function/g, "function")
    .replace(/export\s+default\s+class/g, "class")
    .replace(/export\s+default\s+[A-Za-z_$][\w$]*\s*;?/g, "")
    .replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, "");
}

/**
 * Build the srcdoc for a React (JSX/TSX) artifact preview. React + Babel
 * load from CDN inside the sandbox; the artifact code is type-stripped and
 * transpiled there, its imports removed (React/hooks are provided as
 * globals), and its default-exported component rendered into #root.
 * Errors and console output surface in small in-frame panels.
 */
export function buildReactPreviewSrcdoc(code: string): string {
  const rootName = detectReactRootName(code);
  const stripped = stripModuleSyntax(code);
  const payload = escapeScriptClose(JSON.stringify(stripped));
  const renderCall = rootName
    ? `;(function(){ ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(${rootName})); })();`
    : "";
  const noRootNote = rootName
    ? ""
    : "showErr('No default-exported component found in this artifact — only its side effects ran.');";
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    "<style>",
    "html,body{margin:0;padding:0;background:#101012;color:#e4e4e7;font-family:system-ui,-apple-system,sans-serif}",
    "#root{min-height:60vh}",
    "#err{display:none;margin:12px;padding:10px 12px;border:1px solid rgba(255,90,90,.35);background:rgba(255,60,60,.08);border-radius:8px;font:12px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-word}",
    "#cons{display:none;margin:0 12px 12px;padding:8px 10px;border:1px solid rgba(255,255,255,.08);border-radius:8px;background:rgba(255,255,255,.03);max-height:140px;overflow:auto;font:11px/1.6 ui-monospace,Menlo,monospace;color:#a1a1aa;white-space:pre-wrap;word-break:break-word}",
    "</style>",
    '<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></scr' + "ipt>",
    '<script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></scr' + "ipt>",
    '<script src="https://unpkg.com/@babel/standalone@7/babel.min.js"></scr' + "ipt>",
    "</head><body>",
    '<div id="root"></div><div id="err"></div><div id="cons"></div>',
    "<script>",
    "(function () {",
    "  var showErr = function (m) { var e = document.getElementById('err'); e.style.display = 'block'; e.textContent += (e.textContent ? '\\n' : '') + m; };",
    "  var clog = function () { var c = document.getElementById('cons'); c.style.display = 'block'; c.textContent += Array.prototype.map.call(arguments, function (a) { try { return typeof a === 'string' ? a : JSON.stringify(a); } catch (e) { return String(a); } }).join(' ') + '\\n'; };",
    "  console.log = clog; console.warn = clog; console.error = clog; console.info = clog;",
    "  window.addEventListener('error', function (ev) { showErr(ev.message || String(ev.error || '')); });",
    "  try {",
    "    if (typeof Babel === 'undefined' || typeof React === 'undefined' || typeof ReactDOM === 'undefined') throw new Error('Preview libraries failed to load — an internet connection is required for the React preview.');",
    `    var __SRC__ = ${payload};`,
    `    var __out = Babel.transform(__SRC__, { filename: 'app.tsx', presets: [['typescript', { isTSX: true, allExtensions: true }], 'react'] }).code;`,
    `    __out += ${JSON.stringify("\n" + renderCall)};`,
    "    new Function('const { useState, useEffect, useRef, useMemo, useCallback, useReducer, useContext, createContext, Fragment, Component, PureComponent, memo, forwardRef } = React;\\n' + __out)();",
    `    ${noRootNote}`,
    "  } catch (e) { showErr(e && e.message ? String(e.message) : String(e)); }",
    "})();",
    "</scr" + "ipt></body></html>",
  ].join("\n");
}
