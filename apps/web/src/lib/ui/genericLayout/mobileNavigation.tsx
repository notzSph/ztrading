"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { SIDEBAR_ITEMS } from "@/lib/utils/const.utils";
import styles from "./genericLayout.module.scss";

const MOBILE_ROUTES = ["/dashboard", "/tradelog", "/performance", "/datafeed", "/models"];

export default function MobileNavigation() {
  const pathname = usePathname();

  return (
    <nav className={styles.mobileNav} aria-label="Primary mobile navigation">
      {SIDEBAR_ITEMS.filter((item) => MOBILE_ROUTES.includes(item.href)).map(
        ({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);

          return (
            <Link
              key={href}
              href={href}
              className={`${styles.mobileNavLink} ${active ? styles.mobileNavLinkActive : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon className={styles.mobileNavIcon} aria-hidden="true" />
              <span className={styles.mobileNavLabel}>{label}</span>
            </Link>
          );
        },
      )}
    </nav>
  );
}
