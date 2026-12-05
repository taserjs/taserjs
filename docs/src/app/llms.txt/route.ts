import { llms } from "fumadocs-core/source";

import { source } from "@/lib/source";

export const revalidate = false;

const LLM_SUMMARY_HEADER = `# Taser.js API Router Quick Reference

> Taser.js is a type-safe, file-based REST API router for TypeScript. Packages: \`@taserjs/router\`, \`@taserjs/cli\`, \`@taserjs/plugin\`, \`@taserjs/client\`. Runs on Vite standalone, Nitro, Next.js App Router, TanStack Start, React Router, Nuxt, SvelteKit, Vite SPA, and host pass-through (Express, Fastify, Hono, Elysia).

## Canonical Architecture
- App definition: \`export default defineTaser({ ... })\` from \`@taserjs/router\` (uninstantiated \`TaserDefinition\`).
- Generated entry: \`src/.taserjs/routes.gen.ts\` exports runnable \`app\`, ambient types, and \`AppManifest\`.
- Paths: configure \`serverDir\` / \`routesDir\` / \`outputDir\` in \`taserjs.config.ts\` via \`@taserjs/cli\`.
- Mount URL prefix with \`defineTaser().basePath("/api")\` — never on plugin options.
- Next plugin options are only \`cwd?\` and \`config?\` (\`createTaser\` from \`@taserjs/plugin/next\`).

## Core File Naming Conventions
- Root Route: \`src/routes/index.get.ts\` -> GET /
- Dynamic Param: \`src/routes/users/$id.get.ts\` -> GET /users/:id
- Optional Param: \`src/routes/posts/{-$category}.get.ts\` -> GET /posts/:category? (matches /posts and /posts/:category; \`req.params.category: string | undefined\`)
- Nested Flat Route: \`src/routes/users.$id.posts.get.ts\` -> GET /users/:id/posts
- Catch-All Splat: \`src/routes/files.$.get.ts\` -> GET /files/* (\`req.params._splat\`)
- Pathless Layout: \`src/routes/_auth.ts\` -> Scoped middleware for pathless group (\`t.layout("/_auth/*")\`)
- Directory Layout: \`src/routes/api/$.ts\` -> Scoped middleware for /api/* (\`t.layout("/api/*")\`)

## Route Handler Pattern
\`\`\`ts
import { json, notFound } from "@taserjs/router/reply";
import { t } from "@taserjs/router";
import { z } from "zod";

export default t
  .get("/users/:id")
  .params(z.object({ id: z.string().uuid() }))
  .query(z.object({ limit: z.coerce.number().default(10) }))
  .returns({
    200: z.object({ id: z.string(), name: z.string() }),
    404: z.object({ message: z.string() }),
  })
  .handler(async ({ req, ctx }) => {
    const user = await ctx.db.findUser(req.params.id);
    if (!user) {
      return notFound({ message: "User not found" });
    }
    return json(user);
  });
\`\`\`

## Middleware & Layout Pattern
Handler/middleware args are facet-split: \`{ req, ctx, state, ...services }\`. Layout IDs must end in \`/*\`.
\`\`\`ts
import { unauthorized } from "@taserjs/router/reply";
import { t } from "@taserjs/router";

export default t.layout("/dashboard/*").use(async ({ req }, next) => {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) {
    return unauthorized({ message: "Missing authorization" });
  }
  return next({ user: { id: "user_123", role: "admin" } });
});
\`\`\`

## Cookies
Mount \`cookie()\` from \`@taserjs/router/middleware/cookie\` on a layout, then use \`{ cookies }\` (Cookie Jar Instance).

## Streams
From \`@taserjs/router/stream\`: \`pipe\`, \`buffer\`, \`blob\`, \`sse\`. There is no \`file()\` helper.

## Typed Client
\`\`\`ts
import { createClient } from "@taserjs/client";
import type { AppManifest } from "./.taserjs/routes.gen.js";

const api = createClient<AppManifest>({ baseUrl: "/api" });
await api.users._id.$get({ param: { id: "..." } });
\`\`\`

## Reply Helpers
From \`@taserjs/router/reply\`:
- \`json\`, \`ok\`, \`created\`, \`accepted\`, \`noContent\`, \`text\`, \`html\`, \`redirect\`
- \`badRequest\`, \`unauthorized\`, \`forbidden\`, \`notFound\`, \`methodNotAllowed\`, \`conflict\`, \`payloadTooLarge\`, \`unsupportedMediaType\`, \`unprocessable\`, \`tooManyRequests\`, \`internalServerError\`
- The 422 helper is \`unprocessable\`; there is no \`unprocessableEntity\` export.

## Multi-Method Routes
- \`t.any(path, methods)\` -> \`.any.ts\` file, matches an explicit verb list (webhooks).
- \`t.all(path)\` -> \`.all.ts\` file, matches every verb (subtree fallback).

## Scaffolding
\`pnpm create taserjs@latest my-app --framework none --preset node-server --validator zod -y\`
- \`--framework\`: none | vite | nextjs | nuxt | sveltekit | react-router | tanstack-start | tanstack-router
- \`--preset\`: none (no Nitro) | node-server | cloudflare-module | vercel | netlify | aws-lambda
- \`--host\`: express | fastify | hono | elysia | none
- \`--db\` + \`--driver\`: drizzle | prisma | kysely + sqlite | postgres | mysql
- \`--logger\`: pino | winston | none. Also \`--template\`, \`--skill\`/\`--no-skill\`, \`--skip-install\`, \`-y\`.

## Testing
\`\`\`ts
import { app } from "../.taserjs/routes.gen.js";
const res = await app.fetch(new Request("http://localhost/health"));
\`\`\`
- Swap boot services: \`createTaserApp(routeManifest, defineTaser().context(createContext({ boot: () => ({ db: stub }) })))\`.

## Generate
- Dev/build: \`@taserjs/plugin\` regenerates \`routes.gen.ts\`
- Standalone: \`taser generate\` / \`npx @taserjs/cli generate\`

---

# Documentation Index
`;

