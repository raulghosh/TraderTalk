/**
 * /api/support/tickets/[id]
 *
 * GET   → single ticket by ID
 * PATCH → update ticket status
 */

import { NextResponse } from 'next/server';
import { getTicketById, updateTicketStatus } from '@/lib/supportStore';

export async function GET(_request, { params }) {
    const { id } = await params;
    try {
        const ticket = getTicketById(id);
        if (!ticket) {
            return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
        }
        return NextResponse.json({ ticket });
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

export async function PATCH(request, { params }) {
    const { id } = await params;
    try {
        const body = await request.json();
        const { status } = body;

        const validStatuses = ['open', 'in-progress', 'resolved', 'escalated'];
        if (!status || !validStatuses.includes(status)) {
            return NextResponse.json(
                { error: `status must be one of: ${validStatuses.join(', ')}` },
                { status: 400 }
            );
        }

        const ticket = updateTicketStatus(id, status);
        if (!ticket) {
            return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
        }
        return NextResponse.json({ ticket });
    } catch (err) {
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
