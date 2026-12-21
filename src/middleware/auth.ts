import { eq, sql } from 'drizzle-orm';
import { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { ensureInitialBusinessData } from '../db/seed.ts';
import { shops, userShops, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySellerToken } from '../lib/password.ts';

export interface AssignedShop {
  id: number;
  name: string;
  location: string;
  isActive: boolean;
}

export interface AuthenticatedUser {
  id: number;
  uid: string | null;
  email: string | null;
  fullName: string;
  username: string | null;
  role: 'manager' | 'seller';
  isActive: boolean;
  assignedShops: AssignedShop[];
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

async function loadUserWithShops(userRow: typeof users.$inferSelect): Promise<AuthenticatedUser> {
  if (userRow.role === 'manager') {
    const allShops = await db.select().from(shops).orderBy(shops.id);
    return {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      fullName: userRow.fullName,
      username: userRow.username,
      role: 'manager',
      isActive: userRow.isActive,
      assignedShops: allShops,
    };
  }

  const assigned = await db
    .select({
      id: shops.id,
      name: shops.name,
      location: shops.location,
      isActive: shops.isActive,
    })
    .from(userShops)
    .innerJoin(shops, eq(userShops.shopId, shops.id))
    .where(eq(userShops.userId, userRow.id))
    .orderBy(shops.id);

  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    fullName: userRow.fullName,
    username: userRow.username,
    role: 'seller',
    isActive: userRow.isActive,
    assignedShops: assigned.filter((s) => s.isActive),
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token missing.' });
  }

  try {
    if (token.startsWith('st_seller.')) {
      const payload = verifySellerToken(token);
      if (!payload) {
        return res.status(401).json({ error: 'Invalid or expired session token.' });
      }
      const found = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
      const userRow = found[0];
      if (!userRow || !userRow.isActive) {
        return res.status(403).json({ error: 'Account is inactive or removed.' });
      }
      req.authUser = await loadUserWithShops(userRow);
      return next();
    }

    // Verify Firebase Google ID token
    const decoded = await adminAuth.verifyIdToken(token);
    const normalizedEmail = decoded.email ? decoded.email.toLowerCase() : null;
    const displayName = decoded.name || (normalizedEmail ? normalizedEmail.split('@')[0] : 'Manager');

    let found = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    let userRow = found[0];

    if (!userRow && normalizedEmail) {
      const byEmail = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .limit(1);
      if (byEmail[0]) {
        const updated = await db
          .update(users)
          .set({ uid: decoded.uid })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        userRow = updated[0];
      }
    }

    if (!userRow) {
      if (req.body?.restore === true) {
        return res.status(401).json({ error: 'Session reset. Please sign in.' });
      }

      // Check if any manager exists yet; first Google user becomes workspace manager
      const managers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'manager'))
        .limit(1);

      if (managers.length === 0) {
        const inserted = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            email: normalizedEmail,
            fullName: displayName,
            role: 'manager',
            isActive: true,
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: { email: normalizedEmail, fullName: displayName },
          })
          .returning();
        userRow = inserted[0];
        await ensureInitialBusinessData(userRow.id, userRow.fullName);
      } else {
        return res.status(403).json({
          error: 'Account not registered. Ask your ShopTrack manager to add your Google email in Employees.',
        });
      }
    } else if (userRow.role === 'manager') {
      await ensureInitialBusinessData(userRow.id, userRow.fullName);
    }

    if (!userRow.isActive) {
      return res.status(403).json({ error: 'This user account has been deactivated by the manager.' });
    }

    req.authUser = await loadUserWithShops(userRow);
    return next();
  } catch (error) {
    console.error('Authentication error:', error);
    return res.status(401).json({ error: 'Authentication failed. Please sign in again.' });
  }
};

export const requireManager = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.authUser.role !== 'manager') {
    return res.status(403).json({ error: 'Manager permission required.' });
  }
  return next();
};

export function canAccessShop(user: AuthenticatedUser, shopId: number): boolean {
  if (user.role === 'manager') return true;
  return user.assignedShops.some((s) => s.id === shopId);
}
