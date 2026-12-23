import { requireAdmin } from "@/lib/auth/admin";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminUserProfile } from "@/components/admin/admin-user-profile";

export const dynamic = "force-dynamic";

export default async function AdminUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; lista?: string | string[] }>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { from, lista } = await searchParams;
  // La búsqueda que tenía la lista de usuarios, para volver a ella.
  const vista = typeof lista === "string" ? new URLSearchParams(lista).toString() : "";
  const fromVerification = from === "verificacion";
  return (
    <AdminShell adminName={admin.fullName} active="usuarios">
      <AdminUserProfile
        userId={id}
        backHref={fromVerification ? "/admin/verificacion" : `/admin/usuarios${vista ? `?${vista}` : ""}`}
        backLabel={fromVerification ? "Volver a verificación" : "Búsqueda de usuarios"}
      />
    </AdminShell>
  );
}
