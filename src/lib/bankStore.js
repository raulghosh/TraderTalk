/**
 * bankStore.js — Bank account & transfer storage
 *
 * All sensitive fields (account/routing numbers) are encrypted at rest.
 * Returns masked versions (****1234) to callers.
 *
 * NOTE: This is a mock/placeholder implementation.
 * Real ACH transfers require regulatory compliance + broker ACH API.
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { encryptForStorage, decryptFromStorage } from './crypto';
import crypto from 'crypto';

const BANK_FILE = join(process.cwd(), 'data', 'bank-accounts.json');

function readRaw() {
    try {
        if (!existsSync(BANK_FILE)) return { accounts: [], transfers: [] };
        return JSON.parse(readFileSync(BANK_FILE, 'utf8'));
    } catch {
        return { accounts: [], transfers: [] };
    }
}

function writeRaw(data) {
    writeFileSync(BANK_FILE, JSON.stringify(data, null, 2));
}

function maskNumber(num) {
    if (!num || num.length < 4) return '****';
    return `****${num.slice(-4)}`;
}

function maskAccount(acc) {
    const decryptedAcct    = decryptFromStorage(acc.accountNumber) || '';
    const decryptedRouting = decryptFromStorage(acc.routingNumber)  || '';
    return {
        ...acc,
        accountNumber: maskNumber(decryptedAcct),
        routingNumber: maskNumber(decryptedRouting),
    };
}

export function getAccounts() {
    return readRaw().accounts.map(maskAccount);
}

export function addAccount(data) {
    const raw = readRaw();
    const newAcc = {
        id:              `ba-${crypto.randomUUID()}`,
        nickname:        data.nickname || data.bankName,
        bankName:        data.bankName,
        accountType:     data.accountType || 'checking',
        routingNumber:   encryptForStorage(data.routingNumber),
        accountNumber:   encryptForStorage(data.accountNumber),
        linkedBrokerage: data.linkedBrokerage || 'schwab',
        verified:        false,
        createdAt:       new Date().toISOString(),
    };
    raw.accounts.push(newAcc);
    writeRaw(raw);
    return maskAccount(newAcc);
}

export function removeAccount(id) {
    const raw = readRaw();
    raw.accounts = raw.accounts.filter(a => a.id !== id);
    writeRaw(raw);
}

export function getTransfers() {
    return readRaw().transfers.sort(
        (a, b) => new Date(b.initiatedAt) - new Date(a.initiatedAt)
    );
}

export function createTransfer(data) {
    const raw = readRaw();
    const transfer = {
        id:            `tx-${crypto.randomUUID()}`,
        type:          data.type || 'deposit',
        fromAccountId: data.fromAccountId,
        toAccountId:   data.toAccountId,
        amount:        Number(data.amount),
        status:        'completed',   // mock: immediately complete
        initiatedAt:   new Date().toISOString(),
        completedAt:   new Date().toISOString(),
        note:          data.note || '',
    };
    raw.transfers.push(transfer);
    writeRaw(raw);
    return transfer;
}
