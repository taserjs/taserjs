"use client";

import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";
import { AlertCircle, CheckCircle2, Layers, Plug, ShieldAlert, Waypoints } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/cn";

import { SectionAccent, SectionHeader } from "./section-header";
import { SectionSeparator } from "./section-separator";
import { WindowFrame } from "./window-frame";

interface TabData {
  id: string;
  label: string;
  icon: typeof Layers;
  problemTitle: string;
  problemBadge: string;
  problemCode: string;
  problemFilename: string;
  solutionTitle: string;
  solutionBadge: string;
  solutionCode: string;
  solutionFilename: string;
  takeaway: string;
}

const tabs: TabData[] = [
  {
    id: "context",
    label: "Context & Auth Drift",
    icon: Layers,
    problemTitle: "Express / Hono (Manual Wiring)",
    problemBadge: "Generic & Cast Drift",
    problemFilename: "hono-admin.ts",
    problemCode: `// Real Hono: the user is stored in an env-typed Variables map.
type AdminEnv = { Variables: { user: User } };
const admin = new Hono<AdminEnv>();

admin.use(async (c, next) => {
  c.set("user", await verifyUser(c)); // string-keyed, no relation to /admin
  await next();
});

admin.post("/reports", (c) => {
  const user = c.get("user"); // typed only if every mount repeats AdminEnv
  return c.json({ by: user.id });
});`,
    solutionTitle: "Taser.js (Cascading Layouts)",
    solutionBadge: "Zero Casts or Generics",
    solutionFilename: "routes/admin.ts → routes/admin/reports.post.ts",
    solutionCode: `// routes/admin.ts — a layout is middleware for a whole subtree.
// It declares no handler and repeats no type parameters.
export default t.layout("/admin/*").use(async ({ ctx, req }, next) => {
  const user = await ctx.db.verifyUser(req.headers.get("authorization"));
  if (!user) return unauthorized({ message: "Unauthorized" });
  return next({ user }); // cascades into state for /admin/*
});

// routes/admin/reports.post.ts — state.user is inferred, never imported
export default t
  .post("/admin/reports")
  .body(z.object({ title: z.string().min(1) }))
  .handler(({ req, state }) => {
    return created({ by: state.user.id, title: req.body.title });
  });`,
    takeaway:
      "The folder sets middleware order and carries typed state downward — no Variables generics to repeat and no cast to write.",
  },
  {
    id: "scope",
    label: "Middleware Scope",
    icon: ShieldAlert,
    problemTitle: "Hono (Runtime Mount Order)",
    problemBadge: "Silent Auth Bypass Risk",
    problemFilename: "src/app.ts",
    problemCode: `// Everything is mounted by path string, in one place:
app.use("/api/v1/admin/*", requireAuth);
app.route("/api/v1/admin", adminRouter);

// A later route can mount the guard where it does not belong,
// or forget it entirely. It still compiles:
publicRouter.get("/health", requireActiveUser, (c) => {
  return c.json({ tier: c.get("user").tier });
  // compiles — throws at runtime when nothing set "user"
});`,
    solutionTitle: "Taser.js (Branch-Bound Guards)",
    solutionBadge: "Enforced by tsc",
    solutionFilename: "middleware/plan.ts",
    solutionCode: `// Bound to /admin/* — a generated LayoutTree key.
export const requirePaidPlan = middleware("/admin/*", async ({ state }, next) => {
  if (state.user.tier === "free") return forbidden({ message: "Paid plan required" });
  return next({ planChecked: true });
});

// ✅ Inside the branch: compiles.
t.post("/admin/reports").use(requirePaidPlan).handler(...);

// ❌ Outside it: the mount is a type error, not a runtime crash.
t.get("/public/health").use(requirePaidPlan).handler(...);`,
    takeaway:
      "A branch-bound guard cannot be mounted outside its branch. Mounting it is a compile error, so an unguarded route never ships.",
  },
  {
    id: "client",
    label: "Response & Client Sync",
    icon: Waypoints,
    problemTitle: "Handwritten Fetch / OpenAPI Codegen",
    problemBadge: "Schema & Client Drift",
    problemFilename: "frontend/api.ts",
    problemCode: `// Option A: hand-written fetch — the URL and shape are guesses.
const res = await fetch("/api/admin/reports", {
  method: "POST",
  body: JSON.stringify({ title: "Q4" }),
});
const data = await res.json(); // any — drifts silently from the server

// Option B: keep an OpenAPI document in sync and run codegen
// after every route change, or the client falls behind.`,
    solutionTitle: "Taser.js (Manifest RPC)",
    solutionBadge: "Zero-Codegen Inference",
    solutionFilename: "src/client.ts",
    solutionCode: `import { createClient } from "@taserjs/client";
import type { AppManifest } from "./.taserjs/routes.gen.js";

const api = createClient<AppManifest>({ baseUrl: "http://localhost:3000" });

// Path, body, and response are all inferred from the route file.
const res = await api.admin.reports.$post({
  body: { title: "Q4 Metrics" },
});
const data = await res.json();
//    ^? { id: string; createdBy: string; title: string }`,
    takeaway:
      "The generated manifest types the client directly, so there is no OpenAPI document to maintain and no codegen step to forget.",
  },
  {
    id: "migration",
    label: "Incremental Adoption",
    icon: Plug,
    problemTitle: "All-or-Nothing Rewrites",
    problemBadge: "High Migration Risk",
    problemFilename: "legacy-server.ts",
    problemCode: `// Traditional framework switches force a big-bang rewrite:
// - Port 80 existing Express/Fastify routes at once
// - Re-implement auth, rate-limiting, and legacy webhooks
// - Freeze feature work for weeks while migrating

// Result: Teams stay stuck on untyped legacy routers.`,
    solutionTitle: "Taser.js (Host Pass-Through)",
    solutionBadge: "Adopt Route by Route",
    solutionFilename: "src/server.node.ts",
    solutionCode: `// src/server.node.ts — your existing Express app stays untouched
import express from "express";

const app = express();
app.use(express.json());

app.get("/legacy/health", (_req, res) => {
  res.json({ host: "express" });
});

export default app; // The plugin auto-detects this file.

// New src/routes/*.ts endpoints run through Taser.js first;
// anything unmatched falls through to this Express app.
// src/routes/users/$id.get.ts  ->  GET /users/:id  (Taser.js)
// GET /legacy/health           ->  Express         (pass-through)`,
    takeaway:
      "Because Taser.js compiles to standard Hono / Web Fetch, you can mount it in front of Express, Fastify, Hono, or Elysia and migrate one route at a time.",
  },
];

