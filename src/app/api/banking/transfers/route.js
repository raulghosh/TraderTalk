import { NextResponse } from 'next/server';
import { getTransfers, createTransfer } from '@/lib/bankStore';

export async function GET() {
    return NextResponse.json(getTransfers());
}

export async function POST(request) {
    const data = await request.json();
    if (!data.amount || data.amount <= 0) {
        return NextResponse.json({ error: 'A positive amount is required' }, { status: 400 });
    }
    const transfer = createTransfer(data);
    return NextResponse.json(transfer, { status: 201 });
}
