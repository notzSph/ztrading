"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FaMoon, FaSignOutAlt, FaSun, FaUser } from "react-icons/fa";

import { useTheme } from "@/lib/hooks/useTheme";
import styles from "./mobileTopbar.module.scss";

export default function MobileTopbar() {
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const [loggingOut, setLoggingOut] = useState(false);
  const dark = theme === "night";

  const logout = async () => {
    if (!apiBase || loggingOut) return;

    setLoggingOut(true);
    try {
      const response = await fetch(`${apiBase}/api/v1/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) return;

      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className={styles.bar}>
      <Link href="/dashboard" className={styles.brand} aria-label="zTrading dashboard">
        <span aria-hidden="true">z</span>
        <strong>zTrading</strong>
      </Link>
      <div className={styles.actions}>
        <button
          type="button"
          aria-label={`Switch to ${dark ? "light" : "night"} theme`}
          title={`Switch to ${dark ? "light" : "night"} theme`}
          onClick={() => setTheme(dark ? "light" : "night")}
        >
          {dark ? <FaSun aria-hidden="true" /> : <FaMoon aria-hidden="true" />}
        </button>
        <Link aria-label="Settings" title="Settings" href="/settings">
          <FaUser aria-hidden="true" />
        </Link>
        <button
          type="button"
          aria-label="Log out"
          title="Log out"
          disabled={loggingOut}
          aria-busy={loggingOut}
          onClick={() => void logout()}
        >
          <FaSignOutAlt aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
