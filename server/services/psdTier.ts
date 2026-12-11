/**
 * Tier de acesso à biblioteca de PSDs/scenes (SSoT — usado pelo /psd-render e
 * pelo feed de mockups grátis da marca):
 *  - 'all'    (admin, membro da equipe, allowlist): biblioteca inteira + psdUrl
 *  - 'public' (qualquer user autenticado): só mockups BOXY
 *    (GOOGLE_DRIVE_PUBLIC_FOLDER_IDS)
 *
 * Equipe = doc na collection Mongo `team_members` com { email } ou { userId }.
 */
import { prisma } from '../db/prisma.js';

export type PsdTier = 'all' | 'public';

async function isTeamMember(userId?: string, email?: string): Promise<boolean> {
  try {
    const { getDb } = await import('../db/mongodb.js');
    const db = await getDb();
    const or: Record<string, string>[] = [];
    if (userId) or.push({ userId });
    if (email) or.push({ email: email.toLowerCase() });
    if (!or.length) return false;
    const member = await db.collection('team_members').findOne({ $or: or });
    return !!member;
  } catch (err) {
    console.error('[psd-render] team check error:', err);
    return false;
  }
}

/** Resolve o tier do usuário autenticado. Falha = menor privilégio ('public'). */
export async function resolvePsdTier(req: {
  userId?: string;
  userEmail?: string;
  isAdmin?: boolean;
}): Promise<PsdTier> {
  try {
    let isAdmin = req.isAdmin;
    let email = req.userEmail;

    // Caminhos OAuth/MCP/API-key não populam isAdmin/userEmail — resolve no banco
    if (req.userId && (isAdmin === undefined || !email)) {
      const user = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { isAdmin: true, email: true },
      });
      isAdmin = isAdmin ?? !!user?.isAdmin;
      email = email || user?.email || undefined;
    }

    const allowlist = (process.env.PSD_RENDER_ALLOWED_USERS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const inAllowlist =
      (req.userId && allowlist.includes(req.userId.toLowerCase())) ||
      (email && allowlist.includes(email.toLowerCase()));

    return isAdmin || inAllowlist || (await isTeamMember(req.userId, email)) ? 'all' : 'public';
  } catch (err) {
    console.error('[psd-render] tier resolve error:', err);
    return 'public';
  }
}
