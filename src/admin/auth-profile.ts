import { createContext, useContext } from "react";

export const adminRoles = ["OWNER", "ADMIN", "STAFF"] as const;
export type AdminRole = typeof adminRoles[number];
export interface AdminProfile {
  id: string;
  email: string;
  role: AdminRole;
  active: boolean;
  revision: number;
  username?: string;
  simpleLogin?: boolean;
  openAccess?: boolean;
}

export const AdminProfileContext = createContext<AdminProfile | null>(null);
export const useAdminProfile = () => useContext(AdminProfileContext);
