"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  Archive,
  CircleDot,
  CornerDownRight,
  KeyRound,
  ShieldAlert,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";

/**
 * One request as a type-safe cascade:
 *
 *   App (context.ts)                  → ctx
 *     └ Layout (t.layout('/admin/*'))
 *         ├ requireAuth               → + state.user
 *         └ withStorage               → + storage
 *     └ Route (POST /admin/reports)
 *         ├ requirePaidPlan           → + state.planChecked
 *         └ handler                   ← ctx · state · storage
 *
 * Outer box arrows curve from the left edge into the next scope;
 * inner middleware arrows curve from the right edge into the next step.
 */

type ToneKey = "sky" | "violet" | "emerald" | "amber" | "rose" | "orange";
type NodeId = "app" | "layout" | "auth" | "storage" | "route" | "plan" | "handler";
type StepId = Exclude<NodeId, "layout" | "route">;

const TONE: Record<
  ToneKey,
  {
    border: string;
    activeBorder: string;
    glow: string;
    badge: string;
    icon: string;
    stroke: string;
  }
> = {
  sky: {
    border: "border-sky-500/25 dark:border-sky-400/25",
    activeBorder: "border-sky-500/60 dark:border-sky-400/60",
    glow: "shadow-[0_8px_30px_-12px_rgba(14,165,233,0.28)]",
    badge:
      "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-sky-400/25 dark:text-sky-300",
    icon: "text-sky-600 dark:text-sky-400",
    stroke: "#38bdf8",
  },
  violet: {
    border: "border-violet-500/25 dark:border-violet-400/25",
    activeBorder: "border-violet-500/55 dark:border-violet-400/55",
    glow: "shadow-[0_10px_36px_-14px_rgba(139,92,246,0.22)]",
    badge:
      "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:text-violet-300",
    icon: "text-violet-600 dark:text-violet-400",
    stroke: "#a78bfa",
  },
  emerald: {
    border: "border-emerald-500/25 dark:border-emerald-400/25",
    activeBorder: "border-emerald-500/60 dark:border-emerald-400/60",
    glow: "shadow-[0_8px_28px_-12px_rgba(16,185,129,0.25)]",
    badge:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:text-emerald-300",
    icon: "text-emerald-600 dark:text-emerald-400",
    stroke: "#34d399",
  },
  amber: {
    border: "border-amber-500/25 dark:border-amber-400/25",
    activeBorder: "border-amber-500/60 dark:border-amber-400/60",
    glow: "shadow-[0_8px_28px_-12px_rgba(245,158,11,0.25)]",
    badge:
      "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:text-amber-300",
    icon: "text-amber-600 dark:text-amber-400",
    stroke: "#fbbf24",
  },
  rose: {
    border: "border-rose-500/25 dark:border-rose-400/25",
    activeBorder: "border-rose-500/60 dark:border-rose-400/60",
    glow: "shadow-[0_8px_28px_-12px_rgba(244,63,94,0.25)]",
    badge:
      "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:border-rose-400/25 dark:text-rose-300",
    icon: "text-rose-600 dark:text-rose-400",
    stroke: "#fb7185",
  },
  orange: {
    border: "border-orange-500/35 dark:border-orange-400/35",
    activeBorder: "border-orange-500/70 dark:border-orange-400/70",
    glow: "shadow-[0_10px_34px_-12px_rgba(249,115,22,0.32)]",
    badge:
      "border-orange-500/25 bg-orange-500/10 text-orange-700 dark:border-orange-400/25 dark:text-orange-300",
    icon: "text-orange-600 dark:text-orange-400",
    stroke: "#fb923c",
  },
};

interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface CurvedEdge {
  id: string;
  d: string;
  tone: ToneKey;
  delay: number;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function getOffsetBox(el: HTMLElement, root: HTMLElement): BoxRect {
  let left = 0;
  let top = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== root) {
    left += cur.offsetLeft;
    top += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return {
    left,
    top,
    width: el.offsetWidth,
    height: el.offsetHeight,
  };
}

function buildLeftCurve(from: BoxRect, to: BoxRect): string {
  const x1 = from.left;
  const y1 = from.top + from.height * 0.52;
  const x2 = to.left - 1;
  const y2 = to.top + 22;
  const bulge = Math.min(x1, x2) - 22;
  return `M ${x1} ${y1} C ${bulge} ${y1}, ${bulge} ${y2}, ${x2} ${y2}`;
}

function buildRightCurve(from: BoxRect, to: BoxRect): string {
  const x1 = from.left + from.width;
  const y1 = from.top + from.height * 0.52;
  const x2 = to.left + to.width + 1;
  const y2 = to.top + to.height * 0.5;
  const bulge = Math.max(x1, x2) + 18;
  return `M ${x1} ${y1} C ${bulge} ${y1}, ${bulge} ${y2}, ${x2} ${y2}`;
}

function StepCard({
  id,
  registerRef,
  icon: Icon,
  title,
  file,
  yields,
  tone,
  highlighted,
  onHover,
  delay,
  reduceMotion,
  children,
}: {
  id: StepId;
  registerRef: (id: NodeId) => (el: HTMLDivElement | null) => void;
  icon: LucideIcon;
  title: string;
  file?: string;
  yields: ReactNode;
  tone: ToneKey;
  highlighted: boolean;
  onHover: (id: StepId | null) => void;
  delay: number;
  reduceMotion: boolean;
  children: ReactNode;
}) {
  const t = TONE[tone];
  return (
    <motion.div
      ref={registerRef(id)}
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => onHover(id)}
      onMouseLeave={() => onHover(null)}
      className={cn(
        "group relative overflow-hidden rounded-xl border bg-fd-card/90 backdrop-blur-md transition-all duration-200",
        highlighted ? t.activeBorder : t.border,
        t.glow,
      )}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent dark:via-white/10"
        aria-hidden
      />

      <div className="flex items-center justify-between gap-2 border-b border-fd-border/60 bg-fd-muted/30 px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px]">
          <Icon className={cn("size-3.5 shrink-0", t.icon)} aria-hidden />
          <span className="font-semibold text-fd-foreground">{title}</span>
          {file ? (
            <span className="hidden truncate text-fd-muted-foreground sm:inline">
              {file}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1 font-mono text-[10px]">
          {yields}
        </div>
      </div>

      <div className="space-y-0.5 px-3 py-2 font-mono text-[11.5px] leading-[1.45] text-fd-foreground/90">
        {children}
      </div>
    </motion.div>
  );
}

function ScopeContainer({
  id,
  registerRef,
  label,
  route,
  file,
  delay,
  reduceMotion,
  className,
  children,
}: {
  id: "layout" | "route";
  registerRef: (id: NodeId) => (el: HTMLDivElement | null) => void;
  label: string;
  route: string;
  file: string;
  delay: number;
  reduceMotion: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = TONE.violet;
  return (
    <motion.div
      ref={registerRef(id)}
      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "relative rounded-2xl border border-dashed bg-fd-muted/15 p-2.5 pr-6 backdrop-blur-xs sm:p-3 sm:pr-7",
        t.border,
        t.glow,
        className,
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px]">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-semibold",
              t.badge,
            )}
          >
            <CornerDownRight className="size-3 shrink-0" aria-hidden />
            {label}
          </span>
          <span className="truncate text-fd-foreground/85">{route}</span>
        </div>
        <span className="hidden shrink-0 font-mono text-[10px] text-fd-muted-foreground sm:inline">
          {file}
        </span>
      </div>
      {children}
    </motion.div>
  );
}

