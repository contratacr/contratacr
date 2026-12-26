-- What else is saved first in the object of a conversation (docs/infra/mensajes-do.md, section 13). Needs 0040, and 907 in Supabase. Each one counts only where
-- `write` already does. `files`: messages with photos and voice notes. `changes`: edit, delete, read, archive and block. `on` or `off`; only a person changes
-- them, and `off` counts from the next request, without a deployment.
insert into message_object_state(k,v) values('files','off'),('changes','off');
