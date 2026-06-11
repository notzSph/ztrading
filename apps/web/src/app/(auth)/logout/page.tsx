"use client";

import { useRouter } from "next/navigation";
import { apiUrl } from "@/lib/utils/api.utils";

export default function LogoutClient() {
  const router = useRouter();

  const handleLogout = async () => {
    try {
      const res = await fetch(apiUrl("/api/v1/auth/logout"), {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        router.replace("/login");
        router.refresh();
      } else {
        console.error("Logout failed.");
      }
    } catch (error) {
      console.error("Error during logout:", error);
    }
  };

  return (
    <button onClick={handleLogout}>
      Logout
    </button>
  );
}