export function HeroDemo() {
  const reduceMotion = useReducedMotion() ?? false;
  const [hovered, setHovered] = useState<StepId | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Partial<Record<NodeId, HTMLDivElement | null>>>({});
  const [edges, setEdges] = useState<CurvedEdge[]>([]);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });

  const registerRef = (id: NodeId) => (el: HTMLDivElement | null) => {
    nodeRefs.current[id] = el;
  };

  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const measure = () => {
      const getBox = (id: NodeId): BoxRect | null => {
        const el = nodeRefs.current[id];
        return el ? getOffsetBox(el, root) : null;
      };

      const app = getBox("app");
      const layout = getBox("layout");
      const auth = getBox("auth");
      const storage = getBox("storage");
      const route = getBox("route");
      const plan = getBox("plan");
      const handler = getBox("handler");

      const nextEdges: CurvedEdge[] = [];
      if (app && layout) {
        nextEdges.push({
          id: "app-layout",
          d: buildLeftCurve(app, layout),
          tone: "violet",
          delay: 0,
        });
      }
      if (auth && storage) {
        nextEdges.push({
          id: "auth-storage",
          d: buildRightCurve(auth, storage),
          tone: "amber",
          delay: 0.35,
        });
      }
      if (layout && route) {
        nextEdges.push({
          id: "layout-route",
          d: buildLeftCurve(layout, route),
          tone: "violet",
          delay: 0.7,
        });
      }
      if (plan && handler) {
        nextEdges.push({
          id: "plan-handler",
          d: buildRightCurve(plan, handler),
          tone: "orange",
          delay: 1.05,
        });
      }

      setSvgSize({ width: root.offsetWidth, height: root.offsetHeight });
      setEdges(nextEdges);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={rootRef} className="relative mx-auto w-full max-w-[560px] pl-6 sm:pl-7">
      {/* Soft ambient radial glow + subtle dot grid */}
      <div
        className="pointer-events-none absolute -inset-6 rounded-3xl bg-[radial-gradient(ellipse_at_60%_45%,var(--color-fd-primary),transparent_68%)] opacity-[0.07]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -inset-4 rounded-3xl opacity-[0.35] dark:opacity-[0.22]"
        style={{
          backgroundImage:
            "radial-gradient(circle, color-mix(in oklab, var(--color-fd-muted-foreground) 32%, transparent) 1px, transparent 1px)",
          backgroundSize: "18px 18px",
          maskImage:
            "radial-gradient(ellipse 85% 85% at 50% 50%, black 40%, transparent 100%)",
        }}
        aria-hidden
      />

      {/* Curved SVG connectors overlay */}
      {svgSize.width > 0 && (
        <svg
          width={svgSize.width}
          height={svgSize.height}
          viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
          className="pointer-events-none absolute inset-0 z-10 overflow-visible"
          aria-hidden
        >
          <defs>
            {(["violet", "amber", "orange"] as const).map((tone) => (
              <marker
                key={tone}
                id={`hero-arrow-${tone}`}
                viewBox="0 0 8 8"
                refX="6"
                refY="4"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path
                  d="M 1.5 1.5 L 6 4 L 1.5 6.5"
                  fill="none"
                  stroke={TONE[tone].stroke}
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
            ))}
          </defs>

          {edges.map((edge) => (
            <g key={edge.id} style={{ color: TONE[edge.tone].stroke }}>
              {/* Subtle base curve */}
              <path
                d={edge.d}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeOpacity={0.22}
              />
              {/* Dashed animated flow */}
              <motion.path
                d={edge.d}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.5}
                strokeOpacity={0.78}
                strokeLinecap="round"
                strokeDasharray="4 6"
                markerEnd={`url(#hero-arrow-${edge.tone})`}
                initial={reduceMotion ? false : { strokeDashoffset: 0 }}
                animate={reduceMotion ? undefined : { strokeDashoffset: -20 }}
                transition={{
                  duration: 1.4,
                  repeat: Infinity,
                  ease: "linear",
                  delay: edge.delay * 0.3,
                }}
              />
              {/* Travelling pulse dot */}
              {!reduceMotion && (
                <circle r={2.2} fill="currentColor">
                  <animateMotion
                    dur="2.2s"
                    begin={`${edge.delay}s`}
                    repeatCount="indefinite"
                    path={edge.d}
                    keyPoints="0;1"
                    keyTimes="0;1"
                    calcMode="linear"
                  />
                  <animate
                    attributeName="opacity"
                    values="0;1;1;0"
                    keyTimes="0;0.12;0.85;1"
                    dur="2.2s"
                    begin={`${edge.delay}s`}
                    repeatCount="indefinite"
                  />
                </circle>
              )}
            </g>
          ))}
        </svg>
      )}

      <div className="relative flex flex-col">
        {/* Tier 1: App Context */}
        <div className="w-full sm:w-[78%]">
          <StepCard
            id="app"
            registerRef={registerRef}
            icon={Terminal}
            title="App"
            file="context.ts"
            tone="sky"
            highlighted={hovered === "app"}
            onHover={setHovered}
            delay={0.04}
            reduceMotion={reduceMotion}
            yields={
              <span
                className={cn(
                  "rounded-md border px-1.5 py-0.5 font-medium",
                  TONE.sky.badge,
                )}
              >
                + ctx
              </span>
            }
          >
            <p className="truncate">
              <span className="text-fd-muted-foreground">boot</span>(){" "}
              <span className="text-fd-muted-foreground">→</span> {"{ logger }"}
            </p>
            <p className="truncate">
              <span className="text-fd-muted-foreground">request</span>(){" "}
              <span className="text-fd-muted-foreground">→</span> {"{ requestId }"}
            </p>
          </StepCard>
        </div>

        <div className="h-5" aria-hidden />

        {/* Tier 2: Layout Scope */}
        <div className="sm:pl-4">
          <ScopeContainer
            id="layout"
            registerRef={registerRef}
            label="Layout"
            route="t.layout('/admin/*')"
            file="routes/admin.ts"
            delay={0.12}
            reduceMotion={reduceMotion}
          >
            <StepCard
              id="auth"
              registerRef={registerRef}
              icon={KeyRound}
              title="requireAuth"
              tone="emerald"
              highlighted={hovered === "auth"}
              onHover={setHovered}
              delay={0.18}
              reduceMotion={reduceMotion}
              yields={
                <span
                  className={cn(
                    "rounded-md border px-1.5 py-0.5 font-medium",
                    TONE.emerald.badge,
                  )}
                >
                  + state.user
                </span>
              }
            >
              <p className="truncate">
                <code>
                  next({"{"} user {"}"})
                </code>
              </p>
            </StepCard>

            <div className="h-3.5" aria-hidden />

            <StepCard
              id="storage"
              registerRef={registerRef}
              icon={Archive}
              title="withStorage"
              tone="amber"
              highlighted={hovered === "storage"}
              onHover={setHovered}
              delay={0.24}
              reduceMotion={reduceMotion}
              yields={
                <span
                  className={cn(
                    "rounded-md border px-1.5 py-0.5 font-medium",
                    TONE.amber.badge,
                  )}
                >
                  + storage
                </span>
              }
            >
              <p className="truncate">
                <code>
                  next.provide({"{"} storage {"}"})
                </code>
              </p>
            </StepCard>
          </ScopeContainer>
        </div>

        <div className="h-5" aria-hidden />

        {/* Tier 3: Route Endpoint */}
        <div className="sm:pl-8">
          <ScopeContainer
            id="route"
            registerRef={registerRef}
            label="Route"
            route="POST /admin/reports"
            file="reports.post.ts"
            delay={0.3}
            reduceMotion={reduceMotion}
          >
            <StepCard
              id="plan"
              registerRef={registerRef}
              icon={ShieldAlert}
              title="requirePaidPlan"
              tone="rose"
              highlighted={hovered === "plan"}
              onHover={setHovered}
              delay={0.36}
              reduceMotion={reduceMotion}
              yields={
                <span
                  className={cn(
                    "rounded-md border px-1.5 py-0.5 font-medium",
                    TONE.rose.badge,
                  )}
                >
                  + state.planChecked
                </span>
              }
            >
              <p className="truncate">
                <span className="text-fd-muted-foreground">if</span> (user.tier ==={" "}
                <span className="text-rose-500 dark:text-rose-400">&quot;free&quot;</span>){" "}
                <span className="text-fd-muted-foreground">return</span> forbidden()
              </p>
            </StepCard>

            <div className="h-3.5" aria-hidden />

            <StepCard
              id="handler"
              registerRef={registerRef}
              icon={CircleDot}
              title="handler"
              tone="orange"
              highlighted={hovered === "handler"}
              onHover={setHovered}
              delay={0.42}
              reduceMotion={reduceMotion}
              yields={
                <div className="flex flex-wrap items-center gap-1">
                  <span
                    className={cn(
                      "rounded border px-1 py-0.5 transition-transform duration-150",
                      TONE.sky.badge,
                      hovered === "app" && "scale-105 ring-1 ring-sky-400/60",
                    )}
                  >
                    ctx
                  </span>
                  <span
                    className={cn(
                      "rounded border px-1 py-0.5 transition-transform duration-150",
                      TONE.emerald.badge,
                      (hovered === "auth" || hovered === "plan") &&
                        "scale-105 ring-1 ring-emerald-400/60",
                    )}
                  >
                    state
                  </span>
                  <span
                    className={cn(
                      "rounded border px-1 py-0.5 transition-transform duration-150",
                      TONE.amber.badge,
                      hovered === "storage" && "scale-105 ring-1 ring-amber-400/60",
                    )}
                  >
                    storage
                  </span>
                </div>
              }
            >
              <p className="truncate">
                <span className="text-fd-muted-foreground">return</span> created({"{"} by, key,
                tier {"}"})
              </p>
            </StepCard>
          </ScopeContainer>
        </div>
      </div>
    </div>
  );
}
