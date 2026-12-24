'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, ExternalLink, FileText, RefreshCw, ScanText, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FilaInterruptor } from '@/components/ui/fila-interruptor';
import { Skeleton } from '@/components/ui/content-loading';
export type CvFileMetadata = { name: string; visible: boolean; version: string };

const FILA = 'flex min-h-12 w-full items-center gap-3 text-left text-sm font-semibold text-[#162543] disabled:opacity-50';

/**
 * One file, one place (owner 2026-12-23: «puede primero adjuntar y luego dice elegir CV para leer, está muy enredado»). The
 * person uploads the résumé once; the same rows stay there always: see it, show it on the profile, fill the fields below
 * from it, change it, remove it. Nothing asks for the file a second time.
 */
export function CvFileEditor({ professionalId, english, onRead, reading = false }: { professionalId: string; english: boolean; onRead: (file: File) => void; reading?: boolean }) {
  const endpoint = `/api/professional-cv?professionalId=${encodeURIComponent(professionalId)}`;
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<CvFileMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The file just uploaded, to read it without downloading it again.
  const [local, setLocal] = useState<{ version: string; file: File } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch(`${endpoint}&metadata=1`, { cache: 'no-store', signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('load');
      const data = await response.json(); setFile(data.file); setLoading(false);
    }).catch(() => { if (!abort.signal.aborted) { setError(english ? 'We could not check your resume. Reopen this section to retry.' : 'No pudimos consultar su currículum. Vuelva a abrir esta sección.'); setLoading(false); } });
    return () => abort.abort();
  }, [endpoint, english]);
  async function save(method: 'POST' | 'PATCH' | 'DELETE', value?: { file?: File; visible?: boolean }) {
    if (busy || loading) return;
    setBusy(true); setError('');
    try {
      let body: FormData | string;
      if (method === 'POST') {
        if (!value?.file) return;
        const data = new FormData(); data.set('file', value.file); data.set('share', 'true'); data.set('version', file?.version || ''); body = data;
      } else body = JSON.stringify({ version: file?.version, visible: value?.visible });
      const response = await fetch(endpoint, { method, body, ...(typeof body === 'string' ? { headers: { 'Content-Type': 'application/json' } } : {}) });
      const data = await response.json();
      if (!response.ok) throw new Error(english ? 'The change was not saved. Reopen this section and try again.' : data.error || 'No se pudo guardar el cambio.');
      setFile(data.file);
      setLocal(method === 'POST' && value?.file && data.file ? { version: data.file.version, file: value.file } : method === 'DELETE' ? null : local && data.file ? { ...local, version: data.file.version } : null);
    } catch (e) { setError(e instanceof Error ? e.message : (english ? 'Could not save.' : 'No se pudo guardar.')); }
    finally { setBusy(false); }
  }
  async function read() {
    if (!file) return;
    if (local?.version === file.version) { onRead(local.file); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok) throw new Error('read');
      const blob = await response.blob();
      onRead(new File([blob], file.name, { type: blob.type }));
    } catch { setError(english ? 'We could not open your resume. Try again.' : 'No pudimos abrir su currículum. Inténtelo de nuevo.'); }
    finally { setBusy(false); }
  }
  const blocked = busy || reading || loading;
  return <div data-cv-sharing>
    <input ref={input} hidden type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" aria-label={english ? 'Choose resume' : 'Elegir currículum'} onChange={e => { const chosen = e.target.files?.[0]; e.target.value = ''; if (chosen) void save('POST', { file: chosen }); }}/>
    {loading && <span role="status" aria-busy="true" className="mt-4 block"><Skeleton className="h-11 w-full rounded-full sm:w-56" /></span>}
    {!loading && !file && <Button type="button" className="mt-4 min-h-11 w-full sm:w-auto" loading={busy} disabled={blocked} onClick={() => input.current?.click()}><Upload size={16}/>{english ? 'Upload my resume' : 'Subir mi currículum'}</Button>}
    {file && <div className="mt-3 divide-y divide-[#e5e7eb] border-t border-[#e5e7eb]">
      <a className={FILA} href={endpoint} target="_blank" rel="noopener noreferrer"><FileText size={18} className="shrink-0 text-[#009FD9]"/><span className="min-w-0 flex-1">{english ? 'View my resume' : 'Ver mi currículum'}</span><ExternalLink size={16} className="shrink-0 text-[#8a99ad]"/></a>
      <button type="button" className={FILA} disabled={blocked} onClick={() => void read()}><ScanText size={18} className="shrink-0 text-[#009FD9]"/><span className="min-w-0 flex-1 py-2">{english ? 'Fill in my details from it' : 'Llenar mis datos con él'}<span className="mt-0.5 block text-[13px] font-normal leading-snug text-[#68778d]">{english ? 'You review everything before adding it.' : 'Usted revisa todo antes de agregarlo.'}</span></span><ChevronRight size={16} className="shrink-0 text-[#8a99ad]"/></button>
      <div className="py-1"><FilaInterruptor className="max-w-none" titulo={english ? 'Show on my profile' : 'Mostrar en mi perfil'} ayuda={english ? 'Clients can open it.' : 'Los clientes pueden abrirlo.'} disabled={blocked} checked={file.visible} onChange={visible => void save('PATCH', { visible })}/></div>
      <div className="flex flex-wrap items-center gap-x-6 pt-1">
        <button type="button" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#0089bb] disabled:opacity-50" disabled={blocked} onClick={() => input.current?.click()}><RefreshCw size={16}/>{english ? 'Change' : 'Cambiar'}</button>
        <button type="button" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#a12828] disabled:opacity-50" disabled={blocked} onClick={() => void save('DELETE')}><Trash2 size={16}/>{english ? 'Remove' : 'Quitar'}</button>
      </div>
    </div>}
    {(busy || reading) && file && <p role="status" className="text-xs text-[#68778d]">{reading ? (english ? 'Reading your resume…' : 'Leyendo su currículum…') : (english ? 'One moment…' : 'Un momento…')}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
  </div>;
}
