# GoodFurn — Anybody can make furniture. Now.

An AI furniture studio. Talk, sketch or drop in a photo and a master-maker agent builds real,
buildable furniture on a live 3D grid playground while you watch. You stay in charge: click any part to
edit it by hand, lock what you love, and get a cut list, budget and build time for one maker or a team.

## Run it

```bash
cd goodfurn
npm install
cp .env.example .env      # then paste your ANTHROPIC_API_KEY
npm run dev               # http://localhost:5240  (landing page)  →  /studio
```

Without a key the studio runs in **Workshop mode**, a built-in offline planner that understands common
requests (new pieces, sizes, materials, dividers, shelves, drawers, doors, handles). With a key the
**Claude** agent (`claude-opus-5-5`) handles free-form ideas ("a sunflower-shaped centre table"),
photos and photo+prompt combos.

Production on any Node host: `npm run build && npm start`.

## Deploy to Cloudflare Workers

GoodFurn ships as one Worker: the Vite build is served as static assets, `/api/*` runs in
`worker/index.ts`, and each chat session's history lives in its own Durable Object (`ChatSession`),
so the maker remembers the conversation whichever Cloudflare location serves the request.

```bash
npx wrangler login                          # once
npx wrangler secret put ANTHROPIC_API_KEY   # once; leave it unset for Workshop mode
npm run deploy                              # vite build + wrangler deploy
```

Model and effort are plain vars in `wrangler.jsonc`. Idle conversations are deleted after 14 days.

To try the Worker build locally, put the same settings in `.dev.vars` (git-ignored, same format as
`.env`) and run `npm run dev:worker` (http://localhost:8787). After editing `wrangler.jsonc`, run
`npm run cf-typegen`.

To deploy on every push instead, open the Cloudflare dashboard → Workers & Pages → Create →
Import a repository, pick this repo, set the build command to `npm run build` and the deploy command
to `npx wrangler deploy`, and add `ANTHROPIC_API_KEY` as a secret under Settings → Variables.

## How it works

| Piece | Where |
|---|---|
| Design model (parts in mm: box, cylinder, extruded profile, lathe, torus, sphere) | `shared/types.ts`, `shared/geom.ts` |
| Parametric templates with real workshop conventions (18 mm carcasses, overlay doors, M&T aprons…) | `shared/templates.ts` |
| Maker's check (shelf sag, tip-over, door widths, sheet sizes, ergonomics, floating parts) | `shared/rules.ts` |
| Budget & labour engine (board feet, sheets, hardware, finish, hours by joint, team efficiency) | `shared/estimate.ts` |
| Material catalog with indicative 2026 prices | `shared/materials.ts` |
| Tool definitions and the op engine shared by Claude and the offline planner | `shared/ops.ts` |
| Claude agent loop (streams each tool call to the playground as it completes) | `server/agent.ts`, `server/prompt.ts` |
| Cloudflare Worker entry + per-session Durable Object | `worker/index.ts`, `wrangler.jsonc` |
| Offline workshop planner | `server/offline.ts` |
| Photoreal renderer (procedural wood/marble/fabric/cane textures, studio env, AO, neutral tone mapping) | `src/three/` |
| Studio UI (chat with photo upload, inspector, materials, maker's check, budget card) | `src/studio/` |
| Marketing site | `src/landing/` |

### Human in the loop
- The agent drafts immediately, then asks about real decisions with tap-to-answer chips.
- Hand edits (size, position, material, joinery, deletes, undo) are sent to the agent on your next message.
- Locked parts are refused by the op engine itself, not just by the prompt.

### Claude API notes
- Model `claude-opus-5-5` with effort `medium` (override with `GOODFURN_MODEL` / `GOODFURN_EFFORT`).
- Server-side refusal fallbacks are on (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`).
- Tool inputs stream eagerly and are validated with zod before they touch the design.
- Conversation history is kept in memory per session on the Node server (restarting it starts fresh threads) and in a Durable Object per session on Cloudflare.
