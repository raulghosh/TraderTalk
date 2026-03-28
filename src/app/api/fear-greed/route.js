/**
 * GET /api/fear-greed
 *
 * Server-side proxy to CNN's Fear & Greed Index API.
 * Fetching server-side avoids CORS issues.
 *
 * CNN endpoint: https://production.dataviz.cnn.io/index/fearandgreed/graphdata
 *
 * Response shape:
 * {
 *   score: number (0–100),
 *   label: string,
 *   color: string,
 *   source: 'CNN',
 *   timestamp: string,
 *   previousClose: number,
 *   previous1Week: number,
 *   previous1Month: number,
 *   previous1Year: number,
 *   components: [{ name, score, value }],
 *   availableComponents: number,
 * }
 */

/**
 * GET /api/fear-greed
 * Public proxy — delegates to the shared fetchCnnFearGreed() in fearGreed.js.
 * Useful for direct client-side polling or external tooling.
 */

import { NextResponse } from 'next/server';
import { fetchCnnFearGreed } from '@/lib/fearGreed';

export async function GET() {
    const data = await fetchCnnFearGreed();
    if (!data) {
        return NextResponse.json({ error: 'CNN Fear & Greed unavailable' }, { status: 502 });
    }
    return NextResponse.json(data);
}
