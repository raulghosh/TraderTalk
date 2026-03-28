/**
 * auth.js — Session management (server-side only)
 *
 * Sessions are stored in an httpOnly encrypted cookie.
 * Credentials are hardcoded (admin/admin) as a placeholder.
 */

import { cookies } from 'next/headers';
import { encryptForStorage, decryptFromStorage } from './crypto';

const SESSION_COOKIE = 'plasma_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// ── Credentials (placeholder — replace with DB in production) ────────────

const USERS = {
    admin: 'admin',
};

export function validateCredentials(username, password) {
    return !!username && USERS[username] === password;
}

// ── Session helpers ────────────────────────────────────────────────────────

export async function createSession(username) {
    const session = {
        username,
        loggedInAt: new Date().toISOString(),
        expiresAt:  new Date(Date.now() + SESSION_TTL_MS).toISOString(),
    };
    const encrypted = encryptForStorage(JSON.stringify(session));
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, encrypted, {
        httpOnly: true,
        secure:   process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge:   SESSION_TTL_MS / 1000,
        path:     '/',
    });
    return session;
}

export async function getSession() {
    try {
        const cookieStore = await cookies();
        const cookie = cookieStore.get(SESSION_COOKIE);
        if (!cookie?.value) return null;

        const decrypted = decryptFromStorage(cookie.value);
        if (!decrypted) return null;

        const session = JSON.parse(decrypted);
        if (new Date(session.expiresAt) < new Date()) return null;
        return session;
    } catch {
        return null;
    }
}

export async function clearSession() {
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, '', { maxAge: 0, path: '/' });
}
