import { openapi } from "@taserjs/openapi";
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t
  .get("/admin/settings")
  .meta(
    openapi({
      summary: "Get admin settings",
      description: "Get admin settings",
      tags: ["admin"],
    }),
  )
  .handler(async () => {
    return json({ message: "Hello from /admin/settings" });
  });
