import type { OpenAPIV3_1 } from "openapi-types";

export const OPENAPI_META_KEY = "@taserjs/openapi" as const;

export const DEFAULT_SPEC_PATH = "/.openapi.json" as const;
export const DEFAULT_DOCS_PATH = "/.openapi" as const;
export const DEFAULT_DOCS_TITLE = "API Reference" as const;
export const DEFAULT_API_TITLE = "Taser.js API" as const;
export const DEFAULT_API_VERSION = "1.0.0" as const;

export const NO_CONTENT_STATUSES = new Set(["204", "304"]);

export const VALIDATION_ERROR_SCHEMA_NAME = "ValidationError" as const;

/** Schema matching `@taserjs/runtime`'s 422 envelope: `{ errors: StandardSchemaV1.Issue[] }`. */
export const VALIDATION_ERROR_SCHEMA: OpenAPIV3_1.SchemaObject = {
  type: "object",
  properties: {
    errors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          message: { type: "string" },
          path: {
            type: "array",
            items: {
              oneOf: [
                { type: "string" },
                { type: "number" },
                {
                  type: "object",
                  properties: {
                    key: { oneOf: [{ type: "string" }, { type: "number" }] },
                  },
                  required: ["key"],
                },
              ],
            },
          },
        },
        required: ["message"],
      },
    },
  },
  required: ["errors"],
};
