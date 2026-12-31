import type { Metadata } from "next";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { ReviewNameSearch } from "./review-name-search";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: locale === "en" ? "Write a review · ContrataCR" : "Escribir una reseña · ContrataCR", robots: { index: false, follow: true } };
}

export default function ReviewSomeonePage() {
  return (
    <div className="min-h-screen bg-white">
      <div className="hidden lg:block"><LandingNavbar /></div>
      <ReviewNameSearch />
    </div>
  );
}
