import { NextResponse } from 'next/server';
import { readProfile, updateProfile } from '@/lib/profileStore';

export async function GET() {
    return NextResponse.json(readProfile());
}

export async function PUT(request) {
    const data = await request.json();
    // Strip non-updatable fields
    const { createdAt, username, ...allowed } = data;
    const updated = updateProfile(allowed);
    return NextResponse.json(updated);
}
