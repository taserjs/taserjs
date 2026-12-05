export type HeroCodeTab = {
  id: string;
  label: string;
  filename: string;
};

export const heroCodeTabs: HeroCodeTab[] = [
  { id: "layout", label: "Layout", filename: "routes/admin.ts" },
  { id: "guard", label: "Guard", filename: "middleware/active.ts" },
  { id: "route", label: "Route", filename: "routes/admin/reports.post.ts" },
  { id: "client", label: "Client", filename: "client.ts" },
];

/** Human-readable per-tab sources for Shiki. */
export const heroTabSources: Record<string, string> = {
  layout: `import { t } from '@taserjs/router'
import { unauthorized } from '@taserjs/router/reply'

export default t.layout('/admin/*').use(async ({ ctx, req }, next) => {
  const user = await ctx.db.verifyUser(req.headers.get('authorization'))
  if (!user) return unauthorized({ message: 'Sign in required' })

  return next({ user }) // Cascades into every route under /admin/*
})`,
  guard: `import { middleware } from '@taserjs/router'
import { forbidden } from '@taserjs/router/reply'

// Branch-bound: the ID is a generated LayoutTree key, including the /* suffix.
// tsc rejects this if mounted outside /admin/*.
export const requireActive = middleware('/admin/*', async ({ state }, next) => {
  if (!state.user.isActive) return forbidden({ message: 'Suspended' })

  return next({ tier: state.user.tier })
})`,
  route: `import { t } from '@taserjs/router'
import { created } from '@taserjs/router/reply'
import { z } from 'zod'
import { requireActive } from '../../middleware/active'

export default t
  .post('/admin/reports')
  .use(requireActive) // ✅ Allowed under /admin — ❌ tsc error on /public/*
  .body(z.object({ title: z.string().min(1) }))
  .handler(({ req, state }) => {
    // state.user (admin.ts) + state.tier (requireActive) — zero \`as\` casts
    return created({ id: crypto.randomUUID(), by: state.user.id, title: req.body.title })
  })`,
  client: `import { createClient } from '@taserjs/client'
import type { AppManifest } from './.taserjs/routes.gen.js'

const api = createClient<AppManifest>({ baseUrl: 'http://localhost:3000' })

const res = await api.admin.reports.$post({
  body: { title: 'Q4 Metrics' },
})
const data = await res.json()
//    ^? { id: string; by: string; title: string }`,
};