export function ProblemSolutionTabs() {
  const [activeTabId, setActiveTabId] = useState("context");
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  return (
    <section id="why-taser" className="relative bg-fd-muted/20 scroll-mt-14">
      <SectionSeparator />
      <div className="mx-auto max-w-(--fd-layout-width) px-6 py-16 md:py-24">
        <SectionHeader
          align="center"
          eyebrow="Why Developers Switch"
          title={
            <>
              Stop fighting <SectionAccent>router drift at scale</SectionAccent>
            </>
          }
          description="Traditional Node.js routers force trade-offs between clean folders, real type safety, and migration speed. Taser.js eliminates the compromises."
        />

        {/* Tab Switcher */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTabId;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTabId(tab.id)}
                className={cn(
                  "flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition-all duration-200 cursor-pointer",
                  isActive
                    ? "border-orange-500/40 bg-fd-card text-fd-foreground shadow-md shadow-orange-500/5 ring-1 ring-orange-500/30"
                    : "border-fd-border bg-fd-muted/30 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "size-4",
                    isActive ? "text-orange-500" : "text-fd-muted-foreground",
                  )}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dual Code Window */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Traditional API Card (The Problem) */}
          <WindowFrame
            title={activeTab.problemTitle}
            tone="rose"
            badge={
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                <AlertCircle className="size-3" />
                {activeTab.problemBadge}
              </span>
            }
          >
            <div className="hero-code-block text-xs">
              <DynamicCodeBlock
                code={activeTab.problemCode}
                lang="ts"
                codeblock={{
                  title: activeTab.problemFilename,
                  className: "!my-0 !rounded-none !border-0 !shadow-none !bg-transparent",
                  style: { width: "100%", fontSize: "12px" },
                }}
              />
            </div>
          </WindowFrame>

          {/* Taser Card (The Solution) */}
          <WindowFrame
            title={activeTab.solutionTitle}
            tone="emerald"
            badge={
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-3" />
                {activeTab.solutionBadge}
              </span>
            }
          >
            <div className="hero-code-block text-xs">
              <DynamicCodeBlock
                code={activeTab.solutionCode}
                lang="ts"
                codeblock={{
                  title: activeTab.solutionFilename,
                  className: "!my-0 !rounded-none !border-0 !shadow-none !bg-transparent",
                  style: { width: "100%", fontSize: "12px" },
                }}
              />
            </div>
          </WindowFrame>
        </div>

        {/* Bottom Takeaway Bar */}
        <div className="mt-6 rounded-xl border border-fd-border bg-fd-muted/30 p-4 text-center text-xs text-fd-muted-foreground">
          <span className="font-semibold text-fd-foreground">Key Takeaway: </span>
          {activeTab.takeaway}
        </div>
      </div>
    </section>
  );
}
