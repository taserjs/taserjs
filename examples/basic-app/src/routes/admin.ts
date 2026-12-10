import { openapi } from "@taserjs/openapi";
import { t } from "@taserjs/router";

import { requireAuth } from "../middleware/auth.js";
import { withStorage } from "../middleware/storage.js";

/**
 * Layout for /admin/*.
 *
 * A layout is a file with no verb suffix. It wraps every route beneath it and is the only place
 * middleware mounts once for a whole subtree. Here it mounts the two shared concerns:
 *
 *   1. requireAuth  -> cascades state.user and state.userTier
 *   2. withStorage  -> provides a `storage` service
 *
 * The route below imports neither for its type. Both facets are inferred through the generated
 * manifest, which is the point the hero diagram makes.
 */
export default t
  .layout("/admin/*")
  .meta(openapi({ tags: ["Admin"] }))
  .use(requireAuth)
  .use(withStorage);
