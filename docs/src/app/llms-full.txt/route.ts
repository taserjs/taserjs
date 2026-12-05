import { getLLMText, getOrderedPages } from "@/lib/source";

export const revalidate = false;

export async function GET() {
  const entries = getOrderedPages();

  const toc = entries.map(({ page }) => `- [${page.data.title}](${page.url})`).join("\n");

  // A one-page section repeats its own title as a label directly above the page, so skip
  // the label unless the section actually groups several pages.
  const pagesPerGroup = new Map<string, number>();
  for (const { group } of entries) {
    if (group) pagesPerGroup.set(group, (pagesPerGroup.get(group) ?? 0) + 1);
  }

  const sections: string[] = [];
  let currentGroup: string | undefined;

  for (const { page, group } of entries) {
    const worthLabelling = group !== undefined && (pagesPerGroup.get(group) ?? 0) > 1;

    if (worthLabelling && group !== currentGroup) {
      sections.push(`Part: ${group}\n${"=".repeat(group.length + 6)}\n`);
      currentGroup = group;
    }

    sections.push(await getLLMText(page));
  }

  return new Response(
    `# Taser.js Documentation\n\n${toc}\n\n${sections.join("\n\n")}`,
  );
}
