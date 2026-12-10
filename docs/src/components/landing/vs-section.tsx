import { Check, Minus, X } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/cn";

import { SectionAccent, SectionHeader } from "./section-header";
import { SectionSeparator } from "./section-separator";

type Mark = "yes" | "no" | "partial";

interface Row {
  label: string;
  taser: Mark;
  trpc: Mark;
  orpc: Mark;
  hono: Mark;
  note?: string;
}

const ROWS: Row[] = [
  {
    label: "Your folders are the router",
    taser: "yes",
    trpc: "no",
    orpc: "partial",
    hono: "no",
    note: "No registry file to keep in sync with the tree.",
  },
  {
    label: "Cascading context, state, and services without casts",
    taser: "yes",
    trpc: "partial",
    orpc: "partial",
    hono: "no",
    note: "Layouts cascade typed state down the tree; tsc rejects a guard mounted outside its branch.",
  },
  {
    label: "Real REST: verbs, status codes, cookies, file uploads",
    taser: "yes",
    trpc: "no",
    orpc: "partial",
    hono: "yes",
  },
  {
    label: "Typed client, inferred from routes",
    taser: "yes",
    trpc: "yes",
    orpc: "yes",
    hono: "yes",
    note: "No hand-written spec or DTO layer. The manifest is regenerated from your route files on every build.",
  },
  {
    label: "Drop into an existing Express or Fastify app",
    taser: "yes",
    trpc: "no",
    orpc: "no",
    hono: "partial",
    note: "Host pass-through via server.node.ts.",
  },
  {
    label: "Publish an OpenAPI spec",
    taser: "yes",
    trpc: "partial",
    orpc: "yes",
    hono: "partial",
    note: "@taserjs/openapi generates OpenAPI 3.1 specs and Scalar docs from your routes.",
  },
  {
    label: "Ships with a TanStack Query adapter",
    taser: "yes",
    trpc: "yes",
    orpc: "yes",
    hono: "no",
    note: "@taserjs/tanstack-query infers keys, queries, and mutations from AppManifest.",
  },
  {
    label: "Batches requests out of the box",
    taser: "no",
    trpc: "yes",
    orpc: "yes",
    hono: "no",
  },
];

const MARK_STYLES: Record<Mark, string> = {
  yes: "text-emerald-600 dark:text-emerald-400",
  partial: "text-amber-600 dark:text-amber-400",
  no: "text-fd-muted-foreground/35",
};

function MarkCell({ mark, srLabel }: { mark: Mark; srLabel: string }) {
  return (
    <span className={cn("inline-flex", MARK_STYLES[mark])}>
      {mark === "yes" ? (
        <Check className="size-4" aria-hidden />
      ) : mark === "partial" ? (
        <Minus className="size-4" aria-hidden />
      ) : (
        <X className="size-4" aria-hidden />
      )}
      <span className="sr-only">{srLabel}</span>
    </span>
  );
}

const MARK_LABEL: Record<Mark, string> = {
  yes: "yes",
  partial: "partial",
  no: "no",
};

export function VsSection() {
  return (
    <section id="compare" className="relative bg-fd-muted/20 scroll-mt-14">
      <SectionSeparator />
      <div className="mx-auto max-w-(--fd-layout-width) px-6 py-16 md:py-24">
        <SectionHeader
          align="center"
          className="mb-10"
          eyebrow="Honest Comparison"
          title={
            <>
              What you get, and <SectionAccent>what you give up</SectionAccent>
            </>
          }
          description="No framework wins every row. This is the table we would want to read before picking one."
        />

        <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-fd-border/60 bg-fd-background scrollbar-thin">
          <table className="w-full min-w-[500px] sm:min-w-[680px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-[175px] max-w-[175px] sm:w-auto sm:max-w-none bg-fd-background px-3 sm:px-4 py-3 text-left font-medium text-fd-muted-foreground">
                  Capability
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-center font-semibold text-fd-foreground">
                  Taser.js
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-center font-medium text-fd-muted-foreground">
                  tRPC
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-center font-medium text-fd-muted-foreground">
                  oRPC
                </th>
                <th className="whitespace-nowrap px-3 py-3 text-center font-medium text-fd-muted-foreground">
                  Hono RPC
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.label} className="group">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 w-[175px] max-w-[175px] sm:w-auto sm:max-w-none border-t border-fd-border/60 bg-fd-background px-3 sm:px-4 py-3 text-left font-normal"
                  >
                    <span className="text-fd-foreground">{row.label}</span>
                    {row.note ? (
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-fd-muted-foreground/80">
                        {row.note}
                      </span>
                    ) : null}
                  </th>
                  <td className="border-t border-fd-border/60 bg-fd-card/40 px-3 py-3 text-center">
                    <MarkCell mark={row.taser} srLabel={`Taser.js: ${MARK_LABEL[row.taser]}`} />
                  </td>
                  <td className="border-t border-fd-border/60 px-3 py-3 text-center">
                    <MarkCell mark={row.trpc} srLabel={`tRPC: ${MARK_LABEL[row.trpc]}`} />
                  </td>
                  <td className="border-t border-fd-border/60 px-3 py-3 text-center">
                    <MarkCell mark={row.orpc} srLabel={`oRPC: ${MARK_LABEL[row.orpc]}`} />
                  </td>
                  <td className="border-t border-fd-border/60 px-3 py-3 text-center">
                    <MarkCell mark={row.hono} srLabel={`Hono RPC: ${MARK_LABEL[row.hono]}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-8 rounded-xl border border-fd-border bg-fd-card/60 p-5 md:p-6">
          <h3 className="text-sm font-semibold text-fd-foreground">Pick Taser.js if</h3>
          <ul className="mt-3 grid gap-3 md:grid-cols-3">
            {[
              "Other clients (mobile, partners, scripts) will call this API.",
              "You want auth boundaries the compiler checks, not reviewers.",
              "You have a live Express or Fastify app and can't freeze it to migrate.",
            ].map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 text-xs leading-relaxed text-fd-muted-foreground"
              >
                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <Check className="size-3" aria-hidden />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="mt-6 text-center text-xs text-fd-muted-foreground">
          Missing a row?{" "}
          <Link href="/docs" className="text-fd-primary hover:underline">
            Read the docs
          </Link>{" "}
          or open an issue. This table is maintained, not marketing.
        </p>
      </div>
    </section>
  );
}
