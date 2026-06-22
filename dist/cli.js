#!/usr/bin/env node

// src/cli.tsx
import { execFileSync as execFileSync2 } from "child_process";
import { statSync as statSync2 } from "fs";
import { resolve } from "path";
import process2 from "process";
import { render } from "ink";
import { Command } from "commander";

// src/App.tsx
import { Box as Box11, Static, Text as Text12, useApp, useInput as useInput3, useStdout } from "ink";
import { useCallback, useEffect as useEffect2, useMemo, useRef, useState as useState3 } from "react";

// src/claude/controlChannel.ts
import { randomUUID } from "crypto";

// src/claude/protocol.ts
function buildUserTurn(content) {
  return {
    type: "user",
    session_id: "",
    message: { role: "user", content },
    parent_tool_use_id: null
  };
}
function buildAllowResponse(requestId, originalInput, opts = {}) {
  return {
    type: "control_response",
    response: {
      subtype: "success",
      request_id: requestId,
      response: {
        behavior: "allow",
        updatedInput: opts.updatedInput ?? originalInput,
        decisionClassification: opts.permanent ? "user_permanent" : "user_temporary"
      }
    }
  };
}
function buildDenyResponse(requestId, message, interrupt = false) {
  return {
    type: "control_response",
    response: {
      subtype: "success",
      request_id: requestId,
      response: { behavior: "deny", message, interrupt, decisionClassification: "user_reject" }
    }
  };
}
function buildControlSuccess(requestId, response = {}) {
  return { type: "control_response", response: { subtype: "success", request_id: requestId, response } };
}
function buildControlRequest(requestId, subtype, extra = {}) {
  return { type: "control_request", request_id: requestId, request: { subtype, ...extra } };
}
function ndjsonSafeStringify(value) {
  return JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029") + "\n";
}
function parseLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}
var isSystemInit = (m) => m.type === "system" && m.subtype === "init";
var isAssistant = (m) => m.type === "assistant";
var isUser = (m) => m.type === "user";
var isStreamEvent = (m) => m.type === "stream_event";
var isResult = (m) => m.type === "result";
var isControlRequest = (m) => m.type === "control_request";
function toolResultText(content) {
  if (typeof content === "string") return content;
  return content.map((b) => {
    if (b.type === "text") return b.text;
    return `[${b.type}]`;
  }).join("\n");
}

// src/claude/controlChannel.ts
var ControlChannel = class {
  constructor(proc, timeoutMs = 8e3) {
    this.proc = proc;
    this.timeoutMs = timeoutMs;
  }
  proc;
  timeoutMs;
  pending = /* @__PURE__ */ new Map();
  /** Route an incoming control_response here from the message loop. */
  handleResponse(msg) {
    const id = msg.response?.request_id;
    if (!id) return;
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    clearTimeout(p.timer);
    if (msg.response.subtype === "error") {
      p.reject(new Error(msg.response.error ?? "control_request failed"));
    } else {
      p.resolve(msg.response.response ?? {});
    }
  }
  send(subtype, extra = {}) {
    const id = randomUUID();
    return new Promise((resolve2, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`control_request '${subtype}' timed out`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve: resolve2, reject, timer });
      this.proc.writeRaw(buildControlRequest(id, subtype, extra));
    });
  }
  setModel(model) {
    return this.send("set_model", { model });
  }
  setPermissionMode(mode) {
    return this.send("set_permission_mode", { mode });
  }
  interrupt() {
    return this.send("interrupt");
  }
  /** Reject everything still in flight (e.g. on process exit). */
  dispose() {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error("control channel closed"));
    }
    this.pending.clear();
  }
};

// src/claude/events.ts
import { EventEmitter } from "events";
var EventNormalizer = class _EventNormalizer extends EventEmitter {
  seen = /* @__PURE__ */ new Set();
  seenOrder = [];
  static MAX_SEEN = 1e4;
  on(e, l) {
    return super.on(e, l);
  }
  emit(e, ev) {
    return super.emit(e, ev);
  }
  dedupe(uuid) {
    if (!uuid) return false;
    if (this.seen.has(uuid)) return true;
    this.seen.add(uuid);
    this.seenOrder.push(uuid);
    if (this.seenOrder.length > _EventNormalizer.MAX_SEEN) {
      const old = this.seenOrder.shift();
      if (old) this.seen.delete(old);
    }
    return false;
  }
  handleUnparsed(raw) {
    this.emit("event", { kind: "unparsed", raw });
  }
  handle(msg) {
    if (isStreamEvent(msg)) {
      const ev = msg.event;
      if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) {
        this.emit("event", { kind: "delta", text: ev.delta.text });
      }
      return;
    }
    if (this.dedupe(msg.uuid)) return;
    if (isSystemInit(msg)) {
      this.emit("event", {
        kind: "session",
        sessionId: msg.session_id,
        model: msg.model,
        cwd: msg.cwd,
        tools: msg.tools,
        slashCommands: msg.slash_commands ?? msg.commands,
        permissionMode: msg.permissionMode,
        version: msg.claude_code_version
      });
      return;
    }
    if (msg.type === "system") {
      const sub = msg.subtype;
      if (sub === "compact_boundary") {
        this.emit("event", { kind: "notice", level: "info", text: "context compacted" });
      } else if (sub === "api_retry") {
        this.emit("event", { kind: "notice", level: "warn", text: "waiting for API response \xB7 retrying" });
      }
      return;
    }
    if (isAssistant(msg)) {
      const blocks = msg.message?.content ?? [];
      for (const block of blocks) this.emitBlock(block);
      return;
    }
    if (isUser(msg)) {
      if (msg.isSynthetic) return;
      const content = msg.message?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_result") {
            const b = block;
            this.emit("event", {
              kind: "tool_result",
              toolUseId: b.tool_use_id,
              text: toolResultText(b.content),
              isError: Boolean(b.is_error)
            });
          }
        }
      }
      return;
    }
    if (isResult(msg)) {
      this.emit("event", {
        kind: "result",
        isError: Boolean(msg.is_error),
        costUsd: msg.total_cost_usd,
        durationMs: msg.duration_ms,
        numTurns: msg.num_turns,
        usage: msg.usage,
        text: msg.result,
        subtype: msg.subtype
      });
      this.emit("event", { kind: "turn_end" });
      return;
    }
    if (isControlRequest(msg)) {
      const sub = msg.request?.subtype;
      if (sub === "initialize") {
        this.emit("event", { kind: "initialize", requestId: msg.request_id });
      } else if (sub === "can_use_tool") {
        const r = msg.request;
        this.emit("event", {
          kind: "permission_request",
          requestId: msg.request_id,
          toolName: r.tool_name,
          toolUseId: r.tool_use_id,
          input: r.input ?? {}
        });
      }
      return;
    }
  }
  emitBlock(block) {
    switch (block.type) {
      case "text": {
        const text = block.text;
        if (text) this.emit("event", { kind: "assistant_text", text });
        return;
      }
      case "thinking": {
        const text = block.thinking;
        if (text) this.emit("event", { kind: "thinking", text });
        return;
      }
      case "tool_use": {
        const b = block;
        this.emit("event", { kind: "tool_use", id: b.id, name: b.name, input: b.input ?? {} });
        return;
      }
      default:
        return;
    }
  }
};

