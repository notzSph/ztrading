// src/lib/ui/genericLayout/genericLayout.tsx
import React from "react";
import styles from "./genericLayout.module.scss";
import Sidebar from "@/lib/components/sideBar/sideBar";

import { GenericLayoutProps } from "@/lib/utils/types.utils";
import TradingHoursHeader from "@/lib/components/clocks/clocks";
import MobileTopbar from "@/lib/components/mobileTopbar/mobileTopbar";
import MobileNavigation from "./mobileNavigation";

export default function GenericLayout({
  ContentComponent,
}: GenericLayoutProps) {
  return (
    <div className={styles.appShell}>
      <a className={styles.skipLink} href="#workspace-content">
        Skip to content
      </a>
      <div className={styles.sidebar}>
        <Sidebar />
      </div>
      <div className={`${styles.content} f-column`}>
        <MobileTopbar />
        <div className={styles.topbar}>
          <TradingHoursHeader />
        </div>
        <div id="workspace-content" className={styles.contentWrapper} tabIndex={-1}>
          <ContentComponent />
        </div>
      </div>
      <MobileNavigation />
    </div>
  );
}
