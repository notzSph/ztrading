"use client";
import Image from "next/image";
import Link from "next/link";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { FaEllipsisV, FaTimes } from "react-icons/fa";
import { SIDEBAR_ITEMS } from "@/lib/utils/const.utils";
import { useLayout } from "@/lib/hooks/useLayout";

import SidebarTile from "@/lib/ui/sideBarTile/sideBarTile";
import styles from "./sideBar.module.scss";

export default function Sidebar() {
  const { isMobile } = useLayout();
  const pathname = usePathname();
  const [showPopup, setShowPopup] = useState(false);
  const containerClass = `${styles.sidebar} w-100 f-column j-between px-3 pt-5 pb-3 ${isMobile ? "d-none" : ""}`;
  const popupWrapperClass = `${styles.popupWrapper} mnw-100 f-column j-between absolute p-3`;
  const profilePicClass = `${styles.profilePic}`;

  return (
    <aside className={containerClass}>
      <Link href="/">
        <div className={styles.logoContainer}>
          <Image
            src={"/next.svg"}
            alt="logo"
            width={200}
            height={70}
            className="w-100 h-100"
            onClick={() => {}}
          />
        </div>
      </Link>
      <div className="f-column">
        {!showPopup && (
          <nav>
            <ul>
              {SIDEBAR_ITEMS.map((item, i) => {
                const isActive =
                  pathname === item.href || pathname.startsWith(item.href);
                return (
                  <SidebarTile
                    key={i}
                    {...item}
                    active={isActive}
                    onClick={() => {}}
                  />
                );
              })}
            </ul>
          </nav>
        )}
        <div className="w-100 f-row a-center j-between relative">
          <button
            className="c-pointer bg-none"
            style={{ marginLeft: 'auto' }}
            onClick={() => setShowPopup(true)}
          >
            <FaEllipsisV size={20} />
          </button>
          {showPopup && (
            <>
              <div
                className={popupWrapperClass}
              >
                <div className="w-100 f-row a-center j-between">
                  <button
                    onClick={() => setShowPopup(false)}
                    className="bg-none br-none c-pointer"
                  >
                    <FaTimes size={16} />
                  </button>
                </div>
                <Link href="/businesses">Profile</Link>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
