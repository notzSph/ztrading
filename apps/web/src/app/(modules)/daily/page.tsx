import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import DailyCalendar from "@/lib/ui/genericCalendar/genericCalendar";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

export default async function DailyPage() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() => <DailyCalendar />} />;
}
