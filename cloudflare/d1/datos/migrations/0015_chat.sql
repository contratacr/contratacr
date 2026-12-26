-- The copy of direct messages and blocks (docs/infra/chat-d1.md). PRIVATE: messages between two people.
-- Same columns as the source (src/lib/data-d1/tables.ts). No file is here: attachments and voice notes stay where they are.
create table direct_conversations(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,client_id text,professional_id text,professional_profile_id text,booking_id text,project_id text,proposal_id text,subject text,status text,last_message text,last_message_at text,
 last_sender_id text,client_unread_count integer,professional_unread_count integer,created_at text,updated_at text,client_archived_at text,professional_archived_at text,client_deleted_at text,professional_deleted_at text,contexts text,blocked_by text) without rowid;
create index direct_conversations_client on direct_conversations(client_id,last_message_at);
create index direct_conversations_professional on direct_conversations(professional_profile_id,last_message_at);
create table direct_messages(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,conversation_id text,sender_id text,body text,attachment_urls text,read_at text,created_at text,edited_at text,deleted_at text,hidden_for text,delivered_at text,reply_to_id text,card text,
 message_type text,voice_key text,voice_duration_ms integer) without rowid;
create index direct_messages_thread on direct_messages(conversation_id,created_at);
create table user_blocks(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 blocker_id text not null,blocked_id text not null,reason text,created_at text) without rowid;
create index user_blocks_blocker on user_blocks(blocker_id);
insert into copy_state(area,k,v) select 'chat',s.key,s.value
 from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
