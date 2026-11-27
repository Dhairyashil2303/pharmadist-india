import { PortalShell } from "@/components/PortalShell";

export default function DistributorLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell role="distributor">{children}</PortalShell>;
}
