import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import DashboardConsole from "./dashboard";

export default async function DashboardPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() => <DashboardConsole initialUser={user} />} />;
}
