-- Houzz row 28 (2026-11-29): WebM videos join the formats of the job files and the company library (MP4/MOV already
-- there since 311). Same rules: the server decides the type from the bytes (EBML header with DocType "webm"), 20 MB
-- per file, private buckets, download only through the reauthorized API. Extends pro_file_doc_ext, the mime/path/name
-- checks of pro_work_files and pro_company_files, and the allowed types of both buckets (13 formats).
begin;
create or replace function public.pro_file_doc_ext(p_mime text) returns text language sql immutable security invoker set search_path=public,pg_temp as $$
 select case p_mime when 'image/jpeg' then 'jpg' when 'application/pdf' then 'pdf'
  when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then 'docx'
  when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then 'xlsx'
  when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then 'pptx'
  when 'text/csv' then 'csv' when 'text/plain' then 'txt' when 'image/vnd.dwg' then 'dwg' when 'image/vnd.dxf' then 'dxf'
  when 'image/heic' then 'heic' when 'video/mp4' then 'mp4' when 'video/quicktime' then 'mov' when 'video/webm' then 'webm' end $$;

do $$declare mimes text:='''image/jpeg'',''application/pdf'',''application/vnd.openxmlformats-officedocument.wordprocessingml.document'',''application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'',''application/vnd.openxmlformats-officedocument.presentationml.presentation'',''text/csv'',''text/plain'',''image/vnd.dwg'',''image/vnd.dxf'',''image/heic'',''video/mp4'',''video/quicktime'',''video/webm''';
begin
 alter table public.pro_work_files drop constraint if exists pro_work_files_doc_mime;
 execute 'alter table public.pro_work_files add constraint pro_work_files_doc_mime check(mime_type in('||mimes||'))';
 alter table public.pro_company_files drop constraint if exists pro_company_files_doc_mime;
 execute 'alter table public.pro_company_files add constraint pro_company_files_doc_mime check(mime_type in('||mimes||'))';
 if to_regclass('storage.buckets') is not null then
  update storage.buckets set allowed_mime_types=array['image/jpeg','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation','text/csv','text/plain','image/vnd.dwg','image/vnd.dxf','image/heic','video/mp4','video/quicktime','video/webm'] where id in('pro-work-files','pro-company-files');
  if exists(select 1 from storage.buckets where id in('pro-work-files','pro-company-files') and (public or file_size_limit is distinct from 20971520 or cardinality(allowed_mime_types)<>13)) then raise exception 'File buckets must stay private with 20 MiB and the document formats';end if;
 end if;
end $$;
revoke all on function public.pro_file_doc_ext(text) from public,anon,authenticated;
grant execute on function public.pro_file_doc_ext(text) to service_role;
notify pgrst,'reload schema';
commit;
