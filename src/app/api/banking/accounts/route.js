import { NextResponse } from 'next/server';
import { getAccounts, addAccount, removeAccount } from '@/lib/bankStore';

export async function GET() {
    return NextResponse.json(getAccounts());
}

export async function POST(request) {
    const data = await request.json();
    const { bankName, routingNumber, accountNumber } = data;
    if (!bankName || !routingNumber || !accountNumber) {
        return NextResponse.json(
            { error: 'bankName, routingNumber, and accountNumber are required' },
            { status: 400 }
        );
    }
    const account = addAccount(data);
    return NextResponse.json(account, { status: 201 });
}

export async function DELETE(request) {
    const { id } = await request.json();
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
    removeAccount(id);
    return NextResponse.json({ success: true });
}
