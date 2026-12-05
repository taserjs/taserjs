import { Braces, Layers, Plug, ShieldCheck, Sparkles, Waypoints } from "lucide-react";
import type { ReactNode } from "react";

import { FeatureCard } from "./feature-card";
import type { IconTone } from "./feature-card";
import { SectionAccent, SectionHeader } from "./section-header";
import { SectionSeparator } from "./section-separator";

const features: {
  icon: ReactNode;
  title: string;
  description: string;
  iconTone: IconTone;
  href: string;
}[] = [
  {
    icon: <Braces />,
    title: "Cascading Filesystem Types",
    description:
      "Directory layouts cascade typed state and validated inputs down the route tree with zero casts or global Variables generics.",
    iconTone: "violet",
    href: "/docs/guides/pipeline/layouts",
  },
  {
    icon: <Layers />,
    title: "Dual-Layer Context & Services",
    description:
      "Separate boot/request dependencies in createContext() from dynamic middleware-injected services like cookies.",
    iconTone: "sky",
    href: "/docs/guides/data-flow/cascading-types",
  },
  {
    icon: <ShieldCheck />,
    title: "Branch-Scoped Protection",
    description:
      "Bind reusable middleware to a URL branch so tsc rejects mis-mounted guards at build time.",
    iconTone: "orange",
    href: "/docs/guides/pipeline/middlewares",
  },
  {
    icon: <Sparkles />,
    title: "Onion Response Transforms",
    description:
      "Wrap or mutate outgoing responses in middleware, use tree-shakeable reply helpers, or adapt Hono middleware with t.hono().",
    iconTone: "rose",
    href: "/docs/guides/responses/onion-transforms",
  },
  {
    icon: <Waypoints />,
    title: "Zero-Codegen RPC Client",
    description:
      "Autocomplete routes, inputs, and response payloads directly from AppManifest without OpenAPI codegen.",
    iconTone: "emerald",
    href: "/docs/guides/client/typed-client",
  },
  {
    icon: <Plug />,
    title: "Adopt Without Rewriting",
    description:
      "Run standalone via Vite/Nitro, embed in Next.js or TanStack Start, or mount in front of Express and Fastify.",
    iconTone: "indigo",
    href: "/docs/ecosystem/host-passthrough-migration",
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className="relative bg-fd-muted/20 scroll-mt-14">
      <SectionSeparator />
      <div className="mx-auto max-w-(--fd-layout-width) px-6 py-16 md:py-24">
        <SectionHeader
          align="center"
          className="mb-10"
          eyebrow="Core Capabilities"
          title={
            <>
              Everything you need to ship{" "}
              <SectionAccent>type-safe Hono APIs</SectionAccent>
            </>
          }
          description="Standard Schema validation (Zod, Valibot, ArkType), built-in security middlewares, and full-stack inference from routes/ to client."
        />

        <div className="landing-animate-in landing-delay-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <FeatureCard
              key={feature.title}
              icon={feature.icon}
              title={feature.title}
              description={feature.description}
              iconTone={feature.iconTone}
              href={feature.href}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
