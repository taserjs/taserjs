import { definePackageBuild } from "../../tsdown.base.ts";

export default definePackageBuild({
  entry: ["src/index.ts", "src/plugin-entry.ts", "src/runtime.ts"],
});
