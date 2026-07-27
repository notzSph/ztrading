"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FaMoon, FaSignOutAlt, FaSun, FaUser } from "react-icons/fa";
import { useMemo } from "react";

import { useTheme } from "@/lib/hooks/useTheme";
import styles from "./mobileTopbar.module.scss";

export default function MobileTopbar() {
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const apiBase = useMemo(() => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""), []);
  const dark = theme === "night";
  const logout = async () => {
    try {
      await fetch(`${apiBase}/api/v1/auth/logout`, { method: "POST", credentials: "include" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  };
  return <header className={styles.bar}>
    <Link href="/dashboard" className={styles.brand}><span>z</span><strong>zTrading</strong></Link>
    <div className={styles.actions}>
      <button aria-label="Toggle theme" onClick={() => setTheme(dark ? "light" : "night")}>{dark ? <FaSun /> : <FaMoon />}</button>
      <Link aria-label="Settings" href="/settings"><FaUser /></Link>
      <button aria-label="Logout" onClick={() => void logout()}><FaSignOutAlt /></button>
    </div>
  </header>;
}
