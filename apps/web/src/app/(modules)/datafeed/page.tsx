import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";
import DatafeedClient from "./datafeed";

export default async function DatafeedPage() {
  const user = await getAuthUser();

  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() => <DatafeedClient />} />;
}
