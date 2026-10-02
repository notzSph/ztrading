import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import UsersClient from "./usersClient";

type AuthUser = {
  username: string;
  organization_id?: number | null;
  organization?: { name: string } | null;
  active_scope?: "personal" | "organization" | "combined";
  is_organization_admin?: boolean;
  memberships?: Array<{
    organization_id: number;
    organization: { name: string };
    is_organization_admin: boolean;
  }>;
};

export default async function UsersPage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <UsersClient user={user} />} />;
}
