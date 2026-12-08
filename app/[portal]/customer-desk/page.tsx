"use client";

// Customer desk for the admin: the same lookup, profile and Maple Points view the cashiers use.

import { useStore } from "@/lib/store";
import { NoAccess } from "@/components/ui";
import CustomerDesk from "@/components/cashier/CustomerDesk";

export default function CustomerDeskPage() {
  const { user } = useStore();
  if (user!.role !== "admin") return <NoAccess />;
  return <CustomerDesk />;
}
