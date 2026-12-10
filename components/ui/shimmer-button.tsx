import React from "react";
import { cn } from "../../lib/utils";

/**
 * The site's primary call to action with a slow light sweep across it.
 * Keeps the existing teal treatment so the page does not gain a second
 * design language; the sweep is the only addition.
 */
export function ShimmerButton({
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-md px-7 py-3.5",
        "text-base font-semibold text-white bg-[#0e7490] hover:bg-[#0b5f76]",
        "transition-colors duration-200 active:scale-[0.99]",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0e7490]",
        "disabled:pointer-events-none disabled:opacity-60",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,transparent_35%,rgba(255,255,255,0.28)_50%,transparent_65%)] bg-[length:220%_100%] animate-shimmer"
      />
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  );
}
