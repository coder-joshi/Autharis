import { revokeAllTokensForUser } from "../tokens/revocation.service.js";
import { sessionService } from "../sessions/session.service.js";

export async function revokeAllUserAccess(userId: string): Promise<void> {
  await sessionService.revokeAllForUser(userId);
  await revokeAllTokensForUser(userId);
}
