import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export type ChipTone = "cyan" | "teal" | "amber" | "violet" | "profit" | "loss";

type ChipBaseProps = {
  children: ReactNode;
  tone?: ChipTone;
  className?: string;
};

type ChipProps =
  | (ChipBaseProps & HTMLAttributes<HTMLSpanElement> & { as?: "span" })
  | (ChipBaseProps & ButtonHTMLAttributes<HTMLButtonElement> & { as: "button" });

export function Chip(props: ChipProps) {
  const { children, tone = "cyan", className = "", as = "span", ...rest } = props;
  const classes = `ui-chip ui-chip--${tone} ${className}`.trim();

  if (as === "button") {
    return (
      <button className={classes} {...rest as ButtonHTMLAttributes<HTMLButtonElement>}>
        {children}
      </button>
    );
  }

  return (
    <span className={classes} {...rest as HTMLAttributes<HTMLSpanElement>}>
      {children}
    </span>
  );
}
