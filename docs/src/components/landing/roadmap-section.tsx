import { ArrowRight, FileText, Layers, MessageSquarePlus, Waypoints } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { gitConfig } from "@/lib/shared";

import { SectionAccent, SectionHeader } from "./section-header";
import { SectionSeparator } from "./section-separator";

interface RoadmapItem {
  id: string;
  title: string;
  status: "in-progress" | "planned";
  icon: ReactNode;
  iconTone: "orange" | "sky" | "violet";
  /** What is true today, so nobody is surprised after adopting. */
  today: string;
  /** The workaround that works right now. */
  workaround: string;
}

const roadmapItems: RoadmapItem[] = [
  {
    id: "openapi",
    title: "OpenAPI 3.1 export",
    status: "in-progress",
    icon: <FileText className="size-5" />,
    iconTone: "orange",
    today:
      "No CLI command emits an OpenAPI document yet. The typed client needs none, but non-TypeScript consumers do.",
    workaround:
      ".returns() already holds the schemas — export them yourself, or generate a spec from AppManifest while this lands.",
  },
  {
    id: "tanstack-query",
    title: "TanStack Query adapter",
    status: "planned",
    icon: <Waypoints className="size-5" />,
    iconTone: "sky",
    today:
      "No @taserjs/tanstack-query package yet, so queryKey and queryOptions are written by hand.",
    workaround:
      "createClient and InferResponseType work with useQuery today — see the typed client guide for the pattern.",
  },
  {
    id: "inertia",
    title: "Inertia.js adapter",
    status: "planned",
    icon: <Layers className="size-5" />,
    iconTone: "violet",
    today:
      "No @taserjs/inertia package yet, so a full-stack monolithic app needs a separate framework alongside the API.",
    workaround:
      "Pair the typed client with any React or Vue app today — the API is framework-agnostic.",
  },
];

const toneStyles = {
  orange: {
    icon: "border-orange-500/20 bg-orange-500/10 text-orange-600 dark:text-orange-400",
    badge: "border-orange-500/20 bg-orange-500/10 text-orange-600 dark:text-orange-400",
    hover: "hover:border-orange-500/30",
  },
  sky: {
    icon: "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400",
    badge: "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400",
    hover: "hover:border-sky-500/30",
  },
  violet: {
    icon: "border-violet-500/20 bg-violet-500/10 text-violet-600 dark:text-violet-400",
    badge: "border-violet-500/20 bg-violet-500/10 text-violet-600 dark:text-violet-400",
    hover: "hover:border-violet-500/30",
  },
};

const issuesUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}/issues/new/choose`;
const issuesListUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}/issues`;

/**
 * Sits after the primary CTA. Naming what is not built yet is a trust move, not an argument
 * against adopting — so it stays below the decision point.
 */
export function RoadmapSection() {
  return (
    <section id="roadmap" className="relative scroll-mt-14">
      <SectionSeparator />
      <div className="mx-auto max-w-(--fd-layout-width) px-6 py-16 md:py-24">
        <SectionHeader
          align="center"
          className="mb-10"
          eyebrow="Roadmap"
          title={
            <>
              What is <SectionAccent>next</SectionAccent>
            </>
          }
          description="Three things are not built yet. Here they are, with what works today in the meantime."
        />

        <div className="landing-animate-in landing-delay-2 mx-auto grid max-w-5xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {roadmapItems.map((item) => {
            const styles = toneStyles[item.iconTone];
            return (
              <div
                key={item.id}
                className={cn(
                  "group relative flex flex-col overflow-hidden rounded-xl border border-fd-border bg-fd-card p-5 shadow-sm transition-all duration-300",
                  "hover:-translate-y-0.5 hover:shadow-md",
                  styles.hover,
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <div
                    className={cn(
                      "flex size-9 items-center justify-center rounded-lg border transition-transform duration-300 group-hover:scale-105",
                      styles.icon,
                    )}
                  >
                    {item.icon}
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold",
                      styles.badge,
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        item.status === "in-progress"
                          ? "bg-current animate-pulse"
                          : "bg-current/50",
                      )}
                      aria-hidden
                    />
                    {item.status === "in-progress" ? "In progress" : "Planned"}
                  </span>
                </div>

                <h3 className="mt-3.5 text-sm font-semibold tracking-tight text-fd-foreground">
                  {item.title}
                </h3>

                <p className="mt-1.5 text-xs leading-relaxed text-fd-muted-foreground">
                  {item.today}
                </p>

                <div className="mt-3.5 rounded-lg border border-fd-border/60 bg-fd-muted/30 p-2.5">
                  <p className="font-mono text-[9px] font-semibold tracking-wider text-fd-muted-foreground uppercase">
                    Works today
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-fd-foreground/90">
                    {item.workaround}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Feature request callout */}
        <div className="landing-animate-in landing-delay-3 mx-auto mt-6 max-w-5xl">
          <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-fd-border bg-fd-muted/20 p-5 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-fd-border bg-fd-card text-fd-muted-foreground">
                <MessageSquarePlus className="size-4.5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold text-fd-foreground">
                  Need something that is missing?
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-fd-muted-foreground">
                  Request a feature or report a bug — every issue is read.
                </p>
              </div>
            </div>
            <a
              href={issuesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-fd-primary px-4 py-2 text-xs font-medium text-fd-primary-foreground transition-all duration-300 hover:opacity-90 hover:-translate-y-0.5"
            >
              Open an issue
              <ArrowRight className="size-3.5" aria-hidden />
            </a>
          </div>
          <p className="mt-2.5 text-center font-mono text-[10px] text-fd-muted-foreground/70">
            or browse{" "}
            <a
              href={issuesListUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-fd-primary hover:underline"
            >
              open issues
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
