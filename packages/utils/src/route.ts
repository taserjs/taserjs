export const DEFAULT_HTTP_METHODS = ["GET", "POST", "PUT", "DELETE", "PATCH"] as const;

export function normalizeBasePath(basePath?: string): string {
  if (!basePath || basePath === "/") return "";
  let base = basePath.trim();
  if (!base.startsWith("/")) base = `/${base}`;
  if (base.endsWith("/")) base = base.slice(0, -1);
  return base;
}

export function joinRoutePath(basePath: string, routePath: string): string {
  const normalizedBase = normalizeBasePath(basePath);
  const normalizedRoute = routePath.startsWith("/") ? routePath : `/${routePath}`;
  if (!normalizedBase) return normalizedRoute;
  if (normalizedRoute === "/") return normalizedBase;
  return `${normalizedBase}${normalizedRoute}`;
}
