import Link from "next/link";
import { SidebarTileProps } from "@/lib/utils/types.utils";

export default function SidebarTile({
  label,
  href,
  Icon,
  active = false,
  onClick,
}: SidebarTileProps) {
  const containerClass = `w-100 a-center j-start p-3 c-pointer`;
  const activeClass = `${active ? "cc-accent" : ""}`;
  const linkClass = `${activeClass} a-center`;
  const labelClass = `${activeClass} ml-3`;
  return (
    <li className={containerClass}>
      <Link href={href} className={linkClass} onClick={onClick}>
        <Icon size={16} className={activeClass} />
        <span className={labelClass}>{label}</span>
      </Link>
    </li>
  );
}
