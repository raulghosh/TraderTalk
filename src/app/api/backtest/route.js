/**
 * POST /api/backtest
 *
 * Phase 1 — Skeleton endpoint for the backtesting engine.
 * Accepts a strategy specification and returns a structured response
 * acknowledging the strategy with placeholder metrics.
 *
 * Phase 2 Architecture (future):
 * - Python sidecar process (Docker container or child_process.execFile)
 * - Framework: vectorbt for vectorized backtesting
 * - Data: Cached Schwab pricehistory or dedicated data provider
 * - Sandboxing: Resource-limited execution with timeout
 * - Flow: AI generates Python code → server executes → returns results
 */

import { NextResponse } from 'next/server';

export async function POST(request) {
    try {
        const body = await request.json();
        const {
            strategy,
            symbol,
            startDate,
            endDate,
            capitalAllocation = 100000,
        } = body;

        if (!strategy || !symbol) {
            return NextResponse.json(
                { error: 'strategy and symbol are required' },
                { status: 400 }
            );
        }

        // Phase 1: Return structured acknowledgment with mock metrics
        return NextResponse.json({
            status: 'not_implemented',
            message: 'Backtesting engine is in Phase 1 (skeleton). Full execution coming in Phase 2.',
            request: {
                strategy,
                symbol: symbol.toUpperCase(),
                startDate: startDate || '1 year ago',
                endDate: endDate || 'today',
                capitalAllocation,
            },
            mockMetrics: {
                totalReturn: null,
                cagr: null,
                sharpeRatio: null,
                maxDrawdown: null,
                winRate: null,
                profitFactor: null,
                numberOfTrades: null,
                avgTradePnl: null,
            },
            equityCurve: [],
            phase2Requirements: [
                'Python runtime (Docker container or subprocess)',
                'Historical OHLCV data pipeline',
                'Sandboxed code execution with resource limits',
                'vectorbt or custom backtesting framework',
                'AI-generated strategy code from natural language',
            ],
        });
    } catch (err) {
        return NextResponse.json(
            { error: `Backtest error: ${err.message}` },
            { status: 500 }
        );
    }
}
