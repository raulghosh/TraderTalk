/**
 * POST /api/strategies/auto-detect
 *
 * Analyses locally stored trades and returns suggested strategy groupings
 * based on timestamp proximity and leg pattern recognition.
 * Does NOT save anything — the client decides which suggestions to confirm.
 *
 * POST body (all optional):
 *   confirm: true  — if present, saves ALL suggestions immediately
 *   ids: [...]     — if present with confirm, only confirm these suggestion IDs
 */
import { NextResponse } from 'next/server';
import { autoDetectStrategies, upsertStrategy, addTradeToStrategy } from '@/lib/tradeStore';

export async function POST(req) {
    try {
        const body = await req.json().catch(() => ({}));
        const suggestions = autoDetectStrategies();

        if (body.confirm) {
            const toConfirm = body.ids?.length
                ? suggestions.filter(s => body.ids.includes(s.id))
                : suggestions;

            const saved = [];
            for (const s of toConfirm) {
                const strategy = upsertStrategy({ ...s, confirmedByUser: true });
                for (const tid of [...(s.openTradeIds || []), ...(s.closeTradeIds || [])]) {
                    addTradeToStrategy(tid, strategy.id);
                }
                saved.push(strategy);
            }
            return NextResponse.json({ saved, count: saved.length });
        }

        return NextResponse.json({ suggestions, count: suggestions.length });
    } catch (err) {
        console.error('[POST /api/strategies/auto-detect]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
