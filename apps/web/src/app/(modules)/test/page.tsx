import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import XotxTestClient from "./xotxTest";

export default async function TestPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() => <XotxTestClient />} />;
}
