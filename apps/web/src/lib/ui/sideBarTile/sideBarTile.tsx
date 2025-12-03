import React from "react";
import Link from "next/link";
import styles from "./sideBarTile.module.scss";
import { SidebarTileProps } from "@/lib/utils/types.utils";

/**
 * A single sidebar navigation tile.
 * Memoized to avoid unnecessary rerenders if props do not change.
 */


export default function SidebarTile({
  label,
  href,
  Icon,
  active = false,
  onClick,
}: SidebarTileProps) {
  const containerClass = `w-100 a-center j-start p-3 c-pointer`;
  const activeClass = `${active ? "cc-accent" : ""}`;
  const linkClass = `${activeClass} a-center`;
  const iconClass = `${activeClass}`;
  const labelClass = `${activeClass} ml-3`;
  return (
    <li className={containerClass}>
      <Link href={href} className={linkClass} onClick={onClick}>
        <Icon size={16} className={iconClass} />
        <span className={labelClass}>{label}</span>
      </Link>
    </li>
  );
}

// TODO Memo for performance optimization
// React.memo(SidebarTile);
