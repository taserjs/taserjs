# Project Setup & Configuration

Read when scaffolding a project, adding Taser.js to an existing app by hand, configuring
`taserjs.config.ts`, or wiring dev/build/typecheck scripts.

---

## 1. Scaffold

```bash
pnpm create taserjs@latest my-api
```

Non-interactive (CI, agents, reproducible bug reports):

```bash
pnpm create taserjs@latest my-api \
  --framework none \
  --preset node-server \
  --validator zod \
  --db drizzle \
  --driver postgres \
  --logger pino \
  -y
```

| Flag              | Values                                                                                             | Default       | Notes                                                      |
| :---------------- | :------------------------------------------------------------------------------------------------- | :------------ | :--------------------------------------------------------- |
| `-f, --framework` | `none`, `vite`, `nextjs`, `nuxt`, `sveltekit`, `react-router`, `tanstack-start`, `tanstack-router` | prompted      | `none` is a standalone API                                 |
| `-t, --template`  | `react`, `vue`, `svelte`, `solid`, `preact`                                                        | prompted      | Only for `--framework vite`                                |
| `-p, --preset`    | `none`, `node-server`, `cloudflare-module`, `vercel`, `netlify`, `aws-lambda`, any Nitro preset    | `node-server` | `none` skips Nitro and builds with plain Vite              |
| `--host`          | `none`, `express`, `fastify`, `hono`, `elysia`                                                     | `none`        | Host pass-through entry; API-only and Vite projects        |
| `-v, --validator` | `zod`, `valibot`, `arktype`, `none`                                                                | `zod`         | Standard Schema library plus a sample schema               |
| `--db`            | `drizzle`, `prisma`, `kysely`, `none`                                                              | `none`        | Writes a client module and starter schema, wired into boot |
| `--driver`        | `sqlite`, `postgres`, `mysql`                                                                      | per ORM       | Required when `--db` is not `none`                         |
| `-l, --logger`    | `pino`, `winston`, `none`                                                                          | `none`        | Wired into `ctx.logger`                                    |
| `--skill`         | boolean                                                                                            | `true`        | Installs the agent skill; `--no-skill` skips it            |
| `--skip-install`  | boolean                                                                                            | `false`       | Skips dependency install, not the skill                    |
| `-y, --yes`       | boolean                                                                                            | `false`       | Accept defaults for anything unset                         |

`--yes` never blocks, but an omitted flag falls back to a default rather than prompting. Pin every flag
that matters if a scaffold must be reproducible.

---

## 2. Generated Layouts

**API-only** (`--framework none`):

```text
my-api/
├── nitro.config.ts          # preset
├── taserjs.config.ts        # serverDir / routesDir / outputDir / app
├── vite.config.ts           # taser() and, with Nitro, nitro()
├── tsconfig.json
└── src/
    ├── taser.ts             # export default defineTaser()
    ├── context.ts           # createContext({ boot, request })
    ├── routes/
    │   ├── index.get.ts
    │   └── $.ts
    └── .taserjs/routes.gen.ts   # generated; git-ignored
```

**Fullstack** (`nextjs`, `tanstack-start`, `react-router`, `sveltekit`): server code lives in
`src/server` (`app/server` for React Router) with `serverDir: "src/server"`.

**Nuxt**: `serverDir: "api"`, because Nuxt owns `server/` and `app/`.

---

## 3. Configuration Files

```ts title="taserjs.config.ts"
import { defineConfig } from "@taserjs/cli";

export default defineConfig({
  serverDir: "src", // relative to the project root
  routesDir: "routes", // relative to serverDir
  outputDir: ".taserjs", // relative to serverDir
  app: "taser.ts", // relative to serverDir
});
```

The CLI and every bundler plugin read this one file, so route discovery behaves identically in dev,
build, and CI. Change paths here — never in plugin options. URL prefixes belong in
`defineTaser().basePath(...)`.

```ts title="vite.config.ts"
import { taser } from "@taserjs/plugin/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [taser()] });
```

With Nitro, chain `nitro()` **after** `taser()` so Nitro receives the compiled app:

```ts title="vite.config.ts"
import { taser } from "@taserjs/plugin/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [taser(), nitro()] });
```

```ts title="nitro.config.ts"
import { defineConfig } from "nitro/config";

export default defineConfig({ preset: "node-server" });
```

A minimal `tsconfig.json` — the `.taserjs` glob is mandatory, or `ctx` and `state` degrade to `{}`:

```json title="tsconfig.json"
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src/**/*", "src/.taserjs/**/*", "taserjs.config.ts", "vite.config.ts"]
}
```

Use `.js` extensions on relative imports inside server code (`import { context } from "./context.js"`),
because the generated manifest is ESM.

---

## 4. CI Scripts

`routes.gen.ts` is generated and git-ignored, so a clean checkout has no manifest. Generate before
typechecking, and do it in a `pretypecheck` hook so nobody can forget:

```json title="package.json"
{
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "start": "node dist/serve.mjs",
    "pretypecheck": "taser generate",
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "test": "taser generate && vitest run"
  }
}
```

The CI gate for this repo's shape is `taser generate && tsc --noEmit && vitest run`. On a Nitro build the
entry point comes from Nitro, so `start` becomes `node .output/server/index.mjs` instead.

---

## 5. Manual Installation

```bash
pnpm add @taserjs/router @taserjs/runtime zod
pnpm add -D @taserjs/cli @taserjs/plugin vite typescript
```

Add `@taserjs/client` when a frontend in the same repo calls the API, and `nitro` (dev) when you need a
platform build. `hono` and `srvx` arrive as dependencies of `@taserjs/runtime`; do not install them
directly.

Then create, in order: `taserjs.config.ts`, `vite.config.ts`, `tsconfig.json` (with `.taserjs` included),
`src/context.ts`, `src/taser.ts`, and a first route.

---

## 6. `taser generate`

```bash
taser generate                  # write the manifest once
taser generate --watch          # watch routes and scaffold empty files
taser generate -c taserjs.config.ts
```

`--watch` also fills empty route/layout files with the matching builder boilerplate, which is what makes
"create an empty file" a valid workflow. Without it, the CLI only reports mismatches.

---

## Verify

1. `taser generate` exits clean (no collisions, no path mismatches).
2. `${serverDir}/.taserjs/routes.gen.ts` exports `app`, `routeManifest`, and `AppManifest`.
3. `tsc --noEmit` passes; `ctx.db` and `state.user` autocomplete in a handler.
4. `pnpm dev` serves a route over HTTP, and `basePath` (if set) prefixes it.