// src/claude/process.ts
import { spawn } from "child_process";
import { EventEmitter as EventEmitter2 } from "events";
var ClaudeProcess = class extends EventEmitter2 {
  child = null;
  stdoutBuf = "";
  stderrBuf = "";
  closed = false;
  opts;
  constructor(opts) {
    super();
    this.opts = opts;
  }
  // Typed event helpers ------------------------------------------------------
  on(e, l) {
    return super.on(e, l);
  }
  emit(e, ...args) {
    return super.emit(e, ...args);
  }
  buildArgs() {
    const o = this.opts;
    const args = [
      "-p",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--include-partial-messages",
      "--verbose"
    ];
    if (o.permissionMode) args.push("--permission-mode", o.permissionMode);
    if (o.model) args.push("--model", o.model);
    if (o.resumeSessionId) args.push("--resume", o.resumeSessionId);
    else if (o.continueSession) args.push("--continue");
    if (o.appendSystemPrompt) args.push("--append-system-prompt", o.appendSystemPrompt);
    if (o.extraArgs?.length) args.push(...o.extraArgs);
    return args;
  }
  start() {
    if (this.child) throw new Error("ClaudeProcess already started");
    const bin = this.opts.bin ?? "claude";
    const child = spawn(bin, this.buildArgs(), {
      cwd: this.opts.cwd,
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"]
    });
    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => this.onStdout(chunk));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      this.stderrBuf += chunk;
      this.emit("stderr", chunk);
    });
    child.on("error", (err) => this.emit("error", err));
    child.on("exit", (code, signal) => {
      const tail = this.stdoutBuf.trim();
      if (tail) this.dispatchLine(tail);
      this.stdoutBuf = "";
      this.emit("exit", code, signal);
    });
  }
  onStdout(chunk) {
    this.stdoutBuf += chunk;
    let idx;
    while ((idx = this.stdoutBuf.indexOf("\n")) !== -1) {
      const line = this.stdoutBuf.slice(0, idx);
      this.stdoutBuf = this.stdoutBuf.slice(idx + 1);
      this.dispatchLine(line);
    }
  }
  dispatchLine(line) {
    if (!line.trim()) return;
    const msg = parseLine(line);
    if (msg) this.emit("message", msg, line);
    else this.emit("unparsed", line);
  }
  /** Send a user turn (NDJSON). Safe to call mid-turn; the CLI serializes. */
  writeUserTurn(content) {
    this.writeRaw(buildUserTurn(content));
  }
  /** Write any control/input object as one NDJSON line. */
  writeRaw(value) {
    if (!this.child || this.closed) return;
    this.child.stdin.write(ndjsonSafeStringify(value));
  }
  /** Keep-alive ping to prevent idle timeout. Ignored by the CLI. */
  keepAlive() {
    this.writeRaw({ type: "keep_alive" });
  }
  get stderrText() {
    return this.stderrBuf;
  }
  get pid() {
    return this.child?.pid;
  }
  /** Graceful shutdown: close stdin (EOF) so the CLI finishes & exits. */
  close() {
    if (!this.child || this.closed) return;
    this.closed = true;
    try {
      this.child.stdin.end();
    } catch {
    }
  }
  /** Hard stop (used as the interrupt fallback). */
  kill(signal = "SIGTERM") {
    this.closed = true;
    this.child?.kill(signal);
  }
};

// src/ui/theme.ts
import chalk from "chalk";
var COLORS = {
  accent: "#d97757",
  // Claude terracotta — borders, headings, prompt
  accentSoft: "#e0a589",
  text: "#e8e6e3",
  dim: "#8c8782",
  success: "#7fb685",
  error: "#e06c6c",
  warn: "#d8a657",
  tool: "#7fa8d9",
  thinking: "#a98bd0"
};
var c = {
  accent: chalk.hex(COLORS.accent),
  accentBold: chalk.hex(COLORS.accent).bold,
  accentSoft: chalk.hex(COLORS.accentSoft),
  text: chalk.hex(COLORS.text),
  dim: chalk.hex(COLORS.dim),
  success: chalk.hex(COLORS.success),
  error: chalk.hex(COLORS.error),
  warn: chalk.hex(COLORS.warn),
  tool: chalk.hex(COLORS.tool),
  thinking: chalk.hex(COLORS.thinking),
  bold: chalk.bold,
  italic: chalk.italic,
  inverse: chalk.inverse
};
function detectUnicode() {
  if (process.env.CCUI_ASCII === "1") return false;
  const locale = process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || "";
  if (/UTF-?8/i.test(locale)) return true;
  return process.platform !== "win32";
}
var UNICODE = detectUnicode();
var glyphs = UNICODE ? {
  bar: "\u2502",
  barHeavy: "\u2503",
  prompt: "\u203A",
  bullet: "\u2022",
  arrow: "\u2192",
  chevron: "\u276F",
  check: "\u2713",
  cross: "\u2717",
  dot: "\u25CF",
  ring: "\u25CC",
  tool: "\u2692",
  spark: "\u2736",
  ellipsis: "\u2026",
  cornerTL: "\u256D",
  cornerTR: "\u256E",
  cornerBL: "\u2570",
  cornerBR: "\u256F",
  h: "\u2500",
  v: "\u2502"
} : {
  bar: "|",
  barHeavy: "|",
  prompt: ">",
  bullet: "*",
  arrow: "->",
  chevron: ">",
  check: "v",
  cross: "x",
  dot: "o",
  ring: "o",
  tool: "#",
  spark: "*",
  ellipsis: "...",
  cornerTL: "+",
  cornerTR: "+",
  cornerBL: "+",
  cornerBR: "+",
  h: "-",
  v: "|"
};
var SPINNER_FRAMES = UNICODE ? ["\u280B", "\u2819", "\u2839", "\u2838", "\u283C", "\u2834", "\u2826", "\u2827", "\u2807", "\u280F"] : ["-", "\\", "|", "/"];
var MASCOT = ["  \u259F\u2588\u2588\u2599  ", "  \u2588\u2596\u2597\u2588  ", "  \u259C\u2588\u2588\u259B  "];
var MASCOT_ASCII = ["  ____  ", " |o  o| ", " |____| "];

// src/commands/registry.ts
var COMMANDS = [
  { name: "help", aliases: ["?"], desc: "show this help", run: (_a, c2) => c2.help() },
  { name: "exit", aliases: ["quit", "q"], desc: "quit ccui", run: (_a, c2) => c2.exit() },
  { name: "clear", desc: "clear the scrollback", run: (_a, c2) => c2.clear() },
  {
    name: "model",
    usage: "/model <opus|sonnet|haiku|fable|id>",
    desc: "switch model for the next turn",
    run: (a, c2) => a[0] ? c2.setModel(a[0]) : c2.notice("warn", "usage: /model <alias|id>")
  },
  { name: "sessions", aliases: ["ls"], desc: "list resumable sessions for this dir", run: (_a, c2) => c2.listSessions() },
  {
    name: "resume",
    usage: "/resume [sessionId]",
    desc: "resume a session (omit id to pick the latest)",
    run: (a, c2) => c2.resume(a[0])
  },
  { name: "new", desc: "start a fresh session", run: (_a, c2) => c2.newSession() },
  { name: "diff", usage: "/diff [full]", desc: "show git diff (stat, or full)", run: (a, c2) => c2.diff(a[0] === "full") },
  { name: "status", desc: "show session + repo status", run: (_a, c2) => c2.status() },
  { name: "safe", desc: "require approval before each tool action", run: (_a, c2) => c2.setMode("safe") },
  { name: "auto", desc: "autonomous mode (no approval prompts)", run: (_a, c2) => c2.setMode("auto") },
  { name: "interrupt", aliases: ["stop"], desc: "stop the current turn", run: (_a, c2) => c2.interrupt() },
  { name: "export", desc: "write a redacted markdown transcript", run: (_a, c2) => c2.exportSession() }
];
var BY_NAME = /* @__PURE__ */ new Map();
for (const cmd of COMMANDS) {
  BY_NAME.set(cmd.name, cmd);
  for (const a of cmd.aliases ?? []) BY_NAME.set(a, cmd);
}
function isSlash(input) {
  return input.trimStart().startsWith("/");
}
function dispatch(input, ctx) {
  const trimmed = input.trim().slice(1);
  const [name, ...args] = trimmed.split(/\s+/);
  if (!name) return false;
  const cmd = BY_NAME.get(name.toLowerCase());
  if (!cmd) {
    ctx.notice("warn", `unknown command: /${name} ${glyphs.bullet} try /help`);
    return true;
  }
  cmd.run(args, ctx);
  return true;
}
function helpText() {
  const lines = COMMANDS.map((c2) => {
    const label = c2.usage ?? `/${c2.name}`;
    return `  ${label.padEnd(28)} ${c2.desc}`;
  });
  return ["Commands:", ...lines].join("\n");
}

