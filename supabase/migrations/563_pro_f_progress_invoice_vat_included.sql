-- Pro billing fix (batch F): progress invoices from the agreed amount added IVA ON TOP of an amount that already includes it.
-- The agreed amount of a job (pro_work_account agreedCents: the accepted quote total with IVA, or the agreement the owner
-- recorded) is what the customer pays. Since Fix 13 the progress line («Contrato — 30 %») took the project's default IVA
-- (e.g. 13 %) with the gross share as unit price, so billing 100 % produced a draft of 113 % of the agreed amount while the
-- panel said «El monto acordado se factura tal como se acordó». pro_invoice_billing_create (migration 304) is re-defined
-- unchanged except for that line: with a VAT treatment its unit price is the share divided by (1 + rate), so net + IVA of the
-- draft equals the agreed share (5-decimal colones, as every invoice line). Without VAT, exempt or not subject, nothing
-- changes. Quote lines (own net price and rate), hours and expenses are not touched. Existing drafts are not rewritten.
begin;
create or replace function public.pro_invoice_billing_create(p_user uuid,p_input jsonb) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare s jsonb;rid uuid;hash text;prior pro_invoice_billing_requests;keys text[];out_lines jsonb:='[]';items jsonb:='[]';l jsonb;sel jsonb;bps integer;n integer:=0;
 vat jsonb;t jsonb;x jsonb;draft uuid;price numeric;amount bigint;
