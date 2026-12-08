"use client";

import { DynamicCodeBlock } from "fumadocs-ui/components/dynamic-codeblock";
import { CodeXmlIcon, Sparkles } from "lucide-react";
import { useState } from "react";

import { Logo } from "@/components/logo";
import { cn } from "@/lib/cn";

import { heroCodeTabs, heroTabSources } from "./hero-code-sample";
import { WindowFrame } from "./window-frame";

export function HeroCode() {
  const [activeId, setActiveId] = useState("route");
  const activeTab = heroCodeTabs.find((tab) => tab.id === activeId) ?? heroCodeTabs[0];

  return (
    <WindowFrame
      title={<Logo className="h-3.5 shrink-0" />}
      badge={
        <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/25 bg-orange-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-orange-600 dark:text-orange-400">
          <Sparkles className="size-2.5" aria-hidden />
          {activeTab.badge}
        </span>
      }
      subHeader={
        <div className="hero-code-tabs flex gap-1 overflow-x-auto px-2 py-1.5">
          {heroCodeTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveId(tab.id)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer",
                activeId === tab.id
                  ? "bg-landing-accent-22 text-fd-accent-foreground"
                  : "text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground",
              )}
            >
              <CodeXmlIcon className="size-3.5 shrink-0" aria-hidden />
              {tab.filename}
            </button>
          ))}
        </div>
      }
      className="min-w-0 w-full shadow-xl shadow-black/5 dark:shadow-black/40"
    >
      <div className="hero-code-block text-xs">
        <DynamicCodeBlock
          code={heroTabSources[activeId] ?? ""}
          lang="ts"
          codeblock={{
            className: "!my-0 !rounded-none !border-0 !shadow-none !bg-transparent",
            style: { borderRadius: 0, width: "100%", fontSize: "12px" },
          }}
        />
      </div>

      {/* Inferred Type Shape Hint Bar */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-fd-border/60 bg-fd-muted/30 px-3.5 py-2 font-mono text-[11px]">
        <span className="shrink-0 rounded bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-400">
          {activeTab.typeHintLabel}
        </span>
        <code className="min-w-0 break-all text-fd-foreground/85">{activeTab.typeHint}</code>
      </div>
    </WindowFrame>
  );
}
