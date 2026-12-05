import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

/**
 * File upload with `"form"`, the BodyMode that accepts multipart/form-data.
 *
 * There is no `"multipart"` mode in the BodyMode union, so this file fails to compile if that
 * documentation error ever returns. Pair with `formBody()` from @taserjs/client on the client.
 */
export default t
  .post("/avatars")
  .body(
    z.object({
      label: z.string().min(1),
      file: z.instanceof(File),
    }),
    "form",
  )
  .handler(({ req }) => {
    return created({
      label: req.body.label,
      filename: req.body.file.name,
      bytes: req.body.file.size,
    });
  });
