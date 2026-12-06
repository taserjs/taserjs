# Deployment

Read when building for production, choosing a Nitro preset, writing a container or start script, or
deciding which deployment path applies to a fullstack project.

Taser compiles to a Web Fetch `app`. Standalone it runs through the Vite build (optionally wrapped by
Nitro); inside a fullstack framework the framework's adapter owns deployment.

---

## 1. Pick One Mode

| Mode                    | Produces                                    | How                                    |
| :---------------------- | :------------------------------------------ | :------------------------------------- |
| **Vite standalone**     | A Node entry from `@taserjs/plugin/vite`    | Omit `--preset` / `--preset none`      |
| **Nitro preset**        | A platform bundle in `.output/`             | `--preset <name>` or `nitro.config.ts` |
| **Fullstack framework** | The API mounted as a route in the framework | The framework's own build              |

`--preset none` is not a Nitro preset — it means "no Nitro at all". The interactive prompt labels the
same choice **None (Node.js)**. When a preset is selected the default Node.js target is `node-server`.

---

## 2. Presets

```ts title="nitro.config.ts"
import { defineConfig } from "nitro/config";

export default defineConfig({ preset: "node-server" });
```

Override per build without editing the file: `NITRO_PRESET=cloudflare-module pnpm build`.

| Preset              | Target                                       | Output                     | Run / deploy                           |
| :------------------ | :------------------------------------------- | :------------------------- | :------------------------------------- |
| `node-server`       | Node on Docker, Fly.io, Render, Railway, VPS | `.output/server/index.mjs` | `node .output/server/index.mjs`        |
| `node-cluster`      | Multi-core Node                              | `.output/server/index.mjs` | `node .output/server/index.mjs`        |
| `bun`               | Bun                                          | `.output/server/index.mjs` | `bun .output/server/index.mjs`         |
| `deno-server`       | Deno                                         | `.output/server/index.mjs` | `deno run -A .output/server/index.mjs` |
| `cloudflare-module` | Cloudflare Workers                           | `.output/server/index.mjs` | `npx wrangler deploy`                  |
| `vercel`            | Vercel                                       | `.output/`                 | `vercel deploy`                        |
| `netlify`           | Netlify                                      | `.output/`                 | `netlify deploy`                       |
| `aws-lambda`        | AWS Lambda                                   | `.output/server/index.mjs` | Zip / SAM / Serverless                 |

Prefer the `bun` preset over running `node-server` output on Bun: it targets Bun's native HTTP server
instead of the Node compatibility layer.

---

## 3. Node / Docker

The `node-server` preset listens on `PORT` (default `3000`).

```dockerfile title="Dockerfile"
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=builder /app/.output .output
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
```

---

## 4. Cloudflare Workers

```jsonc title="wrangler.jsonc"
{
  "name": "my-taser-api",
  "main": "./.output/server/index.mjs",
  "compatibility_date": "2026-08-01",
  "compatibility_flags": ["nodejs_compat"],
}
```

```bash
pnpm build && npx wrangler deploy
```

Express and Fastify hosts rely on Node HTTP APIs and cannot run on `workerd`. Use the Fetch-native hosts
(`hono`, `elysia`) or no host. Read secrets from platform bindings; a boot function that touches
`process.env` under a non-Node runtime fails with `process is not defined`.

---

## 5. Vercel, Netlify, AWS Lambda

Set the preset, then let the platform's own tooling deploy `.output/` — no `vercel.json` is required for
Vercel. For Lambda, the build emits a standard handler at `.output/server/index.mjs`; point the function
at `index.handler`.

---

## 6. Fullstack Projects

When Taser is mounted inside Next.js, Nuxt, SvelteKit, React Router, or TanStack Start, the framework
adapter deploys it. Do not add a standalone `nitro.config.ts` in those projects; it competes with the
framework's build.

| Framework          | API route file                        |
| :----------------- | :------------------------------------ |
| Next.js App Router | `src/app/api/[[...slug]]/route.ts`    |
| Nuxt               | `server/api/[...slug].ts`             |
| SvelteKit          | `src/routes/api/[...path]/+server.ts` |
| React Router       | `app/routes/api.ts`                   |
| TanStack Start     | `src/routes/api/$.tsx`                |

---

## 7. Post-Deploy Checklist

- **Health endpoint**: keep `health_.get.ts` (a root breakout, so it answers without auth) and make it
  touch a real dependency — a DB ping or cache read — so probes exercise the actual path.
- **Secrets**: read them once in `boot`; declare them in the platform dashboard, not the image.
- **Response validation**: `response.validate` is off in production by design and only applies to routes
  with `.returns()`. Validate inputs, not every outgoing byte.
- **Cookies**: `cookie({ secret })` needs a stable 32+ byte secret per environment. Rotating it
  invalidates every signed cookie.
- **Manifest**: `routes.gen.ts` is generated at build time; if a deploy ships a stale one, routes 404
  while `tsc` still passes locally.

---

## Verify

1. `pnpm build` succeeds and `.output/server/index.mjs` exists (or the framework's own output does).
2. `node .output/server/index.mjs` then `curl -i localhost:3000/health` returns `200`.
3. A `POST` with an unauthenticated caller returns `401` — proving the guard survived the build.
4. The deployed environment serves `NODE_ENV=production`, so response validation is off and stack traces
   are not leaked.
