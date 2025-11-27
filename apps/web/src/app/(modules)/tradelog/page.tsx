// pages/trade/[id].tsx
import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import TradelogClient from "./tradelog";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

export default async function TradelogComponent() {
  const user = await getAuthUser();
  if (!user) {
    redirect("/login");
  }

  return <GenericLayout ContentComponent={() =>  <TradelogClient/>} />;
}
