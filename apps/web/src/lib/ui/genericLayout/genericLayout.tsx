// src/lib/ui/genericLayout/genericLayout.tsx
import React from "react";
import styles from "./genericLayout.module.scss";
import Sidebar from "@/lib/components/sideBar/sideBar";

import { GenericLayoutProps } from "@/lib/utils/types.utils";
import TradingHoursHeader from "@/lib/components/clocks/clocks";

export default function GenericLayout({
  ContentComponent,
}: GenericLayoutProps) {
  const mainClass = `w-100 h-100 f-row o-hidden`;
  const topbarClass = `${styles.topbar} w-100 h-10 f-row j-start  a-center`;
  const wrapperClass = `${styles.content} h-100 f-column j-start  o-scroll pl-4`;
  const sidebarWrapperClass = `${styles.sidebar} w-15 h-100 p-3`;
  const contentWrapperClass = `${styles.contentWrapper} h-90  o-scroll p-4`;

  return (
    <main className={mainClass}>
      <div className={sidebarWrapperClass}>
        <Sidebar />
      </div>
      <div className={wrapperClass}>
        <div className={topbarClass}>
          <TradingHoursHeader />
        </div>
        <div className={contentWrapperClass}>
          <ContentComponent />
        </div>
      </div>
    </main>
  );
}
