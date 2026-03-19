/**
 * GET  /api/strategies        — list all strategies
 * POST /api/strategies        — create a new strategy
 */
import { NextResponse } from 'next/server';
import { getStrategies, upsertStrategy } from '@/lib/tradeStore';

export async function GET(req) {
    try {
        const { searchParams } = new URL(req.url, 'http://localhost');
        const opts = {};
        if (searchParams.get('status')) opts.status = searchParams.get('status');
        const strategies = getStrategies(opts);
        return NextResponse.json({ strategies });
    } catch (err) {
        console.error('[GET /api/strategies]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function POST(req) {
    try {
        const body = await req.json();
        if (!body.name) {
            return NextResponse.json({ error: 'name is required' }, { status: 400 });
        }
        const strategy = upsertStrategy(body);
        return NextResponse.json({ strategy }, { status: 201 });
    } catch (err) {
        console.error('[POST /api/strategies]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
