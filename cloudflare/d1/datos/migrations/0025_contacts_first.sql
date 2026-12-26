-- D1 may be the first to save a contact (docs/infra/escrituras-d1.md, seguimientos-d1.md). Needs 0020 and 0024. Deploy the code that knows it BEFORE
-- applying it. One contact is looked for by its id; `leads` as in 0024: only the cron changes it.
create index contact_followup_rows_id on contact_followup_rows(id);
insert into copy_state(area,k,v) values('seguimientos','leads','0');
