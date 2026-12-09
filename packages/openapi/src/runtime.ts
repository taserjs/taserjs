import { Scalar, type ApiReferenceConfiguration } from "@scalar/hono-api-reference";
import type { TaserRuntimePlugin } from "@taserjs/runtime";
import { joinRoutePath } from "@taserjs/utils";

import { DEFAULT_DOCS_PATH, DEFAULT_DOCS_TITLE, DEFAULT_SPEC_PATH } from "./constants.js";

export type ScalarOptions = Omit<ApiReferenceConfiguration, "url">;

export interface ServeOpenApiOptions {
  readonly specPath?: string | undefined;
  readonly docsPath?: string | undefined;
  readonly scalar?: ScalarOptions | undefined;
}

/**
 * Creates a `TaserRuntimePlugin` that serves the OpenAPI JSON spec and Scalar API docs
 * under the application's configured `basePath`.
 */
export function serveOpenApi(
  document: unknown,
  options: ServeOpenApiOptions = {},
): TaserRuntimePlugin {
  const specPath = options.specPath ?? DEFAULT_SPEC_PATH;
  const docsPath = options.docsPath ?? DEFAULT_DOCS_PATH;

  return {
    name: "@taserjs/openapi",
    mount(app, ctx) {
      const fullSpecPath = joinRoutePath(ctx.basePath, specPath);
      const fullDocsPath = joinRoutePath(ctx.basePath, docsPath);

      app.get(fullSpecPath, (c) => c.json(document));
      app.get(
        fullDocsPath,
        Scalar({
          pageTitle: DEFAULT_DOCS_TITLE,
          ...options.scalar,
          url: fullSpecPath,
        }),
      );
    },
  };
}
