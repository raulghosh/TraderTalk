/**
 * crypto.js — Shared AES-256-GCM encryption utilities
 * Used by: auth (session cookies), credentialStore, bankStore
 */

import crypto from 'crypto';

const ENCRYPTION_ALGO = 'aes-256-gcm';

export function deriveKey(secret, salt = 'plasma-app-salt') {
    return crypto.scryptSync(secret, salt, 32);
}

function getAppKey() {
    const secret = process.env.APP_SECRET ||
                   process.env.SCHWAB_APP_SECRET ||
                   'fallback-dev-key-32chars-long!!';
    return deriveKey(secret, 'plasma-app-salt');
}

/** Encrypt arbitrary text with a given key buffer */
export function encrypt(text, key) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ENCRYPTION_ALGO, key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');
    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/** Decrypt a string produced by encrypt(); returns null on failure */
export function decrypt(encryptedText, key) {
    try {
        const [ivHex, authTagHex, encrypted] = encryptedText.split(':');
        const iv      = Buffer.from(ivHex, 'hex');
        const authTag = Buffer.from(authTagHex, 'hex');
        const decipher = crypto.createDecipheriv(ENCRYPTION_ALGO, key, iv);
        decipher.setAuthTag(authTag);
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted    += decipher.final('utf8');
        return decrypted;
    } catch {
        return null;
    }
}

/** Encrypt using the app-level derived key (no key arg needed) */
export function encryptForStorage(text) {
    return encrypt(text, getAppKey());
}

/** Decrypt using the app-level derived key */
export function decryptFromStorage(encryptedText) {
    return decrypt(encryptedText, getAppKey());
}

/** Mask an API key for display: first 4 + **** + last 4 */
export function maskKey(key) {
    if (!key || key.length < 10) return '****';
    return `${key.slice(0, 4)}****${key.slice(-4)}`;
}
