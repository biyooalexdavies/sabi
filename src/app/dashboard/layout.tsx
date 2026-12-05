import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { verifyActiveSession } from "@/server/auth";
import DashboardShell from "./dashboard-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("sabi_session")?.value;
  if (!sessionToken) {
    redirect("/auth");
  }

  const userId = await verifyActiveSession(sessionToken, { trackActivity: true });
  if (!userId) {
    redirect("/auth");
  }

  return <DashboardShell>{children}</DashboardShell>;
}
