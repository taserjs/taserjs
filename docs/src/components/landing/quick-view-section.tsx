"use client";

import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";
import { AlertTriangle, CheckCircle2, FolderTree, ShieldAlert, Waypoints } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/cn";

import { SectionAccent, SectionHeader } from "./section-header";
import { SectionSeparator } from "./section-separator";
import { WindowFrame } from "./window-frame";

type GuardMode = "valid" | "invalid";

const VALID_CODE = `// src/routes/admin/reports.post.ts
import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { requireActive } from "../../middleware/active";

export default t
  .post("/admin/reports")
  .use(requireActive) // ✅ Inside /admin/* branch
  .handler(({ state }) => {
    // state.user (from admin.ts) + state.tier (from requireActive)
    return created({ by: state.user.id, tier: state.tier });
  });`;

const INVALID_CODE = `// src/routes/public/health.get.ts
import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";
import { requireActive } from "../../middleware/active";

export default t
  .get("/public/health")
  .use(requireActive) // ❌ Compile-time error!
  .handler(() => ok({ status: "ok" }));`;

const steps = [
  {
    step: "01",
    icon: FolderTree,
    title: "Folders define middleware order",
    description:
      "Drop a layout file like routes/admin.ts and every route under admin/ inherits its typed state. No global Variables generics or manual app.use() ordering.",
    tone: "text-violet-500 bg-violet-500/10 border-violet-500/20",
  },
  {
    step: "02",
    icon: ShieldAlert,
    title: "tsc enforces branch boundaries",
    description:
      "Bind reusable middleware to a URL branch with middleware('/admin/*', ...). Mounting an admin guard on /public/* fails TypeScript compilation before code ever runs.",
    tone: "text-orange-500 bg-orange-500/10 border-orange-500/20",
  },
  {
    step: "03",
    icon: Waypoints,
    title: "Zero-codegen client RPC",
    description:
      "routes.gen.ts exports AppManifest. Pass it to createClient<AppManifest>() for full route, input, and response inference with no OpenAPI build step.",
    tone: "text-emerald-500 bg-emerald-500/10 border-emerald-500/20",
  },
];

export function QuickViewSection() {
  const [mode, setMode] = useState<GuardMode>("valid");
  const isValid = mode === "valid";

  return (
    <section id="quick-view" className="relative scroll-mt-14">
      <SectionSeparator />
      <div className="mx-auto max-w-(--fd-layout-width) px-6 py-16 md:py-24">
        <SectionHeader
          align="center"
          className="mb-12"
          eyebrow="Quick View"
          title={
            <>
              One folder tree. <SectionAccent>Compiler-enforced boundaries.</SectionAccent>
            </>
          }
          description="Your filesystem is the single source of truth. Try mounting an /admin-scoped middleware on a public route to see what tsc catches at build time."
        />

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left: 3-step mental model */}
          <div className="space-y-4 lg:col-span-5">
            {steps.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-fd-border bg-fd-card/60 p-5 transition-colors hover:border-fd-primary/30"
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-xl border",
                        item.tone,
                      )}
                    >
                      <Icon className="size-4" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-fd-muted-foreground">
                          {item.step}
                        </span>
                        <h3 className="text-sm font-semibold text-fd-foreground">{item.title}</h3>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-fd-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Interactive tsc Branch Guard */}
          <div className="lg:col-span-7">
            <WindowFrame
              title="Interactive tsc Branch Guard"
              tone={isValid ? "emerald" : "rose"}
              badge={
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold",
                    isValid
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400",
                  )}
                >
                  {isValid ? (
                    <>
                      <CheckCircle2 className="size-3" aria-hidden />
                      tsc: 0 errors
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="size-3" aria-hidden />
                      tsc: 1 error
                    </>
                  )}
                </span>
              }
              subHeader={
                <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setMode("valid")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[11px] font-medium transition-all cursor-pointer",
                      isValid
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/30"
                        : "border-fd-border bg-fd-muted/30 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground",
                    )}
                  >
                    <CheckCircle2 className="size-3.5 text-emerald-500" aria-hidden />
                    Mount on /admin/reports
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("invalid")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[11px] font-medium transition-all cursor-pointer",
                      !isValid
                        ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300 ring-1 ring-rose-500/30"
                        : "border-fd-border bg-fd-muted/30 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground",
                    )}
                  >
                    <AlertTriangle className="size-3.5 text-rose-500" aria-hidden />
                    Mount on /public/health
                  </button>
                </div>
              }
            >
              <div className="hero-code-block text-xs">
                <DynamicCodeBlock
                  code={isValid ? VALID_CODE : INVALID_CODE}
                  lang="ts"
                  codeblock={{
                    title: isValid
                      ? "src/routes/admin/reports.post.ts"
                      : "src/routes/public/health.get.ts",
                    className: "!my-0 !rounded-none !border-0 !shadow-none !bg-transparent",
                    style: { width: "100%", fontSize: "12px" },
                  }}
                />
              </div>

              {/* Compiler output strip */}
              <div
                className={cn(
                  "border-t px-4 py-3 font-mono text-[11px] leading-relaxed",
                  isValid
                    ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                    : "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                )}
              >
                {isValid ? (
                  <p>
                    <span className="font-semibold">✓ Type-check passed:</span>{" "}
                    <code className="font-semibold">requireActive</code> is bound to{" "}
                    <code>"/admin"</code> and receives <code>state.user</code> from{" "}
                    <code>routes/admin.ts</code>.
                  </p>
                ) : (
                  <p>
                    <span className="font-semibold">error TS2345:</span>{" "}
                    <code>requireActive</code> is scoped to branch <code>"/admin"</code> and cannot
                    be mounted on <code>"/public/health"</code> — missing ancestor{" "}
                    <code>state.user</code>.
                  </p>
                )}
              </div>
            </WindowFrame>
          </div>
        </div>
      </div>
    </section>
  );
}
