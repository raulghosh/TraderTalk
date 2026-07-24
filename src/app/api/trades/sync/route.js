/**
 * POST /api/trades/sync
 *
 * Pulls the latest TRADE transactions from Schwab and merges them into
 * the local data/trades.json store.  Call this on every app load (or
 * manually from the UI) to keep local history up to date.
 *
 * Query params (all optional):
 *   startDate — ISO date string; defaults to 1 year ago (or day after
 *               last sync if we already have data)
 *   endDate   — ISO date string; defaults to now
 */
import { NextResponse } from 'next/server';
import { schwabFetch } from '@/lib/schwabServer';
import { syncTrades, readTrades, clearTrades } from '@/lib/tradeStore';

export async function POST(req) {
    try {
        // Resolve account hash
        const accountsRes = await schwabFetch('/accounts/accountNumbers');
        if (!accountsRes || accountsRes.error) {
            return NextResponse.json({ error: 'Could not get account numbers' }, { status: 502 });
        }
        const accounts = Array.isArray(accountsRes) ? accountsRes : [accountsRes];
        const accountHash = accounts[0]?.hashValue;
        if (!accountHash) {
            return NextResponse.json({ error: 'No account hash found' }, { status: 502 });
        }

        // Support ?force=true to clear old broken data and re-fetch everything
        const { searchParams } = new URL(req.url, 'http://localhost');
        const forceResync = searchParams.get('force') === 'true';
        if (forceResync) {
            console.log('[sync] Force re-sync: clearing trade store');
            clearTrades();
        }

        // Determine date range
        const store = readTrades();
        const now = new Date();

        // If we already have trades, only fetch since the most recent trade we have
        // minus a 2-day overlap to catch any late-settling trades
        let startDate;
        if (store.lastSyncAt && store.trades.length > 0) {
            const lastSync = new Date(store.lastSyncAt);
            lastSync.setDate(lastSync.getDate() - 2);
            startDate = lastSync.toISOString();
        } else {
            // First sync: go back 1 year
            const oneYearAgo = new Date(now);
            oneYearAgo.setFullYear(now.getFullYear() - 1);
            startDate = oneYearAgo.toISOString();
        }

        if (searchParams.get('startDate')) startDate = searchParams.get('startDate');
        const endDate = searchParams.get('endDate') || now.toISOString();

        const params = new URLSearchParams({
            startDate,
            endDate,
            types: 'TRADE',
        });

        const data = await schwabFetch(
            `/accounts/${encodeURIComponent(accountHash)}/transactions?${params.toString()}`
        );

        if (!Array.isArray(data)) {
            console.error('[sync] Unexpected response from Schwab:', data);
            return NextResponse.json({ error: 'Unexpected response', detail: data }, { status: 502 });
        }

        const result = syncTrades(data, accountHash);
        return NextResponse.json({
            ok: true,
            added: result.added,
            total: result.total,
            syncedFrom: startDate,
            syncedTo: endDate,
        });
    } catch (err) {
        console.error('[POST /api/trades/sync]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function GET() {
    // Convenience: GET also triggers a sync (useful for quick checks)
    return POST(new Request('http://localhost/api/trades/sync'));
}
