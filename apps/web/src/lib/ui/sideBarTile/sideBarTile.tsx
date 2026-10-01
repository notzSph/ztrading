import Link from "next/link";
import { SidebarTileProps } from "@/lib/utils/types.utils";
import styles from "./sideBarTile.module.scss";

export default function SidebarTile({
  label,
  href,
  Icon,
  active = false,
  onClick,
}: SidebarTileProps) {
  return (
    <li className={styles.item}>
      <Link
        href={href}
        className={`${styles.link} a-center w-100 ${active ? styles.active : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={onClick}
      >
        <span className={`${styles.iconWrap} flex-center-all`}>
          <Icon size={16} className={styles.icon} />
        </span>
        <span className={styles.label}>{label}</span>
      </Link>
    </li>
  );
}
