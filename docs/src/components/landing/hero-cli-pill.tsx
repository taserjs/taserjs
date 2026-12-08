"use client";

import { Check, Copy, Terminal } from "lucide-react";
import { useState } from "react";

const SCAFFOLD_CMD = "npx create-taserjs@latest";

export function HeroCliPill() {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(SCAFFOLD_CMD);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label="Copy scaffold command"
      className="group mt-5 inline-flex max-w-full min-w-0 items-center gap-2.5 rounded-xl border border-fd-border bg-fd-muted/40 px-3.5 py-2 font-mono text-xs text-fd-muted-foreground transition-all hover:border-fd-primary/40 hover:bg-fd-muted/70 hover:text-fd-foreground cursor-pointer"
    >
      <Terminal className="size-3.5 shrink-0 text-orange-500 dark:text-orange-400" aria-hidden />
      <span className="min-w-0 truncate">
        <span className="text-fd-muted-foreground/70 select-none">$ </span>
        <span className="font-medium text-fd-foreground">{SCAFFOLD_CMD}</span>
      </span>
      <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-md border border-fd-border/70 bg-fd-background px-1.5 py-0.5 text-[10px] font-sans font-medium text-fd-muted-foreground group-hover:text-fd-foreground">
        {copied ? (
          <>
            <Check className="size-3 text-emerald-500" aria-hidden />
            Copied
          </>
        ) : (
          <>
            <Copy className="size-3" aria-hidden />
            Copy
          </>
        )}
      </span>
    </button>
  );
}
