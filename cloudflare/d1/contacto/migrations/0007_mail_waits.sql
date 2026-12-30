-- The switch of the e-mails that wait here while Supabase does not answer (docs/infra/correo-do.md, section 8): `0` or `1`. It uses the columns of 0005 and changes no table.
insert into contact_state(k,v) values('first:mail','0');
