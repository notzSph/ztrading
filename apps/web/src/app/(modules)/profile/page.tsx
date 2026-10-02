import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import ProfileClient from "./profileClient";

type AuthUser = {
  id: number;
  username: string;
  email: string;
  profile_pic?: string | null;
  profile_type: string;
  created_at: string;
};

export default async function ProfilePage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <ProfileClient user={user} />} />;
}
