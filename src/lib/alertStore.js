/**
 * alertStore.js — Price & condition alerts
 *
 * Alerts are evaluated by /api/alerts/check (polled every 30s by AlertProvider).
 * Notification channels: 'popup' (in-app toast), 'email' (placeholder), 'sms' (placeholder).
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import crypto from 'crypto';

const ALERTS_FILE = join(process.cwd(), 'data', 'alerts.json');

function readRaw() {
    try {
        if (!existsSync(ALERTS_FILE)) return { alerts: [] };
        return JSON.parse(readFileSync(ALERTS_FILE, 'utf8'));
    } catch {
        return { alerts: [] };
    }
}

function writeRaw(data) {
    writeFileSync(ALERTS_FILE, JSON.stringify(data, null, 2));
}

export function getAlerts() {
    return readRaw().alerts;
}

export function getActiveAlerts() {
    return readRaw().alerts.filter(a => a.status === 'active');
}

export function createAlert(data) {
    const raw = readRaw();
    const alert = {
        id:           `alert-${crypto.randomUUID()}`,
        type:         data.type        || 'price',
        symbol:       data.symbol?.toUpperCase().trim(),
        condition:    data.condition   || 'above',
        targetPrice:  data.targetPrice != null ? Number(data.targetPrice) : null,
        expression:   data.expression  || null,
        message:      data.message     || null,
        channels:     data.channels    || ['popup'],
        status:       'active',
        createdFrom:  data.createdFrom || 'manual',
        createdAt:    new Date().toISOString(),
        triggeredAt:  null,
        triggeredPrice: null,
    };
    raw.alerts.push(alert);
    writeRaw(raw);
    return alert;
}

export function updateAlert(id, updates) {
    const raw = readRaw();
    const idx = raw.alerts.findIndex(a => a.id === id);
    if (idx === -1) return null;
    raw.alerts[idx] = { ...raw.alerts[idx], ...updates };
    writeRaw(raw);
    return raw.alerts[idx];
}

export function deleteAlert(id) {
    const raw = readRaw();
    raw.alerts = raw.alerts.filter(a => a.id !== id);
    writeRaw(raw);
}

/**
 * Evaluate active alerts against a price map { SYMBOL: currentPrice }.
 * Mutates triggered alerts to status='triggered' and saves.
 * Returns the list of newly triggered alerts.
 */
export function checkAlerts(prices) {
    const raw = readRaw();
    const triggered = [];

    for (const alert of raw.alerts) {
        if (alert.status !== 'active') continue;
        const price = prices[alert.symbol];
        if (price == null) continue;

        let isTriggered = false;
        if (alert.type === 'price' && alert.targetPrice != null) {
            if (alert.condition === 'above' && price >= alert.targetPrice) isTriggered = true;
            if (alert.condition === 'below' && price <= alert.targetPrice) isTriggered = true;
        }

        if (isTriggered) {
            alert.status         = 'triggered';
            alert.triggeredAt    = new Date().toISOString();
            alert.triggeredPrice = price;
            triggered.push(alert);
        }
    }

    if (triggered.length > 0) writeRaw(raw);
    return triggered;
}
