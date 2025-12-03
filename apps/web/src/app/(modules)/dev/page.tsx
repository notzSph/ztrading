// pages/trade/[id].tsx
import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import DevClient from "./dev";
import { Time } from "lightweight-charts";

export default function DevComponent() {

  return <GenericLayout ContentComponent={() => <DevClient/>} />;
}
