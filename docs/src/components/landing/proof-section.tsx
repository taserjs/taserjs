import Link from "next/link";

import { SectionSeparator } from "./section-separator";

/**
 * Two sources, both verifiable:
 *   - throughput: packages/runtime/bench/baseline.json (Node 24.7.0, 15 rounds, vs. raw Hono)
 *   - size: bundlephobia.com/package/@taserjs/router (11,307 B min / 4,207 B gzip at v0.3.2)
 */
const PROOFS = [
  {
    value: "0.4%",
    label: "overhead on a plain route",
    detail: "229k vs 233k req/s against raw Hono",
    href: "/docs/how-it-works/architecture",
  },
  {
    value: "5.9%",
    label: "mean overhead, 14 scenarios",
    detail: "layouts, validation, cookies, params, query",
    href: "/docs/how-it-works/request-lifecycle",
  },
  {
    value: "11.3 kB",
    unit: "minified",
    label: "router, dependencies excluded",
    detail: "the whole @taserjs/router package",
    href: "https://bundlephobia.com/package/@taserjs/router",
    external: true,
  },
  {
    value: "4.2 kB",
    unit: "minified + gzipped",
    label: "what ships to the browser",
    detail: "measured by bundlephobia",
    href: "https://bundlephobia.com/package/@taserjs/router",
    external: true,
  },
];

export function ProofSection() {
  return (
    <section id="proof" className="relative scroll-mt-14 border-y border-fd-border/60">
      <SectionSeparator />
      <div className="mx-auto max-w-(--fd-layout-width) px-6 py-10 md:py-12">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
          {PROOFS.map((proof) => (
            <div key={proof.label}>
              <dd className="text-2xl font-semibold tracking-tight text-fd-foreground md:text-3xl">
                {proof.value}
                {proof.unit ? (
                  <span className="ml-1.5 font-mono text-[11px] font-normal text-fd-muted-foreground">
                    {proof.unit}
                  </span>
                ) : null}
              </dd>
              <dt className="mt-1 text-sm font-medium text-fd-foreground">{proof.label}</dt>
              <p className="mt-1 text-xs leading-relaxed text-fd-muted-foreground">
                {proof.detail}
              </p>
              {proof.external ? (
                <a
                  href={proof.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block font-mono text-[11px] text-fd-primary hover:underline"
                >
                  Verify →
                </a>
              ) : (
                <Link
                  href={proof.href}
                  className="mt-2 inline-block font-mono text-[11px] text-fd-primary hover:underline"
                >
                  Details →
                </Link>
              )}
            </div>
          ))}
        </dl>
        <p className="mt-8 font-mono text-[11px] text-fd-muted-foreground/70">
          Throughput vs. an equivalent raw Hono app on the same hardware (
          <span className="text-fd-muted-foreground">packages/runtime/bench/baseline.json</span>).
          Size measured by{" "}
          <a
            href="https://bundlephobia.com/package/@taserjs/router"
            target="_blank"
            rel="noopener noreferrer"
            className="text-fd-primary hover:underline"
          >
            bundlephobia
          </a>
          , dependencies excluded.
        </p>
      </div>
    </section>
  );
}
