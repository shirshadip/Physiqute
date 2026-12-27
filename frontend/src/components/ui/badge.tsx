import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold font-mono transition-colors",
  {
    variants: {
      variant: {
        default: "border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)]",
        secondary: "border-[var(--border)] bg-[var(--panel-alt)] text-[var(--fg-muted)]",
        success: "border-emerald-500/35 bg-emerald-500/15 text-emerald-400",
        warning: "border-amber-500/35 bg-amber-500/15 text-amber-400",
      },
    },
    defaultVariants: { variant: "secondary" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
