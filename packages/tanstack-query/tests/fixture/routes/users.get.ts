import type { StandardSchemaV1 } from "@standard-schema/spec";
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

/** Standard-schema stub, matching the convention in @taserjs/client's tests. */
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
  .get("/users")
  .query(schema<{ page?: string }>())
  .handler(async () => json({ users: [{ id: 1, name: "Alice" }] }));
