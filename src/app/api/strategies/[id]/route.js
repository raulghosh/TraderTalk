/**
 * PUT    /api/strategies/[id]   — update a strategy
 * DELETE /api/strategies/[id]   — delete a strategy
 */
import { NextResponse } from 'next/server';
import { upsertStrategy, deleteStrategy } from '@/lib/tradeStore';

export async function PUT(req, { params }) {
    try {
        const { id } = await params;
        const body = await req.json();
        const strategy = upsertStrategy({ ...body, id });
        return NextResponse.json({ strategy });
    } catch (err) {
        console.error('[PUT /api/strategies/[id]]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function DELETE(req, { params }) {
    try {
        const { id } = await params;
        const ok = deleteStrategy(id);
        if (!ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
        return NextResponse.json({ ok: true });
    } catch (err) {
        console.error('[DELETE /api/strategies/[id]]', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
