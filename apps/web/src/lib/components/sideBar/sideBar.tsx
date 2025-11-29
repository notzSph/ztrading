"use client";
import React, { useState } from "react";
import { usePathname } from "next/navigation";
import SidebarTile from "@/lib/ui/sideBarTile/sideBarTile";
import styles from "./sideBar.module.scss";
import Image from "next/image";
import Link from "next/link";
import { FaEllipsisV, FaTimes } from "react-icons/fa";
import { sidebarItems } from "@/lib/utils/const.utils";
import { useLayout } from "@/lib/hooks/useLayout";


export default function Sidebar() {
  const {isMobile} = useLayout()
  const pathname = usePathname();
  const [showPopup, setShowPopup] = useState(false);
  const containerClass = `${styles.sidebar} w-100 f-column j-between px-3 pt-5 pb-3 ${isMobile ? 'd-none' : ''}`;
  const profilePicClass = `${styles.profilePic}`;

  return (
    <aside className={containerClass}>
      <Link href="/">
        <div className={styles.logoContainer}>
          <Image
            src={"/uploads/aiccountabilityWhite.svg"}
            alt="logo"
            width={200}
            height={70}
            style={{ width: "100%", height: "auto" }}
            onClick={() => {}}
          />
        </div>
      </Link>
      <div className="f-column">
        {!showPopup && (
          <nav>
          <ul>
            {sidebarItems.map((item, i) => {
              const isActive =
              pathname === item.href || pathname.startsWith(item.href);
              return (
                <SidebarTile
                key={i}
                label={item.label}
                href={item.href}
                Icon={item.Icon}
                active={isActive}
                onClick={() => {}}
                />
              );
            })}
          </ul>
        </nav>
        )
          }
        <div
          className="w-100 f-row a-center j-between"
          style={{ position: "relative" }}
        >
          <button
            className={styles.popupToggle}
            onClick={() => setShowPopup(true)}
            style={{
              marginLeft: "auto",
              background: "none",
              border: "none",
              cursor: "pointer",
            }}
          >
            <FaEllipsisV size={20} />
          </button>
          {showPopup && (
            <>
              <div
                className="f-column j-between"
                style={{
                  position: "absolute",
                  right: 0,
                  bottom: 0,
                  background: "#08091f",
                  borderRadius: "8px",
                  zIndex: 1000,
                  padding: "1.25rem",
                  minWidth: "100%",
                  minHeight: "300px",
                  justifyItems: "space-between",
                }}
              >
                <div className="w-100 f-row a-center j-between">
                  <button
                    onClick={() => setShowPopup(false)}
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    <FaTimes size={16} />
                  </button>
                </div>
                <Link href="/businesses">Edit Businesses</Link>
                <Link href="/bank-accounts">Edit Bank Accounts</Link>
                <Link href="/transactions">Edit Transactions</Link>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
