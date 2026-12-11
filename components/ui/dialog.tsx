import React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "../Icons";
import { cn } from "../../lib/utils";

/**
 * Accessible modal: focus trap, Esc to close, aria-modal, and a labelled title
 * are handled by Radix instead of a hand-rolled overlay div.
 */
export function Dialog({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {children}
    </DialogPrimitive.Root>
  );
}

export const DialogTrigger = DialogPrimitive.Trigger;

export function DialogContent({
  className,
  overlayClassName,
  children,
  hideClose = false,
  label,
}: {
  className?: string;
  overlayClassName?: string;
  children: React.ReactNode;
  hideClose?: boolean;
  label: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        className={cn(
          "fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm data-[state=open]:animate-overlay-in",
          overlayClassName,
        )}
      />
      <DialogPrimitive.Content
        aria-label={label}
        className={cn(
          "fixed left-1/2 top-1/2 z-[61] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2",
          "max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900",
          "focus:outline-none data-[state=open]:animate-dialog-in",
          className,
        )}
      >
        {children}
        {!hideClose && (
          <DialogPrimitive.Close
            aria-label="Close dialog"
            className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <DialogPrimitive.Title className={cn("text-xl font-bold text-slate-900 dark:text-white", className)}>
      {children}
    </DialogPrimitive.Title>
  );
}

export function DialogDescription({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <DialogPrimitive.Description className={cn("text-sm text-slate-600 dark:text-slate-300", className)}>
      {children}
    </DialogPrimitive.Description>
  );
}
