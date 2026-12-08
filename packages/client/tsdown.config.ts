import { definePackageBuild } from "../../tsdown.base.ts";

export default definePackageBuild({
  entry: ["src/index.ts", "src/url.ts"],
  cjs: true,
});
