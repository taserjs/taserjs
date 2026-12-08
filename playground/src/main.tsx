import { createRoot } from "react-dom/client";

// Self-hosted JetBrains Mono. The editor font stack declares it first, but
// without @font-face it only resolves when locally installed (rarely true on
// Windows), so Monaco measures a different font than the one users see.
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/400-italic.css";
import "@fontsource/jetbrains-mono/700.css";

import { App } from "./App";

// This app mixes stateful singletons (Monaco models, the esbuild worker, the
// VFS) with cross-module caches. Vite's hot-swapping can leave a *hybrid*
// runtime behind (new components + old App markup / old CSS), which produces
// nonsense layouts that no reload-free fix can repair. Declining HMR forces a
// full page reload on every edit instead, so a tab can never drift again.
if (import.meta.hot) import.meta.hot.decline();

createRoot(document.getElementById("root")!).render(<App />);
