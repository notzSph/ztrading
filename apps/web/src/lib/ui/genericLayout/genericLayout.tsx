// src/lib/ui/genericLayout/genericLayout.tsx
import React from "react";
import Link from "next/link";
import styles from "./genericLayout.module.scss";
import Sidebar from "@/lib/components/sideBar/sideBar";

import { GenericLayoutProps } from "@/lib/utils/types.utils";
import TradingHoursHeader from "@/lib/components/clocks/clocks";
import MobileTopbar from "@/lib/components/mobileTopbar/mobileTopbar";
import { SIDEBAR_ITEMS } from "@/lib/utils/const.utils";

export default function GenericLayout({
  ContentComponent,
}: GenericLayoutProps) {
  return (
    <main className={styles.appShell}>
      <div className={styles.sidebar}>
        <Sidebar />
      </div>
      <div className={`${styles.content} f-column`}>
        <MobileTopbar />
        <div className={styles.topbar}>
          <TradingHoursHeader />
        </div>
        <div className={styles.contentWrapper}>
          <ContentComponent />
        </div>
      </div>
      <nav className={styles.mobileNav} aria-label="Mobile navigation">
        {SIDEBAR_ITEMS.filter((item) => ["/dashboard", "/tradelog", "/daily", "/datafeed", "/models"].includes(item.href)).map(({ href, label, Icon }) => (
          <Link key={href} href={href} className={`${styles.mobileNavLink} f-column a-center`}>
            <Icon size={17} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
