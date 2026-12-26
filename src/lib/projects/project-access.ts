/**
 * May this professional start something on this request (a chat with its client, a quote attached to it)?
 *
 * The id of a request is not a permission. A professional reaches a request when the client chose them, when it was
 * sent to them, when it is open on the public board, or when the two already have something in common on it (a
 * proposal, a quote, a conversation). A request sent to another professional is never reachable.
 */
export type ProjectAccess = {
  status: string;
  targetProfessionalId: string | null;
  acceptedProfessionalId: string | null;
  /** Listed on the public board (same rule as the board and /api/contact/project-lead). */
  onBoard: boolean;
};

export function professionalReachesProject(project: ProjectAccess, professionalId: string, related: boolean): boolean {
  if (!professionalId) return false;
  if (project.acceptedProfessionalId === professionalId) return true;
  if (project.targetProfessionalId && project.targetProfessionalId !== professionalId) return false;
  if (related) return true;
  return project.status === "open" && (project.targetProfessionalId === professionalId || project.onBoard);
}
