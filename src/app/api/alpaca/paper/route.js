/**
 * /api/alpaca/paper — Paper Trading REST API
 *
 * GET  ?action=account                    → paper account summary
 * GET  ?action=positions                  → open paper positions
 * GET  ?action=orders[&status=open]       → orders (open/closed/all)
 * POST { action: 'submit', order: {...} } → place a paper order
 * POST { action: 'cancel', orderId }      → cancel a specific order
 * POST { action: 'cancel_all' }           → cancel all open orders
 * POST { action: 'close', symbol }        → close a position (market order)
 *
 * Order structure for 'submit':
 * {
 *   symbol:         string   e.g. "SPY"
 *   qty:            number   e.g. 10
 *   side:           "buy" | "sell"
 *   type:           "market" | "limit" | "stop" | "stop_limit"
 *   time_in_force:  "day" | "gtc" | "ioc" | "fok"
 *   limit_price?:   number
 *   stop_price?:    number
 *   client_order_id?: string
 * }
 */

import { NextResponse } from 'next/server';
import {
    getPaperAccount,
    getPaperPositions,
    getPaperOrders,
    submitPaperOrder,
    cancelPaperOrder,
    cancelAllPaperOrders,
    closePaperPosition,
} from '@/lib/alpacaServer';

export async function GET(request) {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action') || 'account';

    try {
        if (action === 'account') {
            const acct = await getPaperAccount();
            return NextResponse.json({
                equity:           parseFloat(acct.equity)          || 0,
                cash:             parseFloat(acct.cash)            || 0,
                buyingPower:      parseFloat(acct.buying_power)    || 0,
                portfolioValue:   parseFloat(acct.portfolio_value) || 0,
                daytradeCount:    acct.daytrade_count              || 0,
                patternDayTrader: acct.pattern_day_trader          || false,
                status:           acct.status,
                currency:         acct.currency || 'USD',
            });
        }

        if (action === 'positions') {
            const positions = await getPaperPositions();
            return NextResponse.json(
                positions.map(p => ({
                    symbol:          p.symbol,
                    qty:             parseFloat(p.qty)               || 0,
                    side:            p.side,
                    avgEntryPrice:   parseFloat(p.avg_entry_price)   || 0,
                    currentPrice:    parseFloat(p.current_price)     || 0,
                    marketValue:     parseFloat(p.market_value)      || 0,
                    unrealizedPl:    parseFloat(p.unrealized_pl)     || 0,
                    unrealizedPlPct: parseFloat(p.unrealized_plpc) * 100 || 0,
                    costBasis:       parseFloat(p.cost_basis)        || 0,
                    changeToday:     parseFloat(p.change_today)      || 0,
                }))
            );
        }

        if (action === 'orders') {
            const status = searchParams.get('status') || 'all';
            const orders = await getPaperOrders({ status, limit: 100 });
            return NextResponse.json(
                orders.map(o => ({
                    id:           o.id,
                    clientId:     o.client_order_id,
                    symbol:       o.symbol,
                    qty:          parseFloat(o.qty)                  || 0,
                    filledQty:    parseFloat(o.filled_qty)           || 0,
                    side:         o.side,
                    type:         o.type,
                    status:       o.status,
                    limitPrice:   o.limit_price       ? parseFloat(o.limit_price)       : null,
                    stopPrice:    o.stop_price        ? parseFloat(o.stop_price)        : null,
                    filledPrice:  o.filled_avg_price  ? parseFloat(o.filled_avg_price)  : null,
                    timeInForce:  o.time_in_force,
                    submittedAt:  o.submitted_at,
                    filledAt:     o.filled_at,
                    canceledAt:   o.canceled_at,
                }))
            );
        }

        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    } catch (err) {
        console.error('[Alpaca Paper GET]', err.message);
        return NextResponse.json({ error: err.message }, { status: 502 });
    }
}

export async function POST(request) {
    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const { action } = body;

    try {
        if (action === 'submit') {
            const { order } = body;
            if (!order) return NextResponse.json({ error: 'order is required' }, { status: 400 });
            const required = ['symbol', 'qty', 'side', 'type', 'time_in_force'];
            const missing  = required.filter(k => !order[k]);
            if (missing.length) {
                return NextResponse.json({ error: `Missing order fields: ${missing.join(', ')}` }, { status: 400 });
            }
            const result = await submitPaperOrder(order);
            return NextResponse.json({
                success:     true,
                orderId:     result.id,
                symbol:      result.symbol,
                qty:         result.qty,
                side:        result.side,
                type:        result.type,
                status:      result.status,
                submittedAt: result.submitted_at,
            });
        }

        if (action === 'cancel') {
            const { orderId } = body;
            if (!orderId) return NextResponse.json({ error: 'orderId is required' }, { status: 400 });
            await cancelPaperOrder(orderId);
            return NextResponse.json({ success: true, canceledOrderId: orderId });
        }

        if (action === 'cancel_all') {
            await cancelAllPaperOrders();
            return NextResponse.json({ success: true, message: 'All open orders canceled' });
        }

        if (action === 'close') {
            const { symbol } = body;
            if (!symbol) return NextResponse.json({ error: 'symbol is required' }, { status: 400 });
            const result = await closePaperPosition(symbol);
            return NextResponse.json({
                success: true,
                symbol,
                orderId: result.id || null,
                message: `Closing position in ${symbol}`,
            });
        }

        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    } catch (err) {
        console.error('[Alpaca Paper POST]', err.message);
        return NextResponse.json({ error: err.message }, { status: 502 });
    }
}
