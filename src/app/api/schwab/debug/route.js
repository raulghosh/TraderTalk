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

    return NextResponse.json(result, { status: 200 });
}
