import { loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import type { Root } from "fumadocs-core/page-tree";

import { normalizeMdxForLlms } from "./llm-normalize";
import { siteConfig } from "./metadata";
import { docsContentRoute, docsImageRoute, docsRoute } from "./shared";

const docs = defineDocs({
  dir: "content/docs",
  docs: {
    schema: pageSchema,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin()],
});

export function getPageImageUrl(page: (typeof source)["$inferPage"]) {
  const segments = [...page.slugs, "image.webp"];

  return {
    segments,
    url: "/" + [page.locale, ...docsImageRoute.split("/"), ...segments].filter(Boolean).join("/"),
  };
}

export function getPageMarkdownUrl(page: (typeof source)["$inferPage"]) {
  const segments = [...page.slugs, "content.md"];

  return {
    segments,
    url: "/" + [page.locale, ...docsContentRoute.split("/"), ...segments].filter(Boolean).join("/"),
  };
}

function collectPageUrls(nodes: Root["children"], urls: string[] = []): string[] {
  for (const node of nodes) {
    if (node.type === "page") urls.push(node.url);
    else if (node.type === "folder") {
      if (node.index) collectPageUrls([node.index], urls);
      collectPageUrls(node.children, urls);
    }
  }

  return urls;
}

/**
 * Ordered pages, tagged with the section label to print above them.
 *
 * `source.getPages()` is alphabetical, which drops the bundle's own introduction in the
 * middle of the file. Resolve the order from the page tree instead — every `meta.json`
 * already encodes the intended reading sequence.
 *
 * Section labels come from the separators and folder titles declared in the root
 * `meta.json`, not from tree depth: Reference and How It Works are declared as flat
 * entries under a separator, so depth alone would leave them unlabelled.
 */
export interface OrderedPage {
  page: (typeof source)["$inferPage"];
  /** Section label for `llms-full.txt`, e.g. "Request Pipeline". */
  group?: string;
}

/**
 * Root sections in declaration order, each with the URL prefix its pages live under.
 * Keeping this explicit means a new top-level folder in `meta.json` is one line here.
 */
const ROOT_SECTIONS: { prefix: string; label: string }[] = [
  { prefix: "/docs/tutorials", label: "Tutorials" },
  { prefix: "/docs/guides/getting-started", label: "Building Blocks" },
  { prefix: "/docs/guides/pipeline", label: "Request Pipeline" },
  { prefix: "/docs/guides/data-flow", label: "Data Flow & Types" },
  { prefix: "/docs/guides/responses", label: "Responses & Errors" },
  { prefix: "/docs/guides/client", label: "Typed Client" },
  { prefix: "/docs/guides/deployment-and-testing", label: "Deployment & Testing" },
  { prefix: "/docs/ecosystem", label: "Ecosystem" },
  { prefix: "/docs/how-it-works", label: "How It Works" },
  { prefix: "/docs/reference", label: "Reference" },
];

function sectionFor(url: string): string | undefined {
  // Longest prefix wins, so `/docs/ecosystem/frameworks/x` still reports "Ecosystem".
  return ROOT_SECTIONS.filter(({ prefix }) => url.startsWith(prefix)).sort(
    (a, b) => b.prefix.length - a.prefix.length,
  )[0]?.label;
}

export function getOrderedPages(): OrderedPage[] {
  const byUrl = new Map(source.getPages().map((page) => [page.url, page]));

  const ordered: OrderedPage[] = collectPageUrls(source.pageTree.children)
    .map((url) => byUrl.get(url))
    .filter((page): page is (typeof source)["$inferPage"] => page !== undefined)
    .map((page) => ({ page, group: sectionFor(page.url) }));

  // Folders hidden from the tree (or a page tree that failed to build) still deserve to
  // be published, so append anything the walk missed.
  const seen = new Set(ordered.map(({ page }) => page.url));
  for (const page of source.getPages()) {
    if (!seen.has(page.url)) ordered.push({ page, group: sectionFor(page.url) });
  }

  return ordered;
}

/** `## 1. Scaffold [#1-scaffold]` -> `## 1. Scaffold` */
function stripHeadingAnchors(markdown: string): string {
  let inFence = false;

  return markdown
    .split("\n")
    .map((line) => {
      if (line.startsWith("```")) {
        inFence = !inFence;
        return line;
      }
      if (inFence || !line.startsWith("#")) return line;

      return line.replace(/\s*\[#[^\]]*\]$/, "");
    })
    .join("\n");
}

/**
 * Shell comments inside fenced blocks (`# Supported: express | fastify`) sit in column 0 and
 * read as Markdown headings to anything scanning the file. Indent them so the only real
 * headings in the export are the document's own.
 */
function indentFencedComments(markdown: string): string {
  let inFence = false;

  return markdown
    .split("\n")
    .map((line) => {
      if (line.startsWith("```")) {
        inFence = !inFence;
        return line;
      }
      // `#!` is a shebang, not a comment we should move.
      if (inFence && line.startsWith("#") && !line.startsWith("#!")) return ` ${line}`;

      return line;
    })
    .join("\n");
}

export async function getLLMText(page: (typeof source)["$inferPage"]) {
  const processed = await page.data.getText("processed");
  const canonicalUrl = `${siteConfig.url}${page.url}`;
  const body = indentFencedComments(
    stripHeadingAnchors(normalizeMdxForLlms(processed)),
  ).trim();

  return `# ${page.data.title}
Canonical URL: ${canonicalUrl}
Description: ${page.data.description ?? ""}

${body}`;
}
