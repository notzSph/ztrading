import React, { use } from "react";
import PerformanceDashboard from "./performance";
import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

export default function DashboardPage() {
  const user = getAuthUser()

  if (!user) {
    redirect("/login");
  }
  return(
  <>
    <GenericLayout ContentComponent={() => <PerformanceDashboard />} />
  </>);
}
