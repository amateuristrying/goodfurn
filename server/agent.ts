import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { ChatEvent, ChatRequest, Design } from "../shared/types";
import { TOOL_DESCRIPTIONS, TOOL_SCHEMAS, applyOp, designForModel, type ToolName } from "../shared/ops";
import { issuesText, makersCheck } from "../shared/rules";
import { SYSTEM_PROMPT } from "./prompt";

type Msg = Anthropic.Beta.Messages.BetaMessageParam;
type Block = Anthropic.Beta.Messages.BetaContentBlockParam;

// Read lazily: on Cloudflare Workers, process.env is filled from bindings per request.
export const modelName = () => process.env.GOODFURN_MODEL || "claude-opus-5-5";
const effort = () => (process.env.GOODFURN_EFFORT || "medium") as "low" | "medium" | "high" | "xhigh" | "max";

export function hasClaudeCredentials() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
let clientKey = "";
function getClient() {
  const key = process.env.ANTHROPIC_API_KEY ?? "";
  if (!client || clientKey !== key) {
    // Pin the public API endpoint so a base-URL override meant for another tool never leaks in.
    client = new Anthropic({ apiKey: key, baseURL: process.env.GOODFURN_API_BASE_URL || "https://api.anthropic.com" });
    clientKey = key;
  }
  return client;
}

const TOOLS = (Object.keys(TOOL_SCHEMAS) as ToolName[]).map((name) => {
  const { $schema, ...schema } = z.toJSONSchema(TOOL_SCHEMAS[name]) as Record<string, unknown>;
  return {
    name,
    description: TOOL_DESCRIPTIONS[name],
    input_schema: schema as Anthropic.Beta.Messages.BetaTool.InputSchema,
    eager_input_streaming: true,
  } satisfies Anthropic.Beta.Messages.BetaTool;
});

/** One conversation with the maker. The Node server keeps these in memory; the Worker keeps one per Durable Object. */
export interface SessionState { history: Msg[]; lastDesignSent: string }
interface Session extends SessionState { touched: number }
const sessions = new Map<string, Session>();

function session(id: string): Session {
  let s = sessions.get(id);
  if (!s) {
    s = { history: [], lastDesignSent: "", touched: Date.now() };
    sessions.set(id, s);
    if (sessions.size > 200) {
      const oldest = [...sessions.entries()].sort((a, b) => a[1].touched - b[1].touched)[0][0];
      sessions.delete(oldest);
    }
  }
  s.touched = Date.now();
  return s;
}

export function resetSession(id: string) { sessions.delete(id); }

export async function runClaudeTurn(req: ChatRequest, send: (e: ChatEvent) => void, signal: AbortSignal, s: SessionState = session(req.sessionId)) {
  let design: Design = req.design;

  // Compose the user turn: hand edits, the current design (only when it changed), then the message.
  const parts: string[] = [];
  if (req.humanEdits?.length) parts.push(`<maker_hand_edits>\n${req.humanEdits.map((e) => `- ${e}`).join("\n")}\n</maker_hand_edits>`);
  const snapshot = designForModel(design);
  if (snapshot !== s.lastDesignSent) {
    parts.push(design.parts.length ? `<current_design>\n${snapshot}\n</current_design>` : "<current_design>The playground is empty.</current_design>");
    s.lastDesignSent = snapshot;
  }
  parts.push(req.message.trim() || (req.images?.length ? "Build this." : "Continue."));
  const content: Block[] = [
    ...(req.images ?? []).map((img) => ({
      type: "image" as const,
      source: { type: "base64" as const, media_type: img.mediaType as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: img.data },
    })),
    { type: "text", text: parts.join("\n\n") },
  ];
  s.history.push({ role: "user", content });

  for (let iter = 0; iter < 14; iter++) {
    if (signal.aborted) return;
    const applied = new Map<string, { summary: string; ok: boolean; before: Design }>();

    const stream = getClient().beta.messages.stream(
      {
        model: modelName(),
        max_tokens: 32000,
        system: SYSTEM_PROMPT,
        tools: TOOLS,
        messages: s.history,
        output_config: { effort: effort() },
        cache_control: { type: "ephemeral" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal },
    );

    stream.on("text", (delta) => send({ type: "text", delta }));
    stream.on("streamEvent", (ev) => {
      if (ev.type === "content_block_start" && ev.content_block.type === "tool_use")
        send({ type: "tool", id: ev.content_block.id, name: ev.content_block.name, status: "running" });
    });
    // Apply each tool call the moment its block finishes — that is what makes the piece build live.
    stream.on("contentBlock", (block) => {
      if (block.type !== "tool_use") return;
      const before = design;
      const r = applyOp(design, block.name, block.input);
      design = r.design;
      applied.set(block.id, { summary: r.summary, ok: r.ok, before });
      if (r.replies) send({ type: "replies", options: r.replies });
      if (r.ok && design !== before) send({ type: "design", design });
      send({ type: "tool", id: block.id, name: block.name, status: r.ok ? "ok" : "error", summary: r.summary });
    });

    const msg = await stream.finalMessage();
    s.history.push({ role: "assistant", content: msg.content as Block[] });

    if (msg.stop_reason === "refusal") {
      send({ type: "text", delta: "\n\nI can't help with that one — let's design something else." });
      break;
    }

    const toolUses = msg.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
    if (!toolUses.length) {
      if (msg.stop_reason === "pause_turn") continue;
      break;
    }

    // A tool block cut off by max_tokens may have parsed into a shorter-but-valid input: undo it.
    if (msg.stop_reason === "max_tokens") {
      const last = toolUses[toolUses.length - 1];
      const a = applied.get(last.id);
      if (a) { design = a.before; send({ type: "design", design }); }
      applied.set(last.id, { summary: "Your output was cut off mid-call, so this call was discarded. Re-send it in smaller batches.", ok: false, before: design });
    }

    const check = issuesText(makersCheck(design).filter((i) => i.level === "warn").slice(0, 6));
    const results: Block[] = toolUses.map((tu, i) => {
      let a = applied.get(tu.id);
      if (!a) {
        // Not applied during streaming (shouldn't happen) — apply now.
        const before = design;
        const r = applyOp(design, tu.name, tu.input);
        design = r.design;
        a = { summary: r.summary, ok: r.ok, before };
        if (r.ok) send({ type: "design", design });
      }
      const text = i === toolUses.length - 1 && a.ok && tu.name !== "suggest_replies" ? `${a.summary}\n${design.parts.length} parts total.\n${check}` : a.summary;
      return { type: "tool_result", tool_use_id: tu.id, content: text, ...(a.ok ? {} : { is_error: true }) };
    });
    s.history.push({ role: "user", content: results });
    s.lastDesignSent = designForModel(design);
  }
}

export function describeApiError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "Claude rejected the API key. Check ANTHROPIC_API_KEY in goodfurn/.env.";
  if (err instanceof Anthropic.PermissionDeniedError) return "This API key doesn't have access to the model. Try GOODFURN_MODEL=claude-sonnet-5-5.";
  if (err instanceof Anthropic.NotFoundError) return `Model not found (${modelName()}).`;
  if (err instanceof Anthropic.RateLimitError) return "Claude is rate-limited right now — give it a few seconds and try again.";
  if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach the Claude API. Check your internet connection.";
  if (err instanceof Anthropic.APIError) return `Claude API error ${err.status ?? ""}: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}
