/**
 * GET /api/alerts/economic-events
 *
 * Returns today's tier-1 economic events with countdown timers.
 * Polled by AlertProvider to fire proactive toast notifications
 * at 30-min, 15-min, and 5-min thresholds.
 */

import { NextResponse } from 'next/server';
import { enrichEventCalendar, enrichTimestamp } from '@/lib/metadataEnricher';

// Event release times in minutes from midnight ET
const EVENT_MINUTES = {
    FOMC: 14 * 60,           // 2:00 PM ET
    CPI:  8 * 60 + 30,       // 8:30 AM ET
    NFP:  8 * 60 + 30,       // 8:30 AM ET
    PCE:  8 * 60 + 30,       // 8:30 AM ET
};

function nowMinutesET() {
    const now = new Date();
    // Convert to Eastern Time
    const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }));
    return et.getHours() * 60 + et.getMinutes();
}

export async function GET() {
    const today   = new Date().toISOString().split('T')[0];
    const cal     = enrichEventCalendar(today);
    const ts      = enrichTimestamp(today);
    const nowMins = nowMinutesET();

    const upcoming = [];

    // Check each macro event
    for (const [event, eventMin] of Object.entries(EVENT_MINUTES)) {
        const isToday = event === 'FOMC' ? cal.isFomcDay
            : event === 'CPI'  ? cal.isCpiDay
            : event === 'NFP'  ? cal.isNfpDay
            : event === 'PCE'  ? cal.isPceDay
            : false;

        if (!isToday) continue;

        const minutesUntil = eventMin - nowMins;

        // Only include events that haven't happened yet or happened within last 5 min
        if (minutesUntil >= -5) {
            const timeStr = `${String(Math.floor(eventMin / 60)).padStart(2, '0')}:${String(eventMin % 60).padStart(2, '0')} ET`;
            upcoming.push({
                event,
                name: event === 'FOMC' ? 'FOMC Rate Decision'
                    : event === 'CPI'  ? 'CPI Report'
                    : event === 'NFP'  ? 'Non-Farm Payrolls'
                    : 'PCE Price Index',
                time: timeStr,
                minutesUntil,
                tier: 1,
                // Which alert thresholds this qualifies for
                alert30: minutesUntil <= 30 && minutesUntil > 15,
                alert15: minutesUntil <= 15 && minutesUntil > 5,
                alert5:  minutesUntil <= 5  && minutesUntil > 0,
                happening: minutesUntil <= 0,
            });
        }
    }

    // Options expirations (fire at market open 9:30 = 570 min)
    if (ts.isMonthlyOpex && nowMins >= 570 && nowMins <= 575) {
        upcoming.push({
            event: 'MONTHLY_OPEX',
            name: 'Monthly Options Expiration',
            time: 'Market Close',
            minutesUntil: 16 * 60 - nowMins, // minutes until 4pm
            tier: 2,
            alert30: false, alert15: false, alert5: false,
            happening: true,
        });
    }

    if (ts.isVixExpiry && nowMins >= 480 && nowMins <= 485) {
        upcoming.push({
            event: 'VIX_EXPIRY',
            name: 'VIX Futures Settlement',
            time: '08:00 ET',
            minutesUntil: 0,
            tier: 2,
            alert30: false, alert15: false, alert5: false,
            happening: true,
        });
    }

    return NextResponse.json({
        date: today,
        events: upcoming,
        hasActiveAlerts: upcoming.some(e => e.alert30 || e.alert15 || e.alert5 || e.happening),
    });
}
