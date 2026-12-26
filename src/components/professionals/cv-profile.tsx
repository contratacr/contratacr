'use client';
import { useState, type ReactNode } from 'react';
import { BriefcaseBusiness, FileText, GraduationCap, Wrench, type LucideIcon } from 'lucide-react';
import { enlacePerfil } from '@/lib/profile-url';
import { normalizeCv, sameCvEntry, type CvEntry, type CvProfile } from '@/lib/cv/model';
import { formatCvDates, parseCvDates } from '@/lib/cv/dates';
import { IconBadge } from '@/lib/visuals/icon-badge';
function Description({ text, english }: { text: string; english: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 180 || text.split('\n').length > 3;
  return <div className="mt-2"><p className={`ccr-justificado whitespace-pre-line break-words text-sm leading-6 text-[#52627a] ${long && !expanded ? 'line-clamp-3' : ''}`}>{text}</p>{long && <button type="button" className="min-h-11 text-sm font-semibold text-[#0089bb]" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? (english ? 'Show less' : 'Ver menos') : (english ? 'Show more' : 'Ver más')}</button>}</div>;
}
/**
 * CURRÍCULUM (pestaña del perfil público; antes «Experiencia y formación»). Tres bloques con el
 * mismo dibujo: experiencia, estudios y certificaciones, habilidades.
 * Las certificaciones del sistema anterior (`legacyEducation`) entran en
 * Estudios con la misma fila que los estudios del CV —antes eran tarjetas con
 * otra forma y parecían otra sección— y si ya están en el CV salen una vez.
 * «Ver PDF» va en el encabezado, al lado del título.
 * Íconos (dueño 2026-12-11, «en currículum los íconos se repiten»): uno por bloque, en el título —maletín, birrete,
 * llave— y las filas sin ícono, alineadas con el texto del título; antes cada fila repetía el del bloque.
 */
function SectionTitle({ icon, children, className = '' }: { icon: LucideIcon; children: ReactNode; className?: string }) {
  return <h3 className={`flex items-center gap-3 text-base font-semibold text-[#162543] ${className}`}><IconBadge icon={icon} size="sm" />{children}</h3>;
}
export function CvProfileDetails({ value, english = false, professionalId, slug, hasFile = false, legacyEducation = [], title }: { value?: CvProfile; english?: boolean; professionalId?: string; slug?: string; hasFile?: boolean; legacyEducation?: CvEntry[]; title?: ReactNode }) {
  const cv = normalizeCv(value);
  const education = [...cv.education, ...legacyEducation.filter(old => old.title.trim() && !cv.education.some(entry => sameCvEntry(entry, old)))];
  const sections = { experience: cv.experience, education } as const;
  // UN SOLO CURRÍCULUM (16-nov-2026): antes había «Compartir» aunque no hubiera
  // archivo (compartía la pestaña) y, con archivo, «Ver / Descargar / Compartir»
  // aparte de lo escrito. Ahora lo escrito es la vista rápida y «Ver PDF» abre
  // ese mismo currículum como documento: el archivo propio si lo subió, o el
  // que se arma con el perfil (contratacr.com/<perfil>/cv). Desde el PDF se
  // descarga o se comparte.
  const corto = slug ? new URL(enlacePerfil(slug)).pathname : '';
  const enlaceCv = corto ? `${corto}/cv` : hasFile && professionalId ? `/api/professional-cv?professionalId=${encodeURIComponent(professionalId)}` : '';
  const conPdf = !!enlaceCv && (hasFile || education.length + cv.experience.length + cv.skills.length > 0);
  const fileLink = conPdf ? <a href={enlaceCv} target="_blank" rel="noopener noreferrer" data-testid="cv-ver-pdf" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-[#dce5ee] px-4 text-sm font-semibold text-[#0089bb] hover:border-[#009FD9]"><FileText size={16}/>{english ? 'View PDF' : 'Ver PDF'}</a> : null;
  return <div className="space-y-7" data-cv-public>
    {(title || fileLink) && <div className="flex flex-wrap items-center justify-between gap-3">{title ?? <span/>}{fileLink}</div>}
    {(['experience', 'education'] as const).map(section => sections[section].length > 0 && <section key={section} data-cv-section={section}>
      <SectionTitle icon={section === 'experience' ? BriefcaseBusiness : GraduationCap}>{section === 'education' ? (english ? 'Education and certifications' : 'Estudios y certificaciones') : (english ? 'Work experience' : 'Experiencia laboral')}</SectionTitle>
      <div className="ml-11 divide-y divide-[#eef2f6]">{sections[section].map((entry, index) => <div key={`${index}-${entry.title}`} className="py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-start gap-2"><h4 className="min-w-0 break-words text-sm font-semibold text-[#162543]">{entry.title}</h4>{parseCvDates(entry.period)?.current && <span className="rounded-md bg-[#e8f8fc] px-2 py-0.5 text-xs font-medium text-[#007da8]">{english ? 'Current' : 'Actual'}</span>}</div>
          {entry.organization && <p className="mt-0.5 break-words text-sm text-[#52627a]">{entry.organization}</p>}
          {entry.period && <p className="mt-0.5 break-words text-xs leading-5 text-[#68778d]">{formatCvDates(entry.period, english, section === 'experience')}</p>}
          {entry.description && <Description text={entry.description} english={english}/>}
        </div>
      </div>)}</div>
    </section>)}
    {cv.skills.length > 0 && <section data-cv-section="skills"><SectionTitle icon={Wrench} className="mb-3">{english ? 'Skills' : 'Habilidades'}</SectionTitle><ul className="ml-11 flex flex-wrap gap-2">{cv.skills.map(skill => <li key={skill} className="max-w-full break-words rounded-xl bg-[#f1f8fb] px-3 py-2 text-sm text-[#162543]">{skill}</li>)}</ul></section>}
  </div>;
}
