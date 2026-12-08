export interface TemplateSummary {
  id: string;
  name: string;
  description: string;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  /** VFS path the editor opens after the template loads. */
  active: string;
  /** Full VFS snapshot: absolute path → file contents. */
  files: Record<string, string>;
}

interface RawTemplateSummary {
  id?: unknown;
  name?: unknown;
  description?: unknown;
}

interface RawTemplate extends RawTemplateSummary {
  active?: unknown;
  files?: unknown;
}

function templateResource(resource: string): string {
  // Relative `base: "./"` in vite.config.ts: resolve against the document so
  // this works identically in dev, preview, and the deployed build.
  return new URL(`templates/${resource}`, document.baseURI).href;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseSummaries(data: unknown): TemplateSummary[] {
  const list = (data as { templates?: unknown } | null)?.templates;
  if (!Array.isArray(list)) throw new Error("Template manifest is missing a templates array.");
  return list.map((entry: RawTemplateSummary) => {
    const id = asText(entry.id);
    if (!id) throw new Error("Template manifest entry is missing an id.");
    return { id, name: asText(entry.name) || id, description: asText(entry.description) };
  });
}

function parseTemplate(id: string, data: unknown): Template {
  const raw = (data ?? {}) as RawTemplate;
  const files = raw.files;
  if (typeof files !== "object" || files === null || Array.isArray(files)) {
    throw new Error(`Template "${id}" is missing a files map.`);
  }
  const entries = Object.entries(files as Record<string, unknown>);
  if (entries.length === 0) throw new Error(`Template "${id}" has no files.`);
  for (const [path, content] of entries) {
    if (!path.startsWith("/") || path.startsWith("/.taserjs") || typeof content !== "string") {
      throw new Error(`Template "${id}" has an invalid file entry at "${path}".`);
    }
  }
  const active = asText(raw.active);
  if (!active || !(active in files)) {
    throw new Error(`Template "${id}" does not open a file it ships.`);
  }
  return {
    id,
    name: asText(raw.name) || id,
    description: asText(raw.description),
    active,
    files: Object.fromEntries(entries) as Record<string, string>,
  };
}

/** Loads the dropdown manifest; an empty result simply hides the picker. */
export async function fetchTemplateList(): Promise<TemplateSummary[]> {
  const response = await fetch(templateResource("index.json"));
  if (!response.ok) throw new Error(`Template manifest request failed (${response.status}).`);
  return parseSummaries(await response.json());
}

/** Loads and validates one template snapshot by id (`<id>.json` in public/templates). */
export async function loadTemplate(id: string): Promise<Template> {
  const response = await fetch(templateResource(`${id}.json`));
  if (!response.ok) throw new Error(`Template "${id}" request failed (${response.status}).`);
  return parseTemplate(id, await response.json());
}

const ACTIVE_TEMPLATE_KEY = "taser-playground-template";

/** Id of the template the current project came from (`"basic"` until one is applied). */
export function getActiveTemplateId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_TEMPLATE_KEY);
  } catch {
    return null;
  }
}

export function setActiveTemplateId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_TEMPLATE_KEY, id);
  } catch {
    // storage blocked: the label simply resets on the next session
  }
}
