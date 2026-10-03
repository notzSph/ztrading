import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import RegimeExplorer from "./regimeExplorer";

export default async function RegimesPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() => <RegimeExplorer />} />;
}
