import { NextResponse } from 'next/server';
import { validateCredentials, createSession } from '@/lib/auth';

export async function POST(request) {
    const { username, password } = await request.json();

    if (!username || !password) {
        return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
    }

    if (!validateCredentials(username, password)) {
        return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
    }

    const session = await createSession(username);
    return NextResponse.json({ success: true, user: { username: session.username } });
}
