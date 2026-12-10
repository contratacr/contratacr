import { RegistrationGuard } from "@/components/auth/registration-guard";
import { ProFetchWatchdog } from "@/components/pro/pro-fetch-watchdog";
import { ProDemoBanner } from "@/components/pro/pro-demo-banner";
import { PRO_DEMO_ENABLED } from "@/lib/pro/demo";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  // The demo band (test only) renders nothing and reads no cookie unless PRO_DEMO_ENABLED.
  return <RegistrationGuard>{PRO_DEMO_ENABLED ? <ProDemoBanner /> : null}<ProFetchWatchdog />{children}</RegistrationGuard>;
}
