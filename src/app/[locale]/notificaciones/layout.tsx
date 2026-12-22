import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

// Private screen: its own tab title (it used to say the home page's) and out of the search index.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pageTitles" });
  return { title: `${t("notifications")} | ContrataCR`, robots: { index: false, follow: false } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
