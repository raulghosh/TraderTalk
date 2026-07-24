/**
 * GET /api/schwab/debug
 * Returns raw Schwab API responses to help diagnose connection issues.
 * Remove or protect this endpoint before deploying to production.
 */
import { NextResponse } from 'next/server';
import { getTokens, schwabFetch } from '@/lib/schwabServer';

export async function GET() {
    const result = {};

    // 1. Check if tokens exist
    const tokens = await getTokens();
    result.hasTokens = !!tokens;
    result.tokenFields = tokens ? Object.keys(tokens) : [];
    result.accessTokenPreview = tokens?.accessToken
        ? tokens.accessToken.substring(0, 20) + '...'
        : null;

    if (!tokens) {
        return NextResponse.json({ ...result, error: 'No tokens found — not authenticated' });
    }

    // 2. Fetch account numbers
    try {
        const accountNumbers = await schwabFetch('/accounts/accountNumbers');
        result.accountNumbers = accountNumbers;
    } catch (e) {
        result.accountNumbersError = e.message;
    }

    // 3. Fetch accounts with positions
    try {
        const accounts = await schwabFetch('/accounts?fields=positions');
        result.accountCount = Array.isArray(accounts) ? accounts.length : 'not an array';
        result.accountTypes = Array.isArray(accounts)
            ? accounts.map(a => ({
                type: a.securitiesAccount?.type,
                accountNumber: a.securitiesAccount?.accountNumber,
                positionCount: (a.securitiesAccount?.positions || []).length,
                balanceKeys: Object.keys(a.securitiesAccount?.currentBalances || {}),
            }))
            : accounts;
    } catch (e) {
        result.accountsError = e.message;
    }

    // 4. Fetch a single raw transaction to inspect field names
    try {
        const numbersData = await schwabFetch('/accounts/accountNumbers');
        const hash = numbersData?.[0]?.hashValue;
        if (hash) {
            const startDate = new Date(Date.now() - 60 * 86400000).toISOString();
            const endDate   = new Date().toISOString();
            const txns = await schwabFetch(
                `/accounts/${encodeURIComponent(hash)}/transactions?startDate=${startDate}&endDate=${endDate}&types=TRADE`
            );
            if (Array.isArray(txns) && txns.length > 0) {
                result.rawTransactionSample = txns[0];
                result.rawTransactionKeys   = Object.keys(txns[0]);
                const items = txns[0].transferItems || [];
                if (items.length > 0) {
                    result.transferItemKeys = Object.keys(items[0]);
                    result.transferItemSample = items[0];
                }
            }
        }
    } catch (e) {
        result.rawTransactionError = e.message;
    }

    return NextResponse.json(result, { status: 200 });
}
