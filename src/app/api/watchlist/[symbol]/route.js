import { NextResponse } from 'next/server';
import { removeFromWatchlist } from '@/lib/watchlistStore';

export async function DELETE(request, { params }) {
    try {
        const result = removeFromWatchlist(params.symbol);
        return NextResponse.json(result);
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
