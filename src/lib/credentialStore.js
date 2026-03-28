/**
 * credentialStore.js — Encrypted API key storage
 *
 * Stores broker and LLM API keys encrypted with AES-256-GCM.
 * GET endpoints return masked versions (sk-****...4f8a).
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { encryptForStorage, decryptFromStorage, maskKey } from './crypto';

const CREDS_FILE = join(process.cwd(), 'data', 'credentials.json');

function readRaw() {
    try {
        if (!existsSync(CREDS_FILE)) return { brokerKeys: {}, llmKeys: {} };
        return JSON.parse(readFileSync(CREDS_FILE, 'utf8'));
    } catch {
        return { brokerKeys: {}, llmKeys: {} };
    }
}

function writeRaw(data) {
    writeFileSync(CREDS_FILE, JSON.stringify(data, null, 2));
}

/** Returns all credentials with values masked for safe client display */
export function getCredentialsMasked() {
    const raw = readRaw();
    const result = { brokerKeys: {}, llmKeys: {} };

    for (const [broker, fields] of Object.entries(raw.brokerKeys || {})) {
        result.brokerKeys[broker] = {};
        for (const [field, val] of Object.entries(fields)) {
            result.brokerKeys[broker][field] = maskKey(val);
        }
    }

    for (const [provider, fields] of Object.entries(raw.llmKeys || {})) {
        result.llmKeys[provider] = {};
        for (const [field, val] of Object.entries(fields)) {
            // 'enabled' is a boolean flag, not a secret
            result.llmKeys[provider][field] = field === 'enabled' ? val : maskKey(val);
        }
    }

    return result;
}

/** Which LLM providers have any key configured (stored OR env var) */
export function getConfiguredLLMProviders() {
    const raw = readRaw();
    const configured = new Set();

    for (const provider of Object.keys(raw.llmKeys || {})) {
        if (raw.llmKeys[provider]?.apiKey) configured.add(provider);
    }

    const ENV_KEYS = {
        gemini:    process.env.GEMINI_API_KEY,
        openai:    process.env.OPENAI_API_KEY,
        anthropic: process.env.ANTHROPIC_API_KEY,
    };
    for (const [p, k] of Object.entries(ENV_KEYS)) {
        if (k && k !== 'your_gemini_api_key_here') configured.add(p);
    }

    return [...configured];
}

/** Encrypt and store a single credential field */
export function setCredential(category, provider, fieldName, value) {
    const raw = readRaw();
    if (!raw[category]) raw[category] = {};
    if (!raw[category][provider]) raw[category][provider] = {};
    raw[category][provider][fieldName] = encryptForStorage(String(value));
    writeRaw(raw);
}

/** Remove all credentials for a provider */
export function deleteCredential(category, provider) {
    const raw = readRaw();
    if (raw[category]?.[provider]) {
        delete raw[category][provider];
        writeRaw(raw);
    }
}

/** Decrypt and return a single credential field value (or null) */
export function getDecryptedKey(category, provider, field) {
    const raw = readRaw();
    const encrypted = raw[category]?.[provider]?.[field];
    if (!encrypted) return null;
    return decryptFromStorage(encrypted);
}

/**
 * Get the best available API key for an LLM provider:
 * 1. User-stored encrypted key (credential store)
 * 2. Environment variable
 */
export function getLLMApiKey(provider) {
    const stored = getDecryptedKey('llmKeys', provider, 'apiKey');
    if (stored) return stored;

    const envMap = {
        gemini:    process.env.GEMINI_API_KEY,
        openai:    process.env.OPENAI_API_KEY,
        anthropic: process.env.ANTHROPIC_API_KEY,
    };
    const envKey = envMap[provider];
    return (envKey && envKey !== 'your_gemini_api_key_here') ? envKey : null;
}
