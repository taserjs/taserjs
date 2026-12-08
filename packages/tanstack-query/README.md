# @taserjs/tanstack-query

TanStack Query adapter for Taser.js: infer query keys, `queryOptions` and `mutationOptions` from your `AppManifest`.

## Installation

```bash
npm install @taserjs/tanstack-query
# or
pnpm add @taserjs/tanstack-query
```

## Usage

```ts
import { createQueryUtils } from "@taserjs/tanstack-query";

import type { AppManifest } from "../.taserjs/routes.gen.js";

export const api = createQueryUtils<AppManifest>({ baseUrl: "/api" });
```

Every `$verb` stays callable and gains helpers inferred from the manifest:

```ts
useQuery(api.users._id.$get.queryOptions({ param: { id } }));
useMutation(api.admin.reports.$post.mutationOptions());
queryClient.invalidateQueries({ queryKey: api.admin.key() });
```

To decorate a client you already created, pass it as `client` instead of the client options.

## Documentation

Guides and API reference: [taserjs.dev](https://taserjs.dev/docs/guides/client/tanstack-query)

## License

[ISC](https://github.com/taserjs/taserjs/blob/main/LICENSE)
