-- The switch of the reviews of places without an account, and of the contact that lets them, saved first here (docs/infra/resenas-sin-cuenta-primero-d1.md): `0`, `compare` or `1`. It uses the columns of 0005 and changes no table.
insert into contact_state(k,v) values('first:guests','0');
