import type { StandardSchemaV1 } from "@standard-schema/spec";
import { t } from "@taserjs/router";
import { text } from "@taserjs/router/reply";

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

/** A non-JSON route: its client method carries `TFormat = "text"`. */
export default t
  .get("/text")
  .query(schema<{ page?: string }>())
  .handler(async () => text("hello"));
