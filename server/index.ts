import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ChatEvent, ChatRequest } from "../shared/types";
import { modelName, describeApiError, hasClaudeCredentials, resetSession, runClaudeTurn } from "./agent";
import { runWorkshopTurn } from "./offline";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const PORT = Number(process.env.PORT || 5240);
const prod = process.env.NODE_ENV === "production";

const app = express();
app.use(express.json({ limit: "30mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, mode: hasClaudeCredentials() ? "claude" : "workshop", model: hasClaudeCredentials() ? modelName() : null });
});

app.post("/api/reset", (req, res) => {
  if (typeof req.body?.sessionId === "string") resetSession(req.body.sessionId);
  res.json({ ok: true });
});

app.post("/api/chat", async (req, res) => {
  const body = req.body as ChatRequest;
  if (!body?.sessionId || !body.design) return res.status(400).json({ error: "sessionId and design are required" });
  if ((body.images?.length ?? 0) > 4) return res.status(400).json({ error: "Up to 4 images per message" });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const ac = new AbortController();
  res.on("close", () => { if (!res.writableEnded) ac.abort(); });
  const send = (e: ChatEvent) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(e)}\n\n`); };
  const ping = setInterval(() => res.write(": ping\n\n"), 15000);

  const claude = hasClaudeCredentials();
  send({ type: "mode", mode: claude ? "claude" : "workshop", model: claude ? modelName() : undefined });
  try {
    if (claude) await runClaudeTurn(body, send, ac.signal);
    else await runWorkshopTurn(body, send);
  } catch (err) {
    if (!ac.signal.aborted) {
      console.error("[chat]", err);
      send({ type: "error", message: describeApiError(err) });
    }
  } finally {
    clearInterval(ping);
    send({ type: "done" });
    res.end();
  }
});

if (prod) {
  const dist = path.join(root, "dist");
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ root, server: { middlewareMode: true, hmr: { port: PORT + 1 } }, appType: "spa" });
  app.use(vite.middlewares);
}

app.listen(PORT, () => {
  console.log(`\n  GoodFurn running at http://localhost:${PORT}`);
  console.log(`  Agent: ${hasClaudeCredentials() ? `Claude (${modelName()})` : "Workshop mode — add ANTHROPIC_API_KEY to .env for Claude"}\n`);
});
