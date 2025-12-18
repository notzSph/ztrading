import React, { use } from "react";
import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";
import DatafeedClient from "./datafeed";

export default function DatafeedPage() {
  const user = getAuthUser()

  if (!user) {
    redirect("/login");
  }
  return(
  <>
    <GenericLayout ContentComponent={() => <DatafeedClient />} />
  </>);
}
