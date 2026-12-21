import { Suspense } from "react";
import { getAdminUser } from "@/lib/auth/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminAnalytics } from "@/components/admin/admin-analytics";
import { AdminAccess } from "@/components/admin/admin-access";
import { getAdminMeasurement } from "@/lib/admin/measurement";
import { getAdminReports } from "@/lib/admin/reports";
import { getAdminBusinessAnalytics } from "@/lib/admin/business-analytics";

export const dynamic = "force-dynamic";

// Los datos de Analítica son lo más lento del panel (leen el historial). El
// marco del panel se pinta de inmediato y las cifras llegan por streaming.
async function AnalyticsData({ period }: { period: "week" | "all" }) {
  const [data, measurement, business] = await Promise.all([getAdminReports("es", period), getAdminMeasurement(period), getAdminBusinessAnalytics(period)]);
  return <AdminAnalytics data={data} measurement={measurement} business={business} />;
}

function AnalyticsSkeleton() {
  return (
    <div className="space-y-4 p-4 lg:p-6" aria-busy="true" role="status">
      <span className="sr-only">Cargando analítica</span>
      <span aria-hidden className="ccr-delayed-loading ccr-skeleton-shimmer block h-8 w-48 rounded-full" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} aria-hidden className="ccr-delayed-loading ccr-skeleton-shimmer block h-24 rounded-2xl" />
        ))}
      </div>
      {[0, 1].map((i) => (
        <span key={i} aria-hidden className="ccr-delayed-loading ccr-skeleton-shimmer block h-56 rounded-2xl" />
      ))}
    </div>
  );
}

// Comprehensive admin analytics — users, professionals, marketplace activity,
// interactions and support. Admin-only.
export default async function AdminAnaliticaPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const admin = await getAdminUser();
  if (!admin) return <AdminAccess />;
  const { period } = await searchParams;
  const selectedPeriod = period === "week" ? "week" : "all";
  return (
    <AdminShell adminName={admin.fullName} active="analitica">
      <Suspense key={selectedPeriod} fallback={<AnalyticsSkeleton />}>
        <AnalyticsData period={selectedPeriod} />
      </Suspense>
    </AdminShell>
  );
}
