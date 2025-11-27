import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import BusinessesClient from "./businesses";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";


export default async function BusinessesPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }
  return <GenericLayout ContentComponent={() => <BusinessesClient />} />;
}
