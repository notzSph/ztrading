// src/lib/ui/genericLayout/genericLayout.tsx
import React from "react";
import styles from "./genericLayout.module.scss";
import Sidebar from "@/lib/components/sideBar/sideBar";

import { GenericLayoutProps } from "@/lib/utils/types.utils";
import TradingHoursHeader from "@/lib/components/clocks/clocks";

export default function GenericLayout({
  ContentComponent,
}: GenericLayoutProps) {
  return (
    <main className={styles.appShell}>
      <div className={styles.sidebar}>
        <Sidebar />
      </div>
      <div className={styles.content}>
        <div className={styles.topbar}>
          <TradingHoursHeader />
        </div>
        <div className={styles.contentWrapper}>
          <ContentComponent />
        </div>
      </div>
    </main>
  );
}