// src/repo/context.ts
import { execFileSync } from "child_process";
import { existsSync } from "fs";
import { join } from "path";
function git(cwd, args) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return void 0;
  }
}
function detectPackageManager(cwd) {
  if (existsSync(join(cwd, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(cwd, "yarn.lock"))) return "yarn";
  if (existsSync(join(cwd, "bun.lockb"))) return "bun";
  if (existsSync(join(cwd, "package-lock.json"))) return "npm";
  if (existsSync(join(cwd, "requirements.txt")) || existsSync(join(cwd, "pyproject.toml"))) return "pip";
  if (existsSync(join(cwd, "Cargo.toml"))) return "cargo";
  if (existsSync(join(cwd, "go.mod"))) return "go";
  return void 0;
}
function getRepoContext(cwd) {
  const branch = git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const status = git(cwd, ["status", "--porcelain"]);
  return {
    branch: branch && branch !== "HEAD" ? branch : void 0,
    dirty: Boolean(status && status.length > 0),
    packageManager: detectPackageManager(cwd)
  };
}
function gitDiff(cwd, stat = true) {
  return git(cwd, stat ? ["diff", "--stat"] : ["diff"]) ?? "";
}

// src/session/store.ts
import { mkdirSync, writeFileSync } from "fs";
import { join as join2 } from "path";

// src/util/redact.ts
var PATTERNS = [
  // Anthropic keys / OAuth tokens
  [/sk-ant-[A-Za-z0-9_-]{6,}/g, "sk-ant-***"],
  [/\b[A-Za-z0-9_-]*oauth[A-Za-z0-9_-]*\b/gi, "***oauth***"],
  // Bearer headers
  [/Bearer\s+[A-Za-z0-9._-]{6,}/g, "Bearer ***"]
];
function redact(input) {
  let out = input;
  for (const [re, repl] of PATTERNS) out = out.replace(re, repl);
  const tok = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  if (tok && tok.length >= 6) out = out.split(tok).join("***token***");
  return out;
}
function hasToken() {
  return Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim());
}

