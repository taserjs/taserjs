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
  .get("/users/:id")
  .params(schema<{ id: string }>())
  .handler(async () => json({ id: "u1", email: "a@b.c" }));
