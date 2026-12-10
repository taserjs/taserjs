import { BookOpen, FileCode, FileText, Globe, Package } from "lucide-react";
import Link from "next/link";

import { DiscordIcon } from "@/components/icons/discord-icon";
import { GithubIcon } from "@/components/icons/github-icon";
import { XIcon } from "@/components/icons/x-icon";
import { Logo } from "@/components/logo";
import { gitConfig, playgroundUrl } from "@/lib/shared";

import { SectionSeparator } from "./section-separator";

const repoUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}`;

const COLUMNS = [
  {
    title: "Docs",
    links: [
      { label: "Introduction", href: "/docs" },
      { label: "Quickstart", href: "/docs/tutorials/quickstart" },
      { label: "Build a Protected API", href: "/docs/tutorials/build-a-protected-api" },
      { label: "Routing", href: "/docs/guides/getting-started/routing" },
      { label: "Layouts", href: "/docs/guides/pipeline/layouts" },
      { label: "Middleware", href: "/docs/guides/pipeline/middlewares" },
    ],
  },
  {
    title: "Reference",
    links: [
      { label: "File Conventions", href: "/docs/reference/file-conventions" },
      { label: "@taserjs/router", href: "/docs/reference/router-api" },
      { label: "@taserjs/client", href: "/docs/reference/client-api" },
      { label: "@taserjs/plugin", href: "/docs/reference/plugin" },
      { label: "Config", href: "/docs/reference/config" },
      { label: "Troubleshooting", href: "/docs/reference/troubleshooting" },
    ],
  },
  {
    title: "Ecosystem",
    links: [
      { label: "Typed Client", href: "/docs/guides/client/typed-client" },
      { label: "Host Pass-Through", href: "/docs/ecosystem/host-passthrough-migration" },
      { label: "Next.js", href: "/docs/ecosystem/frameworks/nextjs" },
      { label: "TanStack Start", href: "/docs/ecosystem/frameworks/tanstack-start" },
      { label: "Deployment", href: "/docs/guides/deployment-and-testing/deployment" },
      { label: "Testing", href: "/docs/guides/deployment-and-testing/testing" },
    ],
  },
];

/** Machine-readable endpoints and outbound links. Icons here carry real meaning; elsewhere they do not. */
const RESOURCES = [
  { label: "Playground", href: playgroundUrl, icon: BookOpen, external: true },
  {
    label: "Agent skill",
    href: "https://github.com/taserjs/taserjs/tree/main/skills",
    icon: Package,
    external: true,
  },
  { label: "llms.txt", href: "/llms.txt", icon: FileText, external: true },
  { label: "llms-full.txt", href: "/llms-full.txt", icon: FileCode, external: true },
  { label: "Sitemap", href: "/sitemap.xml", icon: Globe, external: true },
  { label: "Source", href: repoUrl, icon: GithubIcon, external: true },
];

const SOCIALS = [
  { label: "GitHub", href: repoUrl, Icon: GithubIcon },
  { label: "Discord", href: "https://discord.gg/Q3AQUBKqt", Icon: DiscordIcon },
  { label: "X (Twitter)", href: "https://x.com/taserjs", Icon: XIcon },
];

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="relative border-t border-fd-border bg-fd-card/30 backdrop-blur-sm">
      <SectionSeparator />
      <div className="mx-auto max-w-(--fd-layout-width) px-6 py-12 md:py-16">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 lg:grid-cols-12 lg:gap-10">
          {/* Brand */}
          <div className="col-span-2 space-y-4 sm:col-span-3 lg:col-span-4 lg:pr-8">
            <Link href="/" className="inline-flex items-center gap-2">
              <Logo className="h-6" />
            </Link>
            <p className="max-w-xs text-xs leading-relaxed text-fd-muted-foreground">
              File-based, type-safe REST APIs for TypeScript. Compiles to standard Hono with no
              runtime to adopt, no OpenAPI step to maintain.
            </p>
            <div className="flex items-center gap-3 pt-1">
              {SOCIALS.map(({ label, href, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  className="text-fd-muted-foreground transition-colors hover:text-fd-foreground"
                >
                  <Icon className="size-4" />
                </a>
              ))}
            </div>
          </div>

          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className="space-y-3 lg:col-span-2">
              <h4 className="text-[11px] font-semibold tracking-wider text-fd-foreground uppercase">
                {column.title}
              </h4>
              <ul className="space-y-2 text-xs text-fd-muted-foreground">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="transition-colors hover:text-fd-foreground">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          {/* Resources */}
          <nav aria-label="Resources" className="col-span-2 space-y-3 sm:col-span-3 lg:col-span-2">
            <h4 className="text-[11px] font-semibold tracking-wider text-fd-foreground uppercase">
              Resources
            </h4>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs text-fd-muted-foreground sm:grid-cols-3 lg:grid-cols-1">
              {RESOURCES.map(({ label, href, icon: Icon, external }) => (
                <li key={label}>
                  <a
                    href={href}
                    {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-fd-foreground"
                  >
                    <Icon className="size-3 shrink-0 opacity-60" aria-hidden />
                    <span>{label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Bottom bar */}
        <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-fd-border/60 pt-6 sm:flex-row">
          <p className="text-[11px] text-fd-muted-foreground">
            © {currentYear} Taser.js · ISC License
          </p>
          <div className="flex items-center gap-3 text-[11px] text-fd-muted-foreground">
            <a
              href={`${repoUrl}/issues`}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-fd-foreground"
            >
              Issues
            </a>
            <span className="text-fd-border" aria-hidden>
              ·
            </span>
            <a
              href={`${repoUrl}/blob/main/LICENSE`}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-fd-foreground"
            >
              License
            </a>
            <span className="text-fd-border" aria-hidden>
              ·
            </span>
            <a
              href="https://github.com/sponsors/tzsk"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-fd-foreground"
            >
              Sponsor
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