// src/session/store.ts
function ts() {
  return (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
}
function itemToMarkdown(item) {
  switch (item.kind) {
    case "user":
      return `
### \u203A ${redact(item.text)}
`;
    case "assistant":
      return `
${redact(item.text)}
`;
    case "thinking":
      return `
> _thinking:_ ${redact(item.text.replace(/\n/g, " "))}
`;
    case "tool": {
      const args = redact(JSON.stringify(item.input));
      const res = item.result ? `

\`\`\`
${redact(item.result.text).slice(0, 2e3)}
\`\`\`` : "";
      return `
- **${item.name}** \`${args.slice(0, 200)}\`${res}
`;
    }
    case "result":
      return `
_${item.subtype} \xB7 ${item.durationMs ? (item.durationMs / 1e3).toFixed(1) + "s" : ""} ${item.costUsd != null ? "\xB7 $" + item.costUsd.toFixed(4) : ""}_
`;
    case "notice":
      return `
_(${item.level}) ${redact(item.text)}_
`;
    default:
      return "";
  }
}
function exportTranscript(cwd, items, meta) {
  const dir = join2(cwd, ".ccui", "exports");
  mkdirSync(dir, { recursive: true });
  const path = join2(dir, `${ts()}.md`);
  const header = [
    `# ccui session export`,
    ``,
    `- session: \`${meta.sessionId ?? "n/a"}\``,
    `- model: ${meta.model ?? "default"}`,
    `- exported: ${(/* @__PURE__ */ new Date()).toISOString()}`,
    ``,
    `---`
  ].join("\n");
  writeFileSync(path, header + "\n" + items.map(itemToMarkdown).join(""), "utf8");
  return path;
}

// src/session/transcripts.ts
import { existsSync as existsSync2, readFileSync, readdirSync, statSync } from "fs";
import { homedir } from "os";
import { join as join3 } from "path";
function projectsDir() {
  const base = process.env.CLAUDE_CONFIG_DIR || join3(homedir(), ".claude");
  return join3(base, "projects");
}
function sanitize(cwd) {
  return cwd.replace(/[^a-zA-Z0-9]/g, "-");
}
function parseTranscriptHead(path) {
  const out = {};
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return out;
  }
  const lines = text.split("\n").slice(0, 200);
  for (const line of lines) {
    if (!line.trim()) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    if (!out.cwd && typeof obj.cwd === "string") out.cwd = obj.cwd;
    if (!out.gitBranch && typeof obj.gitBranch === "string") out.gitBranch = obj.gitBranch;
    if (!out.summary && obj.type === "summary" && typeof obj.summary === "string") out.summary = obj.summary;
    if (!out.firstPrompt && obj.type === "user") {
      const msg = obj.message;
      if (typeof msg?.content === "string") out.firstPrompt = msg.content.slice(0, 120);
    }
    if (out.summary && out.firstPrompt && out.cwd) break;
  }
  return out;
}
function candidateDirs(cwd) {
  const root = projectsDir();
  if (!existsSync2(root)) return [];
  const exact = join3(root, sanitize(cwd));
  const dirs = [];
  if (existsSync2(exact)) dirs.push(exact);
  try {
    for (const name of readdirSync(root)) {
      const full = join3(root, name);
      if (full !== exact && statSync(full).isDirectory()) dirs.push(full);
    }
  } catch {
  }
  return dirs;
}
function listSessions(cwd, limit = 20) {
  const out = [];
  const exactDir = join3(projectsDir(), sanitize(cwd));
  for (const dir of candidateDirs(cwd)) {
    let files;
    try {
      files = readdirSync(dir).filter((f) => f.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const f of files) {
      const path = join3(dir, f);
      let mtime = 0;
      try {
        mtime = statSync(path).mtimeMs;
      } catch {
        continue;
      }
      const head = parseTranscriptHead(path);
      if (dir !== exactDir && head.cwd !== cwd) continue;
      out.push({ sessionId: f.replace(/\.jsonl$/, ""), lastModified: mtime, ...head });
    }
  }
  return out.sort((a, b) => b.lastModified - a.lastModified).slice(0, limit);
}

// src/ui/InputBox.tsx
import { Box, Text } from "ink";
import TextInput from "ink-text-input";
import { jsx, jsxs } from "react/jsx-runtime";
function InputBox({ value, onChange, onSubmit, busy, placeholder }) {
  return /* @__PURE__ */ jsxs(Box, { flexDirection: "column", children: [
    /* @__PURE__ */ jsxs(Box, { borderStyle: "round", borderColor: COLORS.accent, paddingX: 1, children: [
      /* @__PURE__ */ jsxs(Text, { color: COLORS.accent, children: [
        glyphs.chevron,
        " "
      ] }),
      /* @__PURE__ */ jsx(
        TextInput,
        {
          value,
          onChange,
          onSubmit,
          placeholder: placeholder ?? "type a task, or /help",
          showCursor: !busy
        }
      )
    ] }),
    /* @__PURE__ */ jsx(Box, { paddingX: 1, children: /* @__PURE__ */ jsx(Text, { children: busy ? c.dim(`${glyphs.dot} working ${glyphs.ellipsis} press esc to interrupt`) : c.dim(`enter ${glyphs.arrow} send  ${glyphs.bullet}  / ${glyphs.arrow} commands  ${glyphs.bullet}  \u2191 history`) }) })
  ] });
}

// src/ui/ItemView.tsx
import { Box as Box6, Text as Text6 } from "ink";

// src/ui/Diff.tsx
import { Box as Box2, Text as Text2 } from "ink";
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function colorLine(line) {
  if (line.startsWith("+++") || line.startsWith("---")) return c.dim(line);
  if (line.startsWith("@@")) return c.tool(line);
  if (line.startsWith("diff ") || line.startsWith("index ")) return c.dim(line);
  if (line.startsWith("+")) return c.success(line);
  if (line.startsWith("-")) return c.error(line);
  return c.text(line);
}
function colorStat(line) {
  return line.replace(/\+/g, (m) => c.success(m)).replace(/-/g, (m) => c.error(m));
}
function Diff({ text, stat }) {
  const trimmed = text.trimEnd();
  if (!trimmed) {
    return /* @__PURE__ */ jsx2(Box2, { marginTop: 1, children: /* @__PURE__ */ jsx2(Text2, { children: c.dim(`${glyphs.bar} no changes in working tree`) }) });
  }
  const lines = trimmed.split("\n");
  const MAX = 400;
  const shown = lines.slice(0, MAX);
  const overflow = lines.length - shown.length;
  return /* @__PURE__ */ jsxs2(Box2, { flexDirection: "column", marginTop: 1, children: [
    /* @__PURE__ */ jsx2(Text2, { children: c.accentBold(`${glyphs.bullet} git diff${stat ? " --stat" : ""}`) }),
    shown.map((l, i) => (
      // eslint-disable-next-line react/no-array-index-key
      /* @__PURE__ */ jsx2(Text2, { children: stat ? colorStat(l) : colorLine(l) }, i)
    )),
    overflow > 0 ? /* @__PURE__ */ jsx2(Text2, { children: c.dim(`${glyphs.ellipsis} +${overflow} more lines (run \`git diff\` for full)`) }) : null
  ] });
}

// src/ui/Message.tsx
import { Box as Box3, Text as Text3 } from "ink";

// src/util/markdown.ts
import { highlight } from "cli-highlight";
import { marked } from "marked";
var PLAIN_SAMPLE = 600;
var MD_MARKERS = /[*_`#>\-\[\]]|\d+\./;
function looksPlain(md) {
  return !MD_MARKERS.test(md.slice(0, PLAIN_SAMPLE));
}
function highlightCode(code, lang) {
  try {
    return highlight(code, { language: lang || void 0, ignoreIllegals: true });
  } catch {
    return code;
  }
}
function renderInline(text) {
  return text.replace(/\*\*([^*]+)\*\*/g, (_, m) => c.bold(m)).replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, (_, m) => c.italic(m)).replace(/`([^`]+)`/g, (_, m) => c.accentSoft(m));
}
function renderToken(tok) {
  switch (tok.type) {
    case "heading": {
      const depth = tok.depth ?? 1;
      const text = renderInline(String(tok.text ?? ""));
      const prefix = glyphs.bullet.repeat(Math.min(depth, 3));
      return c.accentBold(`${prefix} ${text}`) + "\n";
    }
    case "paragraph":
      return renderInline(String(tok.text ?? "")) + "\n";
    case "text":
      return renderInline(String(tok.text ?? ""));
    case "code": {
      const code = String(tok.text ?? "");
      const lang = tok.lang ? String(tok.lang) : void 0;
      const body = highlightCode(code, lang);
      const gutter = c.dim(glyphs.bar + " ");
      const indented = body.split("\n").map((l) => gutter + l).join("\n");
      return indented + "\n";
    }
    case "blockquote": {
      const inner = tok.tokens?.map(renderToken).join("") ?? String(tok.text ?? "");
      return inner.split("\n").map((l) => l ? c.dim(glyphs.bar + " ") + l : l).join("\n");
    }
    case "list": {
      const items = tok.items ?? [];
      const ordered = Boolean(tok.ordered);
      return items.map((it, i) => {
        const marker = ordered ? c.accent(`${i + 1}.`) : c.accent(glyphs.bullet);
        const text = renderInline(String(it.text ?? ""));
        return `  ${marker} ${text}`;
      }).join("\n") + "\n";
    }
    case "hr":
      return c.dim(glyphs.h.repeat(24)) + "\n";
    case "space":
      return "\n";
    default:
      return tok.text ? renderInline(String(tok.text)) + "\n" : "";
  }
}
function renderMarkdown(md) {
  if (!md) return "";
  if (looksPlain(md)) return c.text(md);
  let tokens;
  try {
    tokens = marked.lexer(md);
  } catch {
    return c.text(md);
  }
  return tokens.map(renderToken).join("").replace(/\n{3,}/g, "\n\n").trimEnd();
}

// src/ui/Message.tsx
import { jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
function UserMessage({ text }) {
  return /* @__PURE__ */ jsxs3(Box3, { flexDirection: "row", marginTop: 1, children: [
    /* @__PURE__ */ jsx3(Text3, { children: c.accentBold(`${glyphs.chevron} `) }),
    /* @__PURE__ */ jsx3(Box3, { flexGrow: 1, children: /* @__PURE__ */ jsx3(Text3, { children: c.text(text) }) })
  ] });
}
function AssistantMessage({ text }) {
  return /* @__PURE__ */ jsx3(Box3, { flexDirection: "column", marginTop: 1, children: /* @__PURE__ */ jsx3(Text3, { children: renderMarkdown(text) }) });
}
function ThinkingMessage({ text }) {
  const lines = text.trim().split("\n");
  return /* @__PURE__ */ jsx3(Box3, { flexDirection: "column", marginTop: 1, children: lines.map((l, i) => (
    // eslint-disable-next-line react/no-array-index-key
    /* @__PURE__ */ jsx3(Text3, { children: c.thinking(`${glyphs.bar} `) + c.dim(l) }, i)
  )) });
}
function StreamingMessage({ text }) {
  return /* @__PURE__ */ jsx3(Box3, { flexDirection: "column", marginTop: 1, children: /* @__PURE__ */ jsx3(Text3, { children: c.text(text) }) });
}

// src/ui/Notice.tsx
import { Box as Box4, Text as Text4 } from "ink";
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
function Notice({ level, text }) {
  const color = level === "error" ? c.error : level === "warn" ? c.warn : c.dim;
  return /* @__PURE__ */ jsx4(Box4, { marginTop: 1, children: /* @__PURE__ */ jsx4(Text4, { children: color(`${glyphs.bar} ${text}`) }) });
}
function ResultFooter({ isError, costUsd, durationMs, numTurns, tokens, subtype }) {
  const bits = [];
  if (typeof durationMs === "number") bits.push(`${(durationMs / 1e3).toFixed(1)}s`);
  if (typeof numTurns === "number") bits.push(`${numTurns} turns`);
  if (typeof tokens === "number" && tokens > 0) bits.push(`${tokens} tok`);
  if (typeof costUsd === "number") bits.push(`$${costUsd.toFixed(4)}`);
  const label = isError ? c.error(`${glyphs.cross} ${subtype}`) : c.success(`${glyphs.check} done`);
  return /* @__PURE__ */ jsx4(Box4, { marginTop: 1, children: /* @__PURE__ */ jsxs4(Text4, { children: [
    c.dim(glyphs.bar + " "),
    label,
    bits.length ? c.dim(`  ${glyphs.bullet} ${bits.join(`  ${glyphs.bullet} `)}`) : ""
  ] }) });
}

// src/ui/ToolCard.tsx
import { Box as Box5, Text as Text5 } from "ink";
import { jsx as jsx5, jsxs as jsxs5 } from "react/jsx-runtime";
function summarizeToolInput(name, input) {
  const s = (k) => typeof input[k] === "string" ? input[k] : void 0;
  switch (name) {
    case "Bash":
      return s("command") ?? "";
    case "Read":
    case "Edit":
    case "Write":
    case "NotebookEdit":
      return s("file_path") ?? s("path") ?? "";
    case "Grep":
      return s("pattern") ?? s("query") ?? "";
    case "Glob":
      return s("pattern") ?? "";
    case "WebFetch":
      return s("url") ?? "";
    case "WebSearch":
      return s("query") ?? "";
    case "Task":
      return s("description") ?? s("prompt") ?? "";
    default: {
      const first = Object.values(input).find((v) => typeof v === "string");
      return first ?? (Object.keys(input).length ? JSON.stringify(input).slice(0, 80) : "");
    }
  }
}
function clampPreview(text, maxLines = 6, maxCols = 200) {
  const lines = text.split("\n");
  const shown = lines.slice(0, maxLines).map((l) => l.length > maxCols ? l.slice(0, maxCols) + glyphs.ellipsis : l);
  if (lines.length > maxLines) shown.push(c.dim(`${glyphs.ellipsis} +${lines.length - maxLines} more lines`));
  return shown.join("\n");
}
function ToolCard({ name, input, result }) {
  const summary = summarizeToolInput(name, input);
  const pending = !result;
  const icon = pending ? c.warn(glyphs.ring) : result.isError ? c.error(glyphs.cross) : c.success(glyphs.check);
  return /* @__PURE__ */ jsxs5(Box5, { flexDirection: "column", marginTop: 1, children: [
    /* @__PURE__ */ jsxs5(Text5, { children: [
      icon,
      " ",
      c.tool(glyphs.tool + " " + name),
      " ",
      summary ? c.dim(summary) : ""
    ] }),
    result && result.text.trim() ? /* @__PURE__ */ jsx5(Box5, { flexDirection: "column", paddingLeft: 2, children: /* @__PURE__ */ jsx5(Text5, { children: c.dim(clampPreview(result.text.trim())) }) }) : null
  ] });
}

// src/ui/ItemView.tsx
import { jsx as jsx6 } from "react/jsx-runtime";
function ItemView({ item }) {
  switch (item.kind) {
    case "user":
      return /* @__PURE__ */ jsx6(UserMessage, { text: item.text });
    case "assistant":
      return /* @__PURE__ */ jsx6(AssistantMessage, { text: item.text });
    case "thinking":
      return /* @__PURE__ */ jsx6(ThinkingMessage, { text: item.text });
    case "tool":
      return /* @__PURE__ */ jsx6(ToolCard, { name: item.name, input: item.input, result: item.result });
    case "notice":
      return /* @__PURE__ */ jsx6(Notice, { level: item.level, text: item.text });
    case "diff":
      return /* @__PURE__ */ jsx6(Diff, { text: item.text, stat: item.stat });
    case "result":
      return /* @__PURE__ */ jsx6(
        ResultFooter,
        {
          isError: item.isError,
          costUsd: item.costUsd,
          durationMs: item.durationMs,
          numTurns: item.numTurns,
          tokens: item.tokens,
          subtype: item.subtype
        }
      );
    case "raw":
      return /* @__PURE__ */ jsx6(Box6, { marginTop: 1, children: /* @__PURE__ */ jsx6(Text6, { children: c.dim(`${glyphs.bar} ${item.text}`) }) });
    default:
      return null;
  }
}

// src/ui/PermissionPrompt.tsx
import { Box as Box7, Text as Text7, useInput } from "ink";
import { jsxs as jsxs6 } from "react/jsx-runtime";
function PermissionPrompt({ toolName, input, onDecision }) {
  useInput((inputChar, key) => {
    if (inputChar === "y" || key.return) onDecision("allow");
    else if (inputChar === "a") onDecision("always");
    else if (inputChar === "d" || key.escape) onDecision("deny");
  });
  const summary = summarizeToolInput(toolName, input);
  return /* @__PURE__ */ jsxs6(Box7, { flexDirection: "column", borderStyle: "round", borderColor: COLORS.warn, paddingX: 1, marginTop: 1, children: [
    /* @__PURE__ */ jsxs6(Text7, { children: [
      c.warn(`${glyphs.ring} approve `),
      c.tool(toolName),
      " ",
      summary ? c.dim(summary) : ""
    ] }),
    /* @__PURE__ */ jsxs6(Text7, { children: [
      c.success("[y]"),
      " ",
      c.dim("allow once"),
      "   ",
      c.accent("[a]"),
      " ",
      c.dim("always allow"),
      "   ",
      c.error("[d]"),
      " ",
      c.dim("deny")
    ] })
  ] });
}

// src/ui/Select.tsx
import { Box as Box8, Text as Text8, useInput as useInput2 } from "ink";
import { useState } from "react";
import { jsx as jsx7, jsxs as jsxs7 } from "react/jsx-runtime";
function Select({ title, items, onSelect, onCancel, height = 8 }) {
  const [index, setIndex] = useState(0);
  useInput2((input, key) => {
    if (key.escape || key.ctrl && input === "c") {
      onCancel();
      return;
    }
    if (key.upArrow || input === "k") {
      setIndex((i) => (i - 1 + items.length) % items.length);
      return;
    }
    if (key.downArrow || input === "j") {
      setIndex((i) => (i + 1) % items.length);
      return;
    }
    if (key.return) {
      const item = items[index];
      if (item) onSelect(item.value);
      return;
    }
  });
  if (items.length === 0) {
    return /* @__PURE__ */ jsxs7(Box8, { flexDirection: "column", borderStyle: "round", borderColor: "gray", paddingX: 1, marginTop: 1, children: [
      /* @__PURE__ */ jsx7(Text8, { children: c.accentBold(title) }),
      /* @__PURE__ */ jsx7(Text8, { children: c.dim("  (nothing to show)") }),
      /* @__PURE__ */ jsx7(Text8, { children: c.dim(`  esc ${glyphs.arrow} cancel`) })
    ] });
  }
  const half = Math.floor(height / 2);
  let start = Math.max(0, index - half);
  const end = Math.min(items.length, start + height);
  start = Math.max(0, end - height);
  const slice = items.slice(start, end);
  return /* @__PURE__ */ jsxs7(Box8, { flexDirection: "column", borderStyle: "round", borderColor: "gray", paddingX: 1, marginTop: 1, children: [
    /* @__PURE__ */ jsx7(Text8, { children: c.accentBold(title) }),
    start > 0 ? /* @__PURE__ */ jsx7(Text8, { children: c.dim(`  ${glyphs.ellipsis} ${start} more above`) }) : null,
    slice.map((item, i) => {
      const realIndex = start + i;
      const active = realIndex === index;
      const pointer = active ? c.accent(glyphs.chevron) : " ";
      const label = active ? c.accentBold(item.label) : c.text(item.label);
      const hint = item.hint ? c.dim(`  ${item.hint}`) : "";
      return /* @__PURE__ */ jsxs7(Text8, { children: [
        pointer,
        " ",
        label,
        hint
      ] }, item.label + realIndex);
    }),
    end < items.length ? /* @__PURE__ */ jsx7(Text8, { children: c.dim(`  ${glyphs.ellipsis} ${items.length - end} more below`) }) : null,
    /* @__PURE__ */ jsx7(Text8, { children: c.dim(`  ${glyphs.arrow} \u2191\u2193 move ${glyphs.bullet} enter select ${glyphs.bullet} esc cancel`) })
  ] });
}

// src/ui/Spinner.tsx
import { Text as Text9 } from "ink";
import { useEffect, useState as useState2 } from "react";
import { jsx as jsx8 } from "react/jsx-runtime";
function Spinner({ label = "working", startedAt, tokens }) {
  const [frame, setFrame] = useState2(0);
  const [, setTick] = useState2(0);
  useEffect(() => {
    const id = setInterval(() => {
      setFrame((f) => (f + 1) % SPINNER_FRAMES.length);
      setTick((t) => t + 1);
    }, 90);
    return () => clearInterval(id);
  }, []);
  const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1e3));
  const spin = SPINNER_FRAMES[frame] ?? glyphs.dot;
  const parts = [c.accent(spin), c.dim(label + glyphs.ellipsis), c.dim(`${elapsed}s`)];
  if (typeof tokens === "number" && tokens > 0) parts.push(c.dim(`${glyphs.bullet} ${tokens} tok`));
  parts.push(c.dim(`${glyphs.bullet} esc to interrupt`));
  return /* @__PURE__ */ jsx8(Text9, { children: parts.join(" ") });
}

// src/ui/StatusBar.tsx
import { Box as Box9, Text as Text10 } from "ink";
import { jsx as jsx9, jsxs as jsxs8 } from "react/jsx-runtime";
var MODE_LABEL = {
  auto: "auto",
  safe: "safe",
  plan: "plan",
  edits: "accept-edits"
};
function StatusBar({ mode, model, branch, lastCostUsd, connected }) {
  const dot = connected ? c.success(glyphs.dot) : c.error(glyphs.dot);
  const left = [
    c.accentBold(`${glyphs.chevron}${glyphs.chevron}`),
    c.accent(`${MODE_LABEL[mode]} mode`),
    c.dim(glyphs.bullet),
    c.text(model),
    branch ? c.dim(`${glyphs.bullet} ${branch}`) : "",
    typeof lastCostUsd === "number" ? c.dim(`${glyphs.bullet} $${lastCostUsd.toFixed(4)}`) : ""
  ].filter(Boolean).join(" ");
  const right = c.dim(`${dot} ${connected ? "live" : "offline"} ${glyphs.bullet} /help ${glyphs.bullet} ctrl+c exit`);
  return /* @__PURE__ */ jsxs8(Box9, { justifyContent: "space-between", children: [
    /* @__PURE__ */ jsx9(Text10, { children: left }),
    /* @__PURE__ */ jsx9(Text10, { children: right })
  ] });
}

// src/ui/WelcomeBanner.tsx
import { Box as Box10, Text as Text11 } from "ink";

// src/util/box.ts
import stringWidth from "string-width";
import stripAnsi from "strip-ansi";
function padTo(s, width) {
  const w = stringWidth(s);
  if (w === width) return s;
  if (w < width) return s + " ".repeat(width - w);
  return truncate(s, width);
}
function truncate(s, width) {
  if (stringWidth(s) <= width) return s;
  const plain = stripAnsi(s);
  if (width <= 1) return glyphs.ellipsis.slice(0, width);
  let out = "";
  let w = 0;
  for (const ch of plain) {
    const cw = stringWidth(ch);
    if (w + cw > width - 1) break;
    out += ch;
    w += cw;
  }
  return out + glyphs.ellipsis;
}
function drawPanel({ title, innerWidth, rows }) {
  const pad = innerWidth;
  const lineW = pad;
  const top = (() => {
    if (title) {
      const label = ` ${title} `;
      const labelW = stringWidth(label);
      const remaining = Math.max(0, pad + 2 - 2 - labelW);
      return c.accent(glyphs.cornerTL + glyphs.h) + c.accentBold(label) + c.accent(glyphs.h.repeat(remaining) + glyphs.cornerTR);
    }
    return c.accent(glyphs.cornerTL + glyphs.h.repeat(pad + 2) + glyphs.cornerTR);
  })();
  const bottom = c.accent(glyphs.cornerBL + glyphs.h.repeat(pad + 2) + glyphs.cornerBR);
  const body = rows.map((r) => c.accent(glyphs.v) + " " + padTo(r, lineW) + " " + c.accent(glyphs.v)).join("\n");
  return [top, body, bottom].join("\n");
}
function twoCol(left, right, leftW, gap, rightW) {
  return padTo(left, leftW) + " ".repeat(gap) + padTo(right, rightW);
}

// src/ui/WelcomeBanner.tsx
import { jsx as jsx10 } from "react/jsx-runtime";
function shortCwd(cwd) {
  const home = process.env.HOME;
  if (home && cwd.startsWith(home)) return "~" + cwd.slice(home.length);
  return cwd;
}
function WelcomeBanner({ width, version, model, permissionMode, cwd }) {
  const inner = Math.max(30, Math.min(width - 4, 96));
  const mascot = UNICODE ? MASCOT : MASCOT_ASCII;
  const tips = [
    c.accentBold("Getting started"),
    c.dim(`${glyphs.bullet} type a task \u2014 `) + c.text('"analyze this repo"'),
    c.dim(`${glyphs.bullet} `) + c.text("/help") + c.dim(" commands  ") + c.text("/model") + c.dim(" switch model"),
    c.dim(`${glyphs.bullet} `) + c.text("/safe") + c.dim(" approve each action  ") + c.text("/sessions") + c.dim(" resume"),
    "",
    c.accentSoft(`${glyphs.spark} token-only \xB7 no browser login`)
  ];
  const modeLabel = permissionMode === "bypassPermissions" ? "auto" : permissionMode;
  let rows;
  if (inner >= 62) {
    const leftW = 26;
    const gap = 3;
    const rightW = inner - leftW - gap;
    const left = [
      c.bold(c.text("Welcome to ") + c.accentBold("ccui")),
      "",
      c.accent(mascot[0] ?? ""),
      c.accent(mascot[1] ?? ""),
      c.accent(mascot[2] ?? ""),
      "",
      c.dim(`${model} \xB7 ${modeLabel} mode`),
      c.dim(shortCwd(cwd))
    ];
    const n = Math.max(left.length, tips.length);
    rows = [];
    for (let i = 0; i < n; i++) {
      rows.push(twoCol(left[i] ?? "", tips[i] ?? "", leftW, gap, rightW));
    }
  } else {
    rows = [
      c.bold(c.text("Welcome to ") + c.accentBold("ccui")),
      c.dim(`${model} \xB7 ${modeLabel} mode`),
      c.dim(shortCwd(cwd)),
      "",
      ...tips
    ];
  }
  const title = `ccui${version ? "  claude " + version : ""}`;
  return /* @__PURE__ */ jsx10(Box10, { flexDirection: "column", children: /* @__PURE__ */ jsx10(Text11, { children: drawPanel({ title, innerWidth: inner, rows }) }) });
}

// src/util/models.ts
var MODEL_ALIASES = ["opus", "sonnet", "haiku", "fable"];
function modelLabel(model) {
  if (!model) return "default";
  const m = model.match(/^claude-(.+)$/);
  return m?.[1] ?? model;
}

// src/App.tsx
import { jsx as jsx11, jsxs as jsxs9 } from "react/jsx-runtime";
var PLAN_PREAMBLE = [
  "You are operating inside ccui, an interactive terminal coding agent.",
  "For each task, work in this visible structure (concise \u2014 no hidden chain-of-thought):",
  "1. a short Plan, 2. files you inspect, 3. key assumptions,",
  "4. make changes only when needed, 5. a brief summary of what changed,",
  "6. risks / next steps. Prefer small, reviewable edits."
].join(" ");
var MODE_TO_PERM = {
  auto: "bypassPermissions",
  safe: "default",
  plan: "plan",
  edits: "acceptEdits"
};
function App(props) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const width = stdout?.columns ?? 80;
  const [items, setItems] = useState3([]);
  const [streaming, setStreaming] = useState3("");
  const [busy, setBusy] = useState3(false);
  const [input, setInput] = useState3("");
  const [pending, setPending] = useState3(null);
  const [statusModel, setStatusModel] = useState3(props.model ?? "default");
  const [mode, setMode] = useState3(props.startMode);
  const [connected, setConnected] = useState3(false);
  const [lastCost, setLastCost] = useState3(void 0);
  const [turnStart, setTurnStart] = useState3(0);
  const [overlay, setOverlay] = useState3({ kind: "none" });
  const procRef = useRef(null);
  const chanRef = useRef(null);
  const baseOptsRef = useRef(null);
  const sessionIdRef = useRef(props.resumeSessionId);
  const teardownRef = useRef(null);
  const busyRef = useRef(false);
  const pendingRef = useRef(null);
  const modeRef = useRef(props.startMode);
  const idRef = useRef(0);
  const historyRef = useRef([]);
  const histIdxRef = useRef(0);
  busyRef.current = busy;
  pendingRef.current = pending;
  modeRef.current = mode;
  const nextId = () => `i${idRef.current++}`;
  const addItem = useCallback((item) => setItems((prev) => [...prev, item]), []);
  const addNotice = useCallback(
    (level, text) => setItems((prev) => [...prev, { kind: "notice", id: `i${idRef.current++}`, level, text }]),
    []
  );
  const handleEvent = useCallback(
    (ev) => {
      const proc = procRef.current;
      switch (ev.kind) {
        case "session":
          setConnected(true);
          sessionIdRef.current = ev.sessionId;
          if (ev.model) setStatusModel(ev.model);
          return;
        case "delta":
          setStreaming((s) => s + ev.text);
          return;
        case "assistant_text":
          setStreaming("");
          addItem({ kind: "assistant", id: nextId(), text: ev.text });
          return;
        case "thinking":
          setStreaming("");
          addItem({ kind: "thinking", id: nextId(), text: ev.text });
          return;
        case "tool_use":
          setStreaming("");
          addItem({ kind: "tool", id: nextId(), toolUseId: ev.id, name: ev.name, input: ev.input });
          return;
        case "tool_result":
          setItems((prev) => {
            for (let i = prev.length - 1; i >= 0; i--) {
              const it = prev[i];
              if (it && it.kind === "tool" && it.toolUseId === ev.toolUseId && !it.result) {
                const copy = prev.slice();
                copy[i] = { ...it, result: { text: ev.text, isError: ev.isError } };
                return copy;
              }
            }
            return prev;
          });
          return;
        case "result": {
          setStreaming("");
          const usage = ev.usage ?? {};
          const tokens = (Number(usage.input_tokens) || 0) + (Number(usage.output_tokens) || 0) || void 0;
          if (typeof ev.costUsd === "number") setLastCost(ev.costUsd);
          addItem({
            kind: "result",
            id: nextId(),
            isError: ev.isError,
            costUsd: ev.costUsd,
            durationMs: ev.durationMs,
            numTurns: ev.numTurns,
            tokens,
            subtype: ev.subtype
          });
          return;
        }
        case "turn_end":
          setBusy(false);
          return;
        case "notice":
          addNotice(ev.level, ev.text);
          return;
        case "initialize":
          proc?.writeRaw(
            buildControlSuccess(ev.requestId, {
              commands: [],
              agents: [],
              output_style: "default",
              available_output_styles: ["default"],
              models: [],
              account: {}
            })
          );
          return;
        case "permission_request":
          if (modeRef.current === "auto") {
            proc?.writeRaw(buildAllowResponse(ev.requestId, ev.input));
          } else {
            setPending({ requestId: ev.requestId, toolName: ev.toolName, input: ev.input });
          }
          return;
        case "unparsed":
          if (ev.raw.trim()) addItem({ kind: "raw", id: nextId(), text: redact(ev.raw).slice(0, 240) });
          return;
      }
    },
    [addItem, addNotice]
  );
  const startEngine = useCallback(
    (opts) => {
      teardownRef.current?.();
      const proc = new ClaudeProcess(opts);
      const norm = new EventNormalizer();
      const chan = new ControlChannel(proc);
      let disposed = false;
      proc.on("message", (msg) => {
        if (msg.type === "control_response") chan.handleResponse(msg);
        else norm.handle(msg);
      });
      proc.on("unparsed", (raw) => norm.handleUnparsed(raw));
      proc.on("error", (err) => {
        if (!disposed) addNotice("error", `failed to launch '${opts.bin}': ${err.message}`);
        setConnected(false);
      });
      proc.on("exit", (code) => {
        setConnected(false);
        setBusy(false);
        if (!disposed && code && code !== 0) {
          const tail = redact(proc.stderrText).trim().split("\n").slice(-3).join(" ");
          addNotice("error", `claude exited (${code})${tail ? ": " + tail : ""}`);
        }
      });
      norm.on("event", handleEvent);
      teardownRef.current = () => {
        disposed = true;
        chan.dispose();
        proc.kill("SIGTERM");
      };
      procRef.current = proc;
      chanRef.current = chan;
      baseOptsRef.current = opts;
      proc.start();
    },
    [addNotice, handleEvent]
  );
  useEffect2(() => {
    startEngine({
      bin: props.bin,
      cwd: props.cwd,
      model: props.model,
      permissionMode: MODE_TO_PERM[props.startMode],
      appendSystemPrompt: PLAN_PREAMBLE,
      resumeSessionId: props.resumeSessionId,
      continueSession: props.continueSession
    });
    return () => teardownRef.current?.();
  }, []);
  const sendTurn = useCallback(
    (text) => {
      addItem({ kind: "user", id: nextId(), text });
      historyRef.current.push(text);
      histIdxRef.current = historyRef.current.length;
      setStreaming("");
      setBusy(true);
      setTurnStart(Date.now());
      procRef.current?.writeUserTurn(text);
    },
    [addItem]
  );
  const doInterrupt = useCallback(() => {
    const chan = chanRef.current;
    if (!chan) return;
    addNotice("warn", "interrupting\u2026");
    chan.interrupt().catch(() => {
      addNotice("warn", "restarting session to interrupt");
      startEngine({ ...baseOptsRef.current, resumeSessionId: sessionIdRef.current });
      setBusy(false);
    });
  }, [addNotice, startEngine]);
  const respondPermission = useCallback((d) => {
    const proc = procRef.current;
    const p = pendingRef.current;
    if (proc && p) {
      if (d === "deny") proc.writeRaw(buildDenyResponse(p.requestId, "denied by user"));
      else proc.writeRaw(buildAllowResponse(p.requestId, p.input, { permanent: d === "always" }));
    }
    setPending(null);
  }, []);
  const ctx = useMemo(
    () => ({
      notice: (l, t) => addNotice(l, t),
      help: () => addNotice("info", helpText()),
      clear: () => setItems([]),
      exit: () => {
        teardownRef.current?.();
        exit();
      },
      setModel: (m) => {
        setStatusModel(m);
        chanRef.current?.setModel(m).then(() => addNotice("info", `model \u2192 ${m}`)).catch(() => {
          addNotice("info", `switching to ${m} (restarting session)`);
          startEngine({ ...baseOptsRef.current, model: m, resumeSessionId: sessionIdRef.current });
        });
      },
      setMode: (m) => {
        setMode(m);
        chanRef.current?.setPermissionMode(MODE_TO_PERM[m] ?? "default").catch(() => {
        });
        addNotice("info", `mode \u2192 ${m}`);
      },
      listSessions: () => {
        const sessions = listSessions(props.cwd, 15);
        if (!sessions.length) {
          addNotice("info", "no saved sessions for this directory");
          return;
        }
        const lines = sessions.map((s) => {
          const when = new Date(s.lastModified).toLocaleString();
          const label = s.summary || s.firstPrompt || "(no summary)";
          return `  ${s.sessionId.slice(0, 8)}  ${when}  ${label}`;
        });
        addNotice("info", ["Sessions (use /resume <id>):", ...lines].join("\n"));
      },
      resume: (id) => {
        let sid = id;
        if (!sid) {
          const latest = listSessions(props.cwd, 1)[0];
          sid = latest?.sessionId;
        }
        if (!sid) {
          addNotice("warn", "no session to resume");
          return;
        }
        setItems([]);
        sessionIdRef.current = sid;
        startEngine({ ...baseOptsRef.current, resumeSessionId: sid });
        addNotice("info", `resumed ${sid.slice(0, 8)}`);
      },
      newSession: () => {
        setItems([]);
        sessionIdRef.current = void 0;
        startEngine({ ...baseOptsRef.current, resumeSessionId: void 0, continueSession: false });
        addNotice("info", "started a new session");
      },
      diff: (full) => {
        const out = gitDiff(props.cwd, !full);
        addItem({ kind: "diff", id: nextId(), text: out, stat: !full });
      },
      status: () => {
        const repo2 = getRepoContext(props.cwd);
        addNotice(
          "info",
          [
            `session: ${sessionIdRef.current?.slice(0, 8) ?? "n/a"}`,
            `model: ${statusModel}`,
            `mode: ${modeRef.current}`,
            `branch: ${repo2.branch ?? "n/a"}${repo2.dirty ? " *" : ""}`,
            `cwd: ${props.cwd}`
          ].join("  \xB7  ")
        );
      },
      interrupt: () => doInterrupt(),
      exportSession: () => {
        const path = exportTranscript(props.cwd, items, { sessionId: sessionIdRef.current, model: statusModel });
        addNotice("info", `exported \u2192 ${path}`);
      }
    }),
    [addItem, addNotice, doInterrupt, exit, items, props.cwd, startEngine, statusModel]
  );
  const openResumePicker = useCallback(() => {
    const sessions = listSessions(props.cwd, 20);
    if (!sessions.length) {
      addNotice("info", "no saved sessions for this directory");
      return;
    }
    setOverlay({ kind: "resume", sessions });
  }, [addNotice, props.cwd]);
  const onSubmit = useCallback(
    (value) => {
      const v = value.trim();
      setInput("");
      if (!v) return;
      if (isSlash(v)) {
        const parts = v.slice(1).split(/\s+/);
        const head = parts[0]?.toLowerCase();
        const hasArg = parts.length > 1 && Boolean(parts[1]);
        if (head === "model" && !hasArg) {
          setOverlay({ kind: "model" });
          return;
        }
        if (head === "resume" && !hasArg) {
          openResumePicker();
          return;
        }
        dispatch(v, ctx);
        return;
      }
      sendTurn(v);
    },
    [ctx, sendTurn, openResumePicker]
  );
  const inputActive = !pending && overlay.kind === "none";
  useInput3(
    (_inputChar, key) => {
      if (key.escape) {
        if (busyRef.current) doInterrupt();
        return;
      }
      if (key.upArrow) {
        const h = historyRef.current;
        if (!h.length) return;
        histIdxRef.current = Math.max(0, histIdxRef.current - 1);
        setInput(h[histIdxRef.current] ?? "");
      } else if (key.downArrow) {
        const h = historyRef.current;
        if (!h.length) return;
        histIdxRef.current = Math.min(h.length, histIdxRef.current + 1);
        setInput(histIdxRef.current >= h.length ? "" : h[histIdxRef.current] ?? "");
      }
    },
    { isActive: inputActive }
  );
  const repo = useMemo(() => getRepoContext(props.cwd), [props.cwd]);
  const modelItems = useMemo(
    () => MODEL_ALIASES.map((m) => ({ value: m, label: m, hint: m === statusModel ? "current" : void 0 })),
    [statusModel]
  );
  const entries = useMemo(
    () => [{ _t: "banner" }, ...items.map((item) => ({ _t: "item", item }))],
    [items]
  );
  return /* @__PURE__ */ jsxs9(Box11, { flexDirection: "column", children: [
    /* @__PURE__ */ jsx11(Static, { items: entries, children: (entry, i) => entry._t === "banner" ? /* @__PURE__ */ jsx11(
      WelcomeBanner,
      {
        width,
        version: props.version,
        model: modelLabel(statusModel),
        permissionMode: MODE_TO_PERM[mode] ?? "default",
        cwd: props.cwd
      },
      "banner"
    ) : /* @__PURE__ */ jsx11(ItemView, { item: entry.item }, entry.item.id || `e${i}`) }),
    streaming ? /* @__PURE__ */ jsx11(StreamingMessage, { text: streaming }) : null,
    busy ? /* @__PURE__ */ jsx11(Box11, { marginTop: 1, children: /* @__PURE__ */ jsx11(Spinner, { startedAt: turnStart }) }) : null,
    pending ? /* @__PURE__ */ jsx11(PermissionPrompt, { toolName: pending.toolName, input: pending.input, onDecision: respondPermission }) : overlay.kind === "model" ? /* @__PURE__ */ jsx11(
      Select,
      {
        title: `${glyphs.bullet} switch model`,
        items: modelItems,
        onSelect: (m) => {
          setOverlay({ kind: "none" });
          ctx.setModel(m);
        },
        onCancel: () => setOverlay({ kind: "none" })
      }
    ) : overlay.kind === "resume" ? /* @__PURE__ */ jsx11(
      Select,
      {
        title: `${glyphs.bullet} resume a session`,
        items: overlay.sessions.map((s) => ({
          value: s.sessionId,
          label: (s.summary || s.firstPrompt || s.sessionId.slice(0, 8)).slice(0, 52),
          hint: new Date(s.lastModified).toLocaleDateString()
        })),
        onSelect: (id) => {
          setOverlay({ kind: "none" });
          ctx.resume(id);
        },
        onCancel: () => setOverlay({ kind: "none" })
      }
    ) : /* @__PURE__ */ jsx11(Box11, { marginTop: 1, flexDirection: "column", children: /* @__PURE__ */ jsx11(InputBox, { value: input, onChange: setInput, onSubmit, busy }) }),
    /* @__PURE__ */ jsx11(Box11, { marginTop: pending ? 1 : 0, children: /* @__PURE__ */ jsx11(
      StatusBar,
      {
        mode,
        model: modelLabel(statusModel),
        branch: repo.branch,
        lastCostUsd: lastCost,
        connected
      }
    ) }),
    !connected ? /* @__PURE__ */ jsx11(Box11, { children: /* @__PURE__ */ jsx11(Text12, { children: c.dim(`${glyphs.bar} connecting to claude ${glyphs.ellipsis}`) }) }) : null
  ] });
}

