// pages/trade/[id].tsx
import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import DevClient from "./dev";

export default function DevComponent() {

  return <GenericLayout ContentComponent={() => <DevClient/>} />;
}
