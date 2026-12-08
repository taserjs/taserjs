import type { StandardSchemaV1 } from "@standard-schema/spec";
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

function schema<TInput, TOutput = TInput>(): StandardSchemaV1<TInput, TOutput> {
  return {
    "~standard": {
      version: 1,
      vendor: "fixture",
      validate: () => ({ value: undefined as unknown as TOutput }),
      types: {
        input: undefined as unknown as TInput,
        output: undefined as unknown as TOutput,
      },
    },
  };
}

export default t
  .post("/users")
  .body(schema<{ name: string }>())
  .handler(async ({ req }) => json({ created: true, name: req.body.name }));
