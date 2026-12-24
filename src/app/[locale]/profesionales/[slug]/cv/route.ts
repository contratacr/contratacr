import { getProfessionalBySlug } from '@/lib/queries/professionals';
import { context, fail, headers, servirCv } from '@/lib/cv/servir-cv';
import { cvDelPanelParaPublicar, cvPublico } from '@/lib/cv/cv-publico';
import { enlacePerfil } from '@/lib/profile-url';
import type { CvDocumento } from '@/lib/cv/documento';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * EL CV CON UN ENLACE QUE SE PUEDE COMPARTIR (15-nov-2026):
 * contratacr.com/<perfil>/cv en vez de /api/professional-cv?professionalId=<uuid>.
 * Abre el PDF en el navegador; con ?descargar lo baja como "CV-<perfil>.pdf".
 * Las reglas de quién lo puede ver son las mismas de la API (lib/cv/servir-cv).
 *
 * UN SOLO CURRÍCULUM (16-nov-2026): si el profesional subió su archivo y lo
 * muestra, sale ese. Si no, el PDF se arma con lo que el perfil ya muestra en
 * la pestaña Currículum (lib/cv/cv-publico), con el diseño del generador.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; locale?: string }> }) {
  const { slug, locale } = await params;
  // The reason, in the language of the link (/en/...): read from the messages only when something fails.
  const error = async (key: 'cvUnavailable' | 'cvOpenFailed', status: number) => {
    const messages = (await (locale?.startsWith('en') ? import('../../../../../../messages/en.json') : import('../../../../../../messages/es.json'))).default;
    return fail(messages.pageTitles[key], status);
  };
  if (!/^[a-z0-9][a-z0-9-]{2,80}$/i.test(slug)) return error('cvUnavailable', 404);
  const pro = await getProfessionalBySlug(slug.toLowerCase()).catch(() => undefined);
  if (pro === undefined) return error('cvOpenFailed', 503);
  if (!pro?.id) return error('cvUnavailable', 404);
  const corto = String(pro.slug ?? slug).replace(/-[a-z0-9]{8}$/, '');
  const descargar = new URL(req.url).searchParams.has('descargar');
  const c = await context(req, false, pro.id); if ('error' in c) return c.error;
  // EL CV ELEGIDO EN EL PANEL (20-nov-2026) va primero: es la última decisión
  // explícita de la persona. Después, el archivo que subió; si no, el del perfil.
  const delPanel = await cvElegidoEnElPanel(c.db, pro.id, enlacePerfil(String(pro.slug ?? slug)).replace(/^https?:\/\//, ''));
  if (!delPanel && c.row?.visible) return servirCv(req, { id: pro.id, descargar, nombre: `CV-${corto}` });
  const cv = delPanel ?? cvPublico(pro, locale?.startsWith('en') ? 'en' : 'es');
  if (!cv) return error('cvUnavailable', 404);
  try {
    const [{ pdfDelCvEnBytes }, { jsPdfDelServidor }] = await Promise.all([import('@/lib/cv/pdf-documento'), import('@/lib/cv/jspdf-node')]);
    const bytes = await pdfDelCvEnBytes(cv, await jsPdfDelServidor());
    return new Response(bytes, { headers: { ...headers, 'Content-Type': 'application/pdf', 'Content-Length': String(bytes.byteLength), 'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename="CV-${corto}.pdf"`, 'Content-Security-Policy': "sandbox; default-src 'none'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' } });
  } catch { return error('cvOpenFailed', 503); }
}

type Admin = Extract<Awaited<ReturnType<typeof context>>, { db: unknown }>['db'];
async function cvElegidoEnElPanel(db: Admin, professionalId: string, enlace: string): Promise<CvDocumento | null> {
  try {
    const { data: pro } = await db.from('professionals').select('profile_id').eq('id', professionalId).maybeSingle();
    if (!pro?.profile_id) return null;
    const { data, error } = await db.from('cv_documents').select('datos').eq('user_id', pro.profile_id).eq('publico', true).eq('tipo', 'cv').maybeSingle();
    if (error || !data) return null;
    return cvDelPanelParaPublicar(data.datos, enlace);
  } catch { return null; }
}
