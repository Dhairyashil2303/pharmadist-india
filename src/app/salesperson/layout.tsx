import { PortalShell } from "@/components/PortalShell";

export default function SalespersonLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell role="salesperson">{children}</PortalShell>;
}
