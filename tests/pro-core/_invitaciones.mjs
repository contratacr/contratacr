// The account of a customer in a job, for the comparator: which function of the database answers each command today. Not a test.
import { functions as before, ROUTES as BEFORE, states as beforeStates } from "./_entrega.mjs";

export const ROUTES = BEFORE;
const there = (sql) => `select prueba_there(${sql}) v`;
const mutate = (action) => ({ owner, id, args }) => ["select pro_work_client_invitations_mutate($1,$2::jsonb) v", [owner, { action, actionId: id, ...args }]];
export const functions = {
  ...before,
  "invitations.read": ({ owner, args }) => [there("pro_work_client_invitations_read($1,$2)"), [owner, args.workId]],
  "invitations.jobs": ({ owner, args }) => [there("pro_work_client_invite_jobs($1,$2)"), [owner, args.clientId]],
  "invitations.create": mutate("create"), "invitations.revoke": mutate("revoke"), "invitations.unlink": mutate("unlink"),
  "invitation.preview": ({ person, args }) => ["select pro_work_client_invitation_preview($1,$2) v", [person, args.codeHash]],
  "invitation.accept": ({ person, id, args }) => ["select pro_work_client_invitation_accept($1,$2::jsonb) v", [person, { action: "accept", actionId: id, tokenHash: args.codeHash }]],
  "bookings.links": ({ person }) => ["select pro_work_client_links_client($1) v", [person]],
  "bookings.consent_read": ({ person, args }) => [there("pro_work_client_link_consent_read($1,$2)"), [person, args.publicationId]],
  "bookings.consent": ({ person, id, args }) => ["select pro_work_client_link_consent($1,$2::jsonb) v", [person, { action: "consent", actionId: id, ...args }]],
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      jobInvites: await rows("select id::text id,work_id job,token_hash hash,revoked_at is not null revoked,accepted_by::text person,request_id::text request from pro_work_client_invitations where owner_id=$1"),
      linkConsents: await rows("select publication_id::text version,client_user_id::text client,request_id::text request from pro_work_client_link_consents where owner_id=$1"),
      origins: await rows("select id::text request,origin,status,client_name name,service,revision,work_id job from pro_appointment_requests where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      jobInvites: ["select id, job_id job, code_hash hash, revoked_at is not null revoked, accepted_by person, request_id request from job_invites"], linkConsents: ["select version_id version, client, request_id request from link_consents"],
      origins: ["select id request, origin, status, client_name name, service, revision, job_id job from requests"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, jobInvites: t.jobInvites.map((r) => ({ ...r, revoked: r.revoked === 1 })) };
  },
};
