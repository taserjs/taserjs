import { ArrowRight, Play, Sparkles } from "lucide-react";
import Link from "next/link";

import { GithubIcon } from "@/components/icons/github-icon";
import { Logo } from "@/components/logo";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { gitConfig, playgroundUrl } from "@/lib/shared";

import { HeroCliPill } from "./hero-cli-pill";
import { HeroVisual } from "./hero-visual";
import { SectionSeparator } from "./section-separator";

export function HeroSection() {
  const githubUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}`;

  return (
    <section className="relative overflow-hidden">
      <div className="landing-hero-glow-warm pointer-events-none absolute inset-0" aria-hidden />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_80%_10%,var(--color-fd-primary),transparent)] opacity-[0.08]"
        aria-hidden
      />

      <div className="relative mx-auto grid min-w-0 max-w-(--fd-layout-width) gap-12 px-6 py-16 md:py-24 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center lg:gap-12 lg:py-28">
        <div className="min-w-0">
          <p className="landing-animate-in mb-4 flex w-fit items-center gap-1.5 rounded-full border border-fd-border bg-fd-background/70 px-3 py-1.5 text-xs font-medium tracking-wide text-fd-muted-foreground uppercase backdrop-blur-sm">
            <Sparkles className="size-3.5 text-violet-500 dark:text-violet-400" aria-hidden />
            Compiled to Standard Hono &amp; Web Fetch
          </p>
          <Logo className="mb-4 w-56 shrink-0" />
          <h1 className="landing-animate-in landing-delay-1 max-w-xl text-4xl font-semibold tracking-tight text-balance md:text-5xl lg:leading-[1.1]">
            File-based TypeScript APIs.
            <br />
            <span className="landing-text-gradient-cool">Zero casts. Zero drift.</span>
          </h1>
          <p className="landing-animate-in landing-delay-2 mt-5 max-w-lg text-lg text-fd-muted-foreground text-pretty">
            The TanStack Router for REST APIs. Context, state, and services flow from layer to layer
            — fully typed at every hop.
          </p>
          <div className="landing-animate-in landing-delay-3 mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/docs"
              className="inline-flex items-center gap-2 rounded-xl bg-fd-primary px-5 py-3 text-sm font-medium text-fd-primary-foreground shadow-sm transition-all duration-300 hover:opacity-90 hover:shadow-md hover:-translate-y-0.5"
            >
              Get Started
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <ShimmerButton href={playgroundUrl} target="_blank" rel="noopener noreferrer">
              <Play
                className="size-3.5 fill-current text-orange-500 dark:text-orange-400"
                aria-hidden
              />
              Playground
            </ShimmerButton>
            <a
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-fd-border bg-fd-background/80 px-5 py-3 text-sm font-medium backdrop-blur-sm transition-all duration-300 hover:bg-fd-accent hover:-translate-y-0.5"
            >
              <GithubIcon className="size-4 text-fd-muted-foreground" />
              Star on GitHub
            </a>
          </div>
          <div className="landing-animate-in landing-delay-3">
            <HeroCliPill />
          </div>
        </div>

        <HeroVisual />
      </div>
      <SectionSeparator position="bottom" />
    </section>
  );
}
