import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import SessionsClient from "./sessions";

export default async function SessionsPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() => <SessionsClient />} />;
}
