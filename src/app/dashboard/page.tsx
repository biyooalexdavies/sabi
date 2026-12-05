import type { Metadata } from "next";
import DashboardWorkspace from "./dashboard-workspace";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default function DashboardPage() {
  return <DashboardWorkspace />;
}
