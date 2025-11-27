import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";
import Correlation from "./correlation";

export default async function Page() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() => <Correlation />} />;
}
