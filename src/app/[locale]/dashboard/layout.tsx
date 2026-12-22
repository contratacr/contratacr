import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RegistrationGuard } from "@/components/auth/registration-guard";
import { ProFetchWatchdog } from "@/components/pro/pro-fetch-watchdog";
import { ProDemoBanner } from "@/components/pro/pro-demo-banner";
import { PRO_DEMO_ENABLED } from "@/lib/pro/demo";

// Every panel page without a title of its own says «Mi panel», not the home page's title.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pageTitles" });
  return { title: `${t("dashboard")} | ContrataCR`, robots: { index: false, follow: false } };
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  // The demo band (test only) renders nothing and reads no cookie unless PRO_DEMO_ENABLED.
  return <RegistrationGuard>{PRO_DEMO_ENABLED ? <ProDemoBanner /> : null}<ProFetchWatchdog />{children}</RegistrationGuard>;
}
