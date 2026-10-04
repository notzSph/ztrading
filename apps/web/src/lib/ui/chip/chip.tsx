import type { ReactNode } from "react";

export type ChipTone = "cyan" | "teal" | "amber" | "violet" | "profit" | "loss";

export function Chip({
  children,
  tone = "cyan",
  className = "",
}: {
  children: ReactNode;
  tone?: ChipTone;
  className?: string;
}) {
  return (
    <span className={`ui-chip ui-chip--${tone} ${className}`.trim()}>
      {children}
    </span>
  );
}
