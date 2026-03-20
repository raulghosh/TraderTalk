/**
 * GET /api/fear-greed/crypto
 *
 * Server-side proxy for the Alternative.me Crypto Fear & Greed Index.
 * Free, no auth, updates once daily.
 * Source: https://alternative.me/crypto/fear-and-greed-index/
 */

import { NextResponse } from 'next/server';
import { fearGreedLabel, fearGreedColor } from '@/lib/fearGreed';

const ALT_URL = 'https://api.alternative.me/fng/?limit=5&format=json';

// 30-min module cache — index updates once daily
let _cache = null;
let _cacheTs = 0;
const TTL = 30 * 60 * 1000;

export async function GET() {
    if (_cache && Date.now() - _cacheTs < TTL) {
        return NextResponse.json(_cache);
    }

    try {
        const res = await fetch(ALT_URL, {
            headers: { 'Accept': 'application/json' },
        });
        if (!res.ok) throw new Error(`Alternative.me ${res.status}`);

        const data = await res.json();
        const latest = data?.data?.[0];
        if (!latest) throw new Error('Unexpected Alternative.me response');

        const score = parseInt(latest.value, 10);

        // Build historical snapshot pills from the last 4 readings
        const history = (data.data || []).slice(1, 5);
        const components = history.map((h, i) => {
            const s = parseInt(h.value, 10);
            const labels = ['Yesterday', '2 Days Ago', '3 Days Ago', '4 Days Ago'];
            return { name: labels[i] || `${i + 1}d Ago`, score: s, value: s };
        });

        const result = {
            score,
            label:              fearGreedLabel(score),
            color:              fearGreedColor(score),
            source:             'Alternative.me',
            market:             'Crypto',
            timestamp:          new Date(parseInt(latest.timestamp, 10) * 1000).toISOString(),
            timeUntilUpdate:    latest.time_until_update || null,
            components,
            availableComponents: components.length,
        };

        _cache   = result;
        _cacheTs = Date.now();
        return NextResponse.json(result);
    } catch (err) {
        console.error('[Fear&Greed/Crypto]', err.message);
        if (_cache) return NextResponse.json({ ..._cache, stale: true });
        return NextResponse.json({ error: err.message }, { status: 502 });
    }
}
