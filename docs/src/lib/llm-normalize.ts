/**
 * Rewrites presentational MDX components into plain Markdown.
 *
 * `remarkLLMs` stringifies a component it has no Markdown form for as raw JSX, and
 * `getText("processed", { components })` does not reach that step, so `llms.txt` and
 * `llms-full.txt` would otherwise ship `<Callout>`, `<Tabs>` and `<Cards>` tags to models.
 * Normalising the finished string keeps the source of truth in the MDX and needs no
 * component runtime.
 */

const ATTRIBUTE = String.raw`([\w-]+)="([^"]*)"`;

function readAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const match of source.matchAll(new RegExp(ATTRIBUTE, "g"))) {
    attributes[match[1]] = match[2];
  }
  return attributes;
}

const CALLOUT_LABELS: Record<string, string> = {
  info: "Note",
  warn: "Warning",
  warning: "Warning",
  error: "Error",
  success: "Success",
  idea: "Tip",
  tips: "Tip",
};

/** `<Callout type="info" title="X">body</Callout>` -> blockquote */
function convertCallouts(markdown: string): string {
  return markdown.replace(
    /<Callout\b([^>]*)>\n?([\s\S]*?)\n?<\/Callout>/g,
    (_match, rawAttributes: string, body: string) => {
      const { type = "info", title } = readAttributes(rawAttributes);
      const label = title?.trim() || CALLOUT_LABELS[type] || "Note";
      const quoted = body.trim().replace(/\n/g, "\n> ");
      return `> **${label}**\n>\n> ${quoted}`;
    },
  );
}

/** `<Card title=… href=… description=… />` -> list item */
function convertCards(markdown: string): string {
  const card = /^<Card\s+([\s\S]*?)\/>$/gm;

  return markdown
    .replace(card, (_match, rawAttributes: string) => {
      const { title = "Related", href, description } = readAttributes(rawAttributes);
      const link = href ? `[${title}](${href})` : title;
      return `- ${link}${description ? ` — ${description}` : ""}`;
    })
    .replace(/^<Cards>\n?/gm, "")
    .replace(/^<\/Cards>$/gm, "");
}

/** `<Tab value="Zod">body</Tab>` -> sub-heading, so alternatives stay distinguishable. */
function convertTabs(markdown: string): string {
  return markdown
    .replace(/^<Tabs\b[^>]*>\n?/gm, "")
    .replace(/^<\/Tabs>$/gm, "")
    .replace(/^<Tab value="([^"]*)">\n?/gm, (_match, value: string) => `**${value}**\n`)
    .replace(/^<\/Tab>$/gm, "");
}

/** `<Steps>` / `<Step>` carry no information beyond order — drop the tags. */
function convertSteps(markdown: string): string {
  return markdown
    .replace(/^<Steps>\n?/gm, "")
    .replace(/^<\/Steps>$/gm, "")
    .replace(/^<Step>\n?/gm, "")
    .replace(/^<\/Step>$/gm, "");
}

/**
 * `<Files><Folder name="src"><File name="a.ts" /></Folder></Files>` -> an indented tree
 * inside a fenced block, which reads far better than the JSX equivalent.
 */
function convertFileTrees(markdown: string): string {
  return markdown.replace(/<Files>([\s\S]*?)<\/Files>/g, (_match, body: string) => {
    const lines: string[] = [];
    let depth = 0;

    for (const rawLine of body.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;

      const folder = line.match(/^<Folder\s+([\s\S]*?)>$/);
      if (folder) {
        const { name = "" } = readAttributes(folder[1]);
        lines.push(`${"  ".repeat(depth)}${name}/`);
        depth += 1;
        continue;
      }

      if (/^<\/Folder>$/.test(line)) {
        depth = Math.max(0, depth - 1);
        continue;
      }

      const file = line.match(/^<File\s+([\s\S]*?)\/>$/);
      if (file) {
        const { name = "", route } = readAttributes(file[1]);
        lines.push(`${"  ".repeat(depth)}${name}${route ? `  -> ${route}` : ""}`);
      }
    }

    return `\`\`\`text\n${lines.join("\n")}\n\`\`\``;
  });
}

/** `<TypeTable />` lost its props upstream; say so instead of emitting an empty tag. */
function flagEmptyTypeTables(markdown: string): string {
  return markdown.replace(
    /^<TypeTable\s*\/>$/gm,
    "> **Note:** this table is not available in the plain-text export. See the rendered page.",
  );
}

/** The interactive diagram has no Markdown form; point readers at the prose instead. */
function flagDiagrams(markdown: string): string {
  return markdown.replace(
    /^<RequestFlowDiagram\s*\/>$/gm,
    "> **Diagram omitted.** The request pipeline is described in the numbered list below.",
  );
}

/**
 * `renderToMarkdown` drops any serialized prop over 1024 characters, which blanked the
 * largest reference tables. Recover those that survived by rendering their JSON props as
 * a real Markdown table.
 */
function convertTypeTables(markdown: string): string {
  return markdown.replace(
    /^<TypeTable\s+type=\{(\{[\s\S]*?\})\}\s*\/>$/gm,
    (match, json: string) => {
      try {
        const entries = Object.entries(
          JSON.parse(json) as Record<
            string,
            { description?: string; type?: string; default?: string }
          >,
        );

        const rows = entries.map(([name, node]) => {
          const description = (node.description ?? "-").replace(/\|/g, "\\|");
          const type = (node.type ?? "-").replace(/\|/g, "\\|");
          const fallback = node.default ? ` (default: \`${node.default}\`)` : "";
          return `| \`${name}\` | \`${type}\` | ${description}${fallback} |`;
        });

        return ["| Name | Type | Description |", "| :--- | :--- | :--- |", ...rows].join("\n");
      } catch {
        return match;
      }
    },
  );
}

const CONVERTERS = [
  convertCallouts,
  convertCards,
  convertTabs,
  convertSteps,
  convertFileTrees,
  convertTypeTables,
  flagEmptyTypeTables,
  flagDiagrams,
];

export function normalizeMdxForLlms(markdown: string): string {
  return CONVERTERS.reduce((current, convert) => convert(current), markdown);
}