export function GET() {
  const fumadocsIndex = llms(source).index();
  return new Response(`${LLM_SUMMARY_HEADER}\n${collapseFolderLabels(fumadocsIndex)}`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

/**
 * Two shapes render a label twice in the generated index:
 *
 * 1. A separator followed by a folder of the same name:
 *
 *        - **Ecosystem**
 *        - Ecosystem
 *          - [Scaffolding](...)
 *
 * 2. A folder whose only child is a page of the same name, which happens when a
 *    one-page group is titled after its page:
 *
 *        - Typed Client
 *          - [Typed Client](...)
 *
 * Both are collapsed to a single heading. The folder's `meta.json` title is the
 * intentional label; the repetition adds nothing for a reader or a model.
 */
function collapseFolderLabels(index: string): string {
  const lines = index.split("\n");
  const out: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const folder = lines[i].match(/^- (.+)$/);
    const child = lines[i + 1]?.match(/^  - \[(.+?)\]/);
    const nextIsIndented = /^  - /.test(lines[i + 1] ?? "");

    // Shape 1: separator + same-named folder.
    const separator = lines[i].match(/^- \*\*(.+?)\*\*$/);
    if (separator && folder && separator[1].trim() === folder[1].trim()) {
      out.push(lines[i]);
      i += 1;
      continue;
    }

    // Shape 2: folder whose only child repeats its name. The folder line carries no
    // information, so drop it and let the page sit directly under the section header.
    if (
      folder &&
      child &&
      !folder[1].startsWith("**") &&
      folder[1].trim() === child[1].trim() &&
      nextIsIndented &&
      !/^  - /.test(lines[i + 2] ?? "")
    ) {
      out.push(lines[i + 1].replace(/^ {2}/, ""));
      i += 1;
      continue;
    }

    out.push(lines[i]);
  }

  return out.join("\n");
}
