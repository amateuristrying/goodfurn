/**
 * Cloudflare Worker entry for GoodFurn.
 *
 * - Static files (the Vite build in dist/) are served by Workers static assets.
 * - /api/* runs here. Each chat session lives in its own Durable Object, so the maker
 *   remembers the conversation no matter which Cloudflare instance a request lands on.
 *
 * Local Node development still uses server/index.ts (Express + Vite).
 */
import { DurableObject } from "cloudflare:workers";
import type { ChatEvent, ChatRequest } from "../shared/types";
import { describeApiError, hasClaudeCredentials, modelName, runClaudeTurn, type SessionState } from "../server/agent";
import { runWorkshopTurn } from "../server/offline";

interface Env {
  ASSETS: Fetcher;
  CHAT: DurableObjectNamespace<ChatSession>;
  ANTHROPIC_API_KEY?: string;
  GOODFURN_MODEL?: string;
  GOODFURN_EFFORT?: string;
  GOODFURN_API_BASE_URL?: string;
}

/** The shared agent code reads its settings from process.env, so copy the string bindings across. */
function syncEnv(env: Env) {
  for (const [k, v] of Object.entries(env)) if (typeof v === "string") process.env[k] = v;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Run one chat turn and stream its events back as Server-Sent Events. */
function sseTurn(run: (send: (e: ChatEvent) => void, signal: AbortSignal) => Promise<void>, onSettled?: () => Promise<void>): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  const ac = new AbortController();
  let open = true;
  const write = (chunk: string) => {
    if (!open) return;
    // A failed write means the browser went away (Stop button or closed tab): stop the turn.
    writer.write(enc.encode(chunk)).catch(() => { open = false; ac.abort(); });
  };
  const send = (e: ChatEvent) => write(`data: ${JSON.stringify(e)}\n\n`);
  const ping = setInterval(() => write(": ping\n\n"), 15000);

  const claude = hasClaudeCredentials();
  send({ type: "mode", mode: claude ? "claude" : "workshop", model: claude ? modelName() : undefined });
  (async () => {
    try {
      await run(send, ac.signal);
    } catch (err) {
      if (!ac.signal.aborted) {
        console.error("[chat]", err);
        send({ type: "error", message: describeApiError(err) });
      }
    } finally {
      clearInterval(ping);
      send({ type: "done" });
      open = false;
      await writer.close().catch(() => {});
      await onSettled?.().catch((err) => console.error("[chat] save failed", err));
    }
  })();

  return new Response(readable, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}

/* ------------------------------- Durable Object ------------------------------- */

const CHUNK = 500_000; // characters per storage value (SQLite-backed objects allow up to 2 MB)
const IDLE_TTL = 14 * 24 * 3600 * 1000; // forget a conversation two weeks after its last message

export class ChatSession extends DurableObject<Env> {
  private state: SessionState | null = null;
  private busy = false;

  private async load(): Promise<SessionState> {
    if (this.state) return this.state;
    const n = (await this.ctx.storage.get<number>("chunks")) ?? 0;
    if (!n) return (this.state = { history: [], lastDesignSent: "" });
    const keys = Array.from({ length: n }, (_, i) => `h${i}`);
    const parts = await this.ctx.storage.get<string>(keys);
    try {
      this.state = JSON.parse(keys.map((k) => parts.get(k) ?? "").join("")) as SessionState;
    } catch {
      this.state = { history: [], lastDesignSent: "" };
    }
    return this.state;
  }

  private async save() {
    if (!this.state) return;
    const text = JSON.stringify(this.state);
    const n = Math.ceil(text.length / CHUNK);
    const old = (await this.ctx.storage.get<number>("chunks")) ?? 0;
    const entries: Record<string, unknown> = { chunks: n };
    for (let i = 0; i < n; i++) entries[`h${i}`] = text.slice(i * CHUNK, (i + 1) * CHUNK);
    for (let i = 0; i < n; i += 100) {
      const batch = Object.fromEntries(Object.entries(entries).slice(i, i + 100));
      await this.ctx.storage.put(batch);
    }
    if (old > n) await this.ctx.storage.delete(Array.from({ length: old - n }, (_, i) => `h${n + i}`));
    await this.ctx.storage.setAlarm(Date.now() + IDLE_TTL);
  }

  async alarm() {
    this.state = null;
    await this.ctx.storage.deleteAll();
  }

  async reset() {
    this.state = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async fetch(request: Request): Promise<Response> {
    syncEnv(this.env);
    if (this.busy) return json({ error: "The maker is still working on your last message." }, 409);
    const body = (await request.json()) as ChatRequest;
    const state = await this.load();
    this.busy = true;
    return sseTurn(
      (send, signal) => runClaudeTurn(body, send, signal, state),
      async () => { this.busy = false; await this.save(); },
    );
  }
}

/* ----------------------------------- Worker ----------------------------------- */

export default {
  async fetch(request, env): Promise<Response> {
    syncEnv(env);
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      const claude = hasClaudeCredentials();
      return json({ ok: true, mode: claude ? "claude" : "workshop", model: claude ? modelName() : null });
    }

    if (url.pathname === "/api/reset" && request.method === "POST") {
      const body = (await request.json().catch(() => null)) as { sessionId?: unknown } | null;
      if (typeof body?.sessionId === "string" && body.sessionId) await env.CHAT.getByName(body.sessionId).reset();
      return json({ ok: true });
    }

    if (url.pathname === "/api/chat" && request.method === "POST") {
      const raw = await request.text();
      let body: ChatRequest;
      try { body = JSON.parse(raw); } catch { return json({ error: "Invalid JSON" }, 400); }
      if (!body?.sessionId || !body.design) return json({ error: "sessionId and design are required" }, 400);
      if ((body.images?.length ?? 0) > 4) return json({ error: "Up to 4 images per message" }, 400);

      // Workshop mode is stateless, so it runs right here without a Durable Object.
      if (!hasClaudeCredentials()) return sseTurn((send) => runWorkshopTurn(body, send));

      return env.CHAT.getByName(body.sessionId).fetch(new Request(request.url, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: raw, signal: request.signal,
      }));
    }

    if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
