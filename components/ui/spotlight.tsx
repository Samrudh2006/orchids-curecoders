import React from "react";
import { cn } from "../../lib/utils";

/**
 * Soft moving light behind a hero section. Pure CSS/SVG, no runtime dependency.
 */
export function Spotlight({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      <svg
        className="absolute -top-40 left-1/2 h-[36rem] w-[64rem] -translate-x-1/2 animate-spotlight"
        viewBox="0 0 1024 576"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <radialGradient id="cc-spotlight" cx="50%" cy="0%" r="70%">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.35" />
            <stop offset="55%" stopColor="#8b5cf6" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1024" height="576" fill="url(#cc-spotlight)" />
      </svg>
    </div>
  );
}