begin
 if not coalesce(public.pro_private_work_tools_enabled(p_user),false) then raise exception 'Forbidden' using errcode='42501';end if;
 keys:=array['action','requestId','workId','fingerprint','title','notes','lines','agreementBps','timeIds','expenseIds'];
 if jsonb_typeof(p_input) is distinct from 'object' or p_input->>'action' is distinct from 'create_billing' or not(p_input ?& keys) or (p_input-keys)<>'{}'::jsonb
  or jsonb_typeof(p_input->'lines') is distinct from 'array' or jsonb_typeof(p_input->'timeIds') is distinct from 'array' or jsonb_typeof(p_input->'expenseIds') is distinct from 'array'
  or jsonb_typeof(p_input->'agreementBps') not in('number','null') or jsonb_typeof(p_input->'title') is distinct from 'string' or jsonb_typeof(p_input->'notes') is distinct from 'string'
  or length(btrim(p_input->>'title')) not between 1 and 160 or length(p_input->>'notes')>2000 then raise exception 'Invalid billing request' using errcode='22023';end if;
 rid:=(p_input->>'requestId')::uuid;hash:=md5((p_input-'requestId')::text);
 -- Same owner lock as every invoice writer (archive/restore included).
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 select * into prior from pro_invoice_billing_requests where user_id=p_user and request_id=rid;
 if found then if prior.input_hash<>hash then raise exception 'Request already used' using errcode='22023';end if;return prior.draft_id;end if;
 if exists(select 1 from pro_invoice_drafts where user_id=p_user and id=rid) then raise exception 'Request collision' using errcode='40001';end if;
 s:=public.pro_invoice_billing_sources(p_user,p_input->>'workId');
 if s is null then raise exception 'Forbidden' using errcode='42501';end if;
 if (s->>'cancelled')::boolean or (s->>'clientArchived')::boolean then raise exception 'Inactive job' using errcode='22023';end if;
 if s->>'fingerprint' is distinct from p_input->>'fingerprint' then raise exception 'Billing sources changed' using errcode='40001';end if;
 vat:=s->'defaultVat';
 -- (a) accepted quote lines, full or % per line
 for sel in select value from jsonb_array_elements(p_input->'lines') loop
  if jsonb_typeof(sel) is distinct from 'object' or (sel-array['key','bps'])<>'{}'::jsonb or jsonb_typeof(sel->'bps') is distinct from 'number' or (sel->>'bps')!~'^[0-9]{1,5}$' then raise exception 'Invalid line' using errcode='22023';end if;
  bps:=(sel->>'bps')::integer;
  select value into l from jsonb_array_elements(s->'lines') where value->>'key'=sel->>'key';
  if l is null or bps<1 or bps>10000-(l->>'billedBps')::integer then raise exception 'Line already billed or unavailable' using errcode='40001';end if;
  if exists(select 1 from jsonb_array_elements(p_input->'lines') o where o->>'key'=sel->>'key' having count(*)>1) then raise exception 'Duplicate line' using errcode='22023';end if;
  n:=n+1;price:=round((l->>'unitPriceCents')::numeric*bps/1000000,5);amount:=round((l->>'totalCents')::numeric*bps/10000);
  out_lines:=out_lines||jsonb_build_object('kind','service','productId',null,'sku','','description',left(l->>'description'||case when bps<10000 then ' ('||trim(to_char(bps/100.0,'FM990.99'),'.')||' %)' else '' end,200),
   'unit',coalesce(nullif(left(l->>'unit',30),''),'Sp'),'cabys','','quantity',trim_scale((l->>'qtyMilli')::numeric/1000)::text,'unitPrice',trim_scale(price)::text,'discountType','percent','discount',trim_scale((l->>'discountBps')::numeric/100)::text,'discountReason','',
   'taxTreatment',case when (l->>'taxBps')::integer>0 then 'vat' else 'pending' end,'taxRate',trim_scale((l->>'taxBps')::numeric/100)::text);
  items:=items||jsonb_build_object('type','estimate_line','key',l->>'key','bps',bps,'amount',amount,'description',left(l->>'description',200));
 end loop;
 -- (b) progress % of the agreed amount (when there are no accepted quote lines)
 if p_input->>'agreementBps' is not null then
  if (p_input->>'agreementBps')!~'^[0-9]{1,5}$' then raise exception 'Invalid progress' using errcode='22023';end if;
  bps:=(p_input->>'agreementBps')::integer;l:=s->'agreement';
  if l is null or l='null'::jsonb or bps<1 or bps>10000-(l->>'billedBps')::integer then raise exception 'Progress already billed or unavailable' using errcode='40001';end if;
  n:=n+1;amount:=round((l->>'totalCents')::numeric*bps/10000);
  out_lines:=out_lines||jsonb_build_object('kind','service','productId',null,'sku','','description',left(s->>'title',170)||' — '||trim(to_char(bps/100.0,'FM990.99'),'.')||' %','unit','Sp','cabys','','quantity','1',
   -- Migration 563: the agreed amount already includes IVA (it is what the customer pays), so with a VAT rate the line is priced
   -- net of it and the draft's IVA brings it back to the agreed share instead of adding IVA on top.
   'unitPrice',trim_scale(round((l->>'totalCents')::numeric*bps/1000000/(1+case when vat->>'t'='vat' then (vat->>'r')::numeric else 0 end/100),5))::text,'discountType','percent','discount','0','discountReason','',
   -- Fix 13: the progress line takes the project's default IVA like time lines (still «por definir» without one).
   'taxTreatment',coalesce(vat->>'t','pending'),'taxRate',coalesce(vat->>'r','0'));
  items:=items||jsonb_build_object('type','agreement','key',l->>'key','bps',bps,'amount',amount,'description',left(s->>'title',200));
 end if;
 -- (c) unbilled billable time
 for sel in select value from jsonb_array_elements(p_input->'timeIds') loop
  select value into t from jsonb_array_elements(s->'time') where value->>'id'=sel#>>'{}';
  if t is null or t->>'invoicedDraftId' is not null then raise exception 'Time entry already billed or unavailable' using errcode='40001';end if;
  if exists(select 1 from jsonb_array_elements(p_input->'timeIds') o where o=sel having count(*)>1) then raise exception 'Duplicate time entry' using errcode='22023';end if;
  n:=n+1;
  out_lines:=out_lines||jsonb_build_object('kind','service','productId',null,'sku','','description',left(concat_ws(' · ',coalesce(t->>'activityName','Horas'),t->>'personName',t->>'date',
    (((t->>'minutes')::integer/60)::text||' h '||lpad(((t->>'minutes')::integer%60)::text,2,'0')||' min'),nullif(t->>'note','')),200),
   'unit','h','cabys','','quantity','1','unitPrice',trim_scale((t->>'amountCents')::numeric/100)::text,'discountType','percent','discount','0','discountReason','',
   'taxTreatment',coalesce(vat->>'t','pending'),'taxRate',coalesce(vat->>'r','0'));
  items:=items||jsonb_build_object('type','time','key',t->>'id','bps',null,'amount',(t->>'amountCents')::bigint,'description',left(coalesce(t->>'activityName','Horas')||' · '||(t->>'date'),200));
 end loop;
 -- (c) unbilled billable expenses (VAT-included split when the expense says so)
 for sel in select value from jsonb_array_elements(p_input->'expenseIds') loop
  select value into x from jsonb_array_elements(s->'expenses') where value->>'id'=sel#>>'{}';
  if x is null or x->>'invoicedDraftId' is not null then raise exception 'Expense already billed or unavailable' using errcode='40001';end if;
  if exists(select 1 from jsonb_array_elements(p_input->'expenseIds') o where o=sel having count(*)>1) then raise exception 'Duplicate expense' using errcode='22023';end if;
  n:=n+1;
  out_lines:=out_lines||jsonb_build_object('kind','service','productId',null,'sku','','description',left(concat_ws(' · ',x->>'concept',x->>'supplierName',x->>'date'),200),'unit','Sp','cabys','','quantity','1',
   'unitPrice',trim_scale(coalesce((x->>'netCents')::numeric,(x->>'amountCents')::numeric)/100)::text,'discountType','percent','discount','0','discountReason','',
   'taxTreatment',case when x->>'vatRateBps' is not null then 'vat' else 'pending' end,'taxRate',case when x->>'vatRateBps' is not null then trim_scale((x->>'vatRateBps')::numeric/100)::text else '0' end);
  items:=items||jsonb_build_object('type','expense','key',x->>'id','bps',null,'amount',(x->>'amountCents')::bigint,'description',left(x->>'concept',200));
 end loop;
 if n=0 then raise exception 'Choose what to bill' using errcode='22023';end if;
 if n>100 then raise exception 'Too many lines' using errcode='22023';end if;
 -- The same writer chain as a direct draft (receiver, fiscal defaults, totals, VAT), then the job link.
 draft:=public.pro_invoice_extras_save(p_user,jsonb_build_object('action','create_direct','requestId',rid,'clientId',s->>'clientId','title',btrim(p_input->>'title'),'notes',p_input->>'notes','lines',out_lines));
 update pro_invoice_drafts set work_id=s->>'workId' where user_id=p_user and id=draft;
 insert into pro_invoice_billing_items(user_id,draft_id,item_number,work_id,source_type,source_key,percent_bps,amount_cents,description)
  select p_user,draft,k,s->>'workId',i->>'type',i->>'key',(i->>'bps')::integer,(i->>'amount')::bigint,i->>'description' from jsonb_array_elements(items) with ordinality e(i,k);
 insert into pro_invoice_billing_requests(user_id,request_id,input_hash,draft_id) values(p_user,rid,hash,draft);
 return draft;
end $$;

revoke all on function public.pro_invoice_billing_create(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.pro_invoice_billing_create(uuid,jsonb) to service_role;
commit;
notify pgrst,'reload schema';
