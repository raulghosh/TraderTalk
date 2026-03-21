import { NextResponse } from 'next/server';
import { getCredentialsMasked, setCredential, deleteCredential } from '@/lib/credentialStore';

export async function GET() {
    return NextResponse.json(getCredentialsMasked());
}

export async function PUT(request) {
    const { category, provider, field, value } = await request.json();
    if (!category || !provider || !field || !value) {
        return NextResponse.json(
            { error: 'category, provider, field, and value are required' },
            { status: 400 }
        );
    }
    setCredential(category, provider, field, value);
    return NextResponse.json({ success: true });
}

export async function DELETE(request) {
    const { category, provider } = await request.json();
    if (!category || !provider) {
        return NextResponse.json({ error: 'category and provider are required' }, { status: 400 });
    }
    deleteCredential(category, provider);
    return NextResponse.json({ success: true });
}
