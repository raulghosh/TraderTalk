import { NextResponse } from 'next/server';
import { buildFullContext } from '@/lib/contextBuilder';

export async function GET() {
    try {
        const ctx = await buildFullContext();
        return NextResponse.json(ctx);
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
