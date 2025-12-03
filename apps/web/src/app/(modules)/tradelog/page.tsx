// pages/trade/[id].tsx
import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import TradelogClient from "./tradelog";

export default function TradelogComponent() {

  return <GenericLayout ContentComponent={() =>  <TradelogClient/>} />;
}