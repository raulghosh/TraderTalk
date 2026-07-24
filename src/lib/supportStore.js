/**
 * supportStore.js — server-side persistent store for support tickets and chat logs.
 *
 * Follows the tradeStore.js pattern (readJson/writeJson, DATA_DIR, ensureDir).
 * Two JSON files:
 *   - data/support-tickets.json — { tickets: [...] }
 *   - data/support-log.json    — { sessions: [...] }
 */

import fs   from 'fs';
import path from 'path';

const DATA_DIR       = path.join(process.cwd(), 'data');
const TICKETS_FILE   = path.join(DATA_DIR, 'support-tickets.json');
const LOG_FILE       = path.join(DATA_DIR, 'support-log.json');

function ensureDir() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(file, fallback) {
    try {
        if (!fs.existsSync(file)) return fallback;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch { return fallback; }
}

function writeJson(file, data) {
    ensureDir();
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

// ── Tickets ───────────────────────────────────────────────────────────────

export function getTickets() {
    return readJson(TICKETS_FILE, { tickets: [] }).tickets;
}

export function getTicketById(id) {
    const tickets = getTickets();
    return tickets.find(t => t.id === id) || null;
}

export function createTicket({ subject, description, category = 'other', priority = 'medium', chatTranscript = null }) {
    const data = readJson(TICKETS_FILE, { tickets: [] });
    const now = new Date().toISOString();
    const ticket = {
        id: `ticket-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        subject,
        description,
        category,       // 'account' | 'trading' | 'technical' | 'billing' | 'other'
        priority,       // 'low' | 'medium' | 'high' | 'critical'
        status: 'open', // 'open' | 'in-progress' | 'resolved' | 'escalated'
        chatTranscript,
        createdAt: now,
        updatedAt: now,
        resolvedAt: null,
    };
    data.tickets.push(ticket);
    writeJson(TICKETS_FILE, data);
    return ticket;
}

export function updateTicketStatus(id, status) {
    const data = readJson(TICKETS_FILE, { tickets: [] });
    const ticket = data.tickets.find(t => t.id === id);
    if (!ticket) return null;

    ticket.status = status;
    ticket.updatedAt = new Date().toISOString();
    if (status === 'resolved') ticket.resolvedAt = new Date().toISOString();
    writeJson(TICKETS_FILE, data);
    return ticket;
}

// ── Support Chat Logs ─────────────────────────────────────────────────────

export function getSupportLogs() {
    return readJson(LOG_FILE, { sessions: [] }).sessions;
}

export function appendSupportLog(sessionId, { type = 'chat', messages = [], resolved = false, escalated = false } = {}) {
    const data = readJson(LOG_FILE, { sessions: [] });

    // Find existing session or create new
    let session = data.sessions.find(s => s.sessionId === sessionId);
    if (session) {
        session.messages.push(...messages);
        session.resolved = resolved;
        session.escalated = escalated;
        session.updatedAt = new Date().toISOString();
    } else {
        session = {
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            sessionId,
            timestamp: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            type,
            messages,
            resolved,
            escalated,
        };
        data.sessions.push(session);
    }

    // Cap at 500 sessions to prevent unbounded growth
    if (data.sessions.length > 500) {
        data.sessions = data.sessions.slice(-500);
    }

    writeJson(LOG_FILE, data);
    return session;
}
