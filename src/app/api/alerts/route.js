import { NextResponse } from 'next/server';
import { getAlerts, createAlert, updateAlert, deleteAlert } from '@/lib/alertStore';

export async function GET() {
    return NextResponse.json(getAlerts());
}

export async function POST(request) {
    const data = await request.json();
    if (!data.symbol) {
        return NextResponse.json({ error: 'symbol is required' }, { status: 400 });
    }
    const alert = createAlert(data);
    return NextResponse.json(alert, { status: 201 });
}

export async function PUT(request) {
    const { id, ...updates } = await request.json();
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
    const alert = updateAlert(id, updates);
    if (!alert) return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
    return NextResponse.json(alert);
}

export async function DELETE(request) {
    const { id } = await request.json();
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
    deleteAlert(id);
    return NextResponse.json({ success: true });
}
