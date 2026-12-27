import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-xs font-semibold tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none",
  {
    variants: {
      variant: {
        default: "bg-[var(--accent)] text-neutral-950 font-bold hover:opacity-90",
        secondary: "bg-[var(--panel-alt)] text-[var(--fg)] border border-[var(--border)] hover:border-[var(--accent)]/60",
        outline: "border border-[var(--border)] bg-transparent text-[var(--fg)] hover:bg-[var(--panel-alt)]",
        ghost: "bg-transparent text-[var(--fg-muted)] hover:bg-[var(--panel-alt)] hover:text-[var(--fg)]",
        destructive: "bg-red-500/15 text-red-400 border border-red-500/35 hover:bg-red-500/25",
      },
      size: {
        default: "h-8 px-3",
        sm: "h-7 px-2 text-[11px]",
        lg: "h-9 px-4 text-sm",
        icon: "h-8 w-8 p-0",
        "icon-sm": "h-7 w-7 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";