// src/cli.tsx
import { jsx as jsx12 } from "react/jsx-runtime";
var TESTED_CLI = "2.1.185";
function detectClaudeVersion(bin) {
  try {
    const out = execFileSync2(bin, ["--version"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const m = out.match(/(\d+\.\d+\.\d+)/);
    return m?.[1];
  } catch {
    return void 0;
  }
}
function die(msg) {
  process2.stderr.write(c.error(`${glyphs.cross} ${msg}
`));
  process2.exit(1);
}
function main() {
  const program = new Command();
  program.name("ccui").description("Token-only interactive Claude Code wrapper \u2014 a terminal cockpit over `claude -p`.").option("-m, --model <alias>", "model alias or id (opus|sonnet|haiku|fable|<id>)").option("-r, --resume <id>", "resume a session by id").option("-c, --continue", "continue the most recent session in this directory").option("--safe", "start in safe mode (approve each tool action)").option("--cwd <path>", "working directory for the agent (default: current)").option("--bin <path>", "path to the claude binary (default: claude on PATH)").allowExcessArguments(false).helpOption("-h, --help", "show help").version("ccui 0.1.0", "-V, --version", "show ccui version");
  program.parse(process2.argv);
  const opts = program.opts();
  const bin = opts.bin ?? "claude";
  const cwd = opts.cwd ? resolveCwd(opts.cwd) : process2.cwd();
  if (!hasToken()) {
    die(
      `CLAUDE_CODE_OAUTH_TOKEN is not set.
  ccui is token-only (no browser login). Get a token with:
    ${c.accent("claude setup-token")}
  then export it:
    ${c.accent("export CLAUDE_CODE_OAUTH_TOKEN=\u2026")}`
    );
  }
  const version = detectClaudeVersion(bin);
  if (!version) {
    die(
      `could not run '${bin} --version'.
  Is the Claude Code CLI installed and on your PATH?
  Install: ${c.accent("npm i -g @anthropic-ai/claude-code")}  (or pass --bin <path>)`
    );
  }
  if (version !== TESTED_CLI) {
    process2.stderr.write(
      c.warn(
        `${glyphs.spark} note: claude ${version} detected; ccui was verified against ${TESTED_CLI}. If protocol parsing looks off, that mismatch is the first suspect.
`
      )
    );
  }
  const startMode = opts.safe ? "safe" : "auto";
  const { waitUntilExit } = render(
    /* @__PURE__ */ jsx12(
      App,
      {
        cwd,
        bin,
        model: opts.model,
        version,
        startMode,
        resumeSessionId: opts.resume,
        continueSession: opts.continue
      }
    ),
    { exitOnCtrlC: true, patchConsole: true }
  );
  waitUntilExit().then(() => process2.exit(0));
}
function resolveCwd(p) {
  const abs = resolve(p);
  try {
    if (!statSync2(abs).isDirectory()) die(`--cwd is not a directory: ${abs}`);
  } catch {
    die(`--cwd does not exist: ${abs}`);
  }
  return abs;
}
main();
//# sourceMappingURL=cli.js.map