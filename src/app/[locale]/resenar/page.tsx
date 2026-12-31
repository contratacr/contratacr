import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { ReviewNameSearch } from "./review-name-search";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (await getTranslations({ locale, namespace: "resenaNombre" }))("titulo"), robots: { index: false, follow: true } };
}

export default function ReviewSomeonePage() {
  return (
    <div className="min-h-screen bg-white">
      <div className="hidden lg:block"><LandingNavbar /></div>
      <ReviewNameSearch />
    </div>
  );
}
