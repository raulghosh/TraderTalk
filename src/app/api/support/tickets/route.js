/**
 * /api/support/tickets
 *
 * GET  → list all tickets
 * POST → create a new ticket
 */

import { NextResponse } from 'next/server';
import { getTickets, createTicket } from '@/lib/supportStore';

export async function GET() {
    try {
        const tickets = getTickets();
        return NextResponse.json({ tickets });
    } catch (err) {
        console.error('[Support Tickets GET]', err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        const body = await request.json();
        const { subject, description, category, priority, chatTranscript } = body;

        if (!subject || !description) {
            return NextResponse.json(
                { error: 'subject and description are required' },
                { status: 400 }
            );
        }

        const ticket = createTicket({ subject, description, category, priority, chatTranscript });
        return NextResponse.json({ ticket }, { status: 201 });
    } catch (err) {
        console.error('[Support Tickets POST]', err.message);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
