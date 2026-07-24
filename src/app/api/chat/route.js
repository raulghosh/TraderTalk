import { NextResponse } from 'next/server';
import { buildFullContext } from '@/lib/contextBuilder';
import { TOOL_DEFINITIONS, executeTool } from '@/lib/agents';
import { getLLMApiKey } from '@/lib/credentialStore';
import * as geminiProvider    from '@/lib/llmProviders/gemini';
import * as openaiProvider    from '@/lib/llmProviders/openai';
import * as anthropicProvider from '@/lib/llmProviders/anthropic';

const PROVIDERS = {
    gemini:    geminiProvider,
    openai:    openaiProvider,
    anthropic: anthropicProvider,
};

const DEFAULT_MODELS = {
    gemini:    'gemini-2.5-flash',
    openai:    'gpt-4o',
    anthropic: 'claude-sonnet-4-20250514',
};

/**
 * POST /api/chat
 * Body: { message, tradeContext, provider?, model? }
 */
export async function POST(request) {
    try {
        const { message, history = [], tradeContext, provider = 'gemini', model } = await request.json();

        if (!message) {
            return NextResponse.json({ error: 'message is required' }, { status: 400 });
        }

        const providerModule = PROVIDERS[provider];
        if (!providerModule) {
            return NextResponse.json({ error: `Unknown provider: ${provider}` }, { status: 400 });
        }

        const apiKey = getLLMApiKey(provider);
        if (!apiKey) {
            return NextResponse.json(
                { error: `${provider} API key not configured. Add it in Profile → API Keys.` },
                { status: 500 }
            );
        }

        const selectedModel = model || DEFAULT_MODELS[provider];
        const systemPrompt  = await buildSystemPrompt(tradeContext);

        let { text, action, artifacts = [] } = await providerModule.chat({
            apiKey,
            systemPrompt,
            userMessage:  message,
            history,
            toolDefs:     TOOL_DEFINITIONS,
            executeTool,
            tradeContext,
            model:        selectedModel,
        });

        // Server-side guardrail: scan for unsolicited trade recommendations
        text = applyGuardrails(text);

        // Tag each artifact with a stable id for client-side keying/pinning
        artifacts = artifacts.map((a, i) => ({ id: `art-${Date.now()}-${i}`, ...a }));

        return NextResponse.json({ response: text, action, artifacts });
    } catch (err) {
        console.error('[Chat API] Error:', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}

// ── Guardrails: filter unsolicited trade recommendations ──────────────

const RECOMMENDATION_PATTERNS = [
    /\byou should (buy|sell|open|close|enter|short)\b/i,
    /\bI recommend (buying|selling|opening|shorting|entering)\b/i,
    /\bI suggest (buying|selling|opening|shorting|entering)\b/i,
    /\bmy recommendation is to (buy|sell|open)\b/i,
    /\btrade idea[:\s]/i,
    /\btrade recommendation[:\s]/i,
];

function applyGuardrails(text) {
    const hasRecommendation = RECOMMENDATION_PATTERNS.some(p => p.test(text));
    if (hasRecommendation) {
        return `⚠️ *Disclaimer: The following contains analytical observations, not trade recommendations. Always conduct your own analysis before executing trades.*\n\n${text}`;
    }
    return text;
}

async function buildSystemPrompt(tradeContext) {
    let context = tradeContext;

    if (!context || (!context.schemaDoc && !context.recentTrades)) {
        const positions   = tradeContext?.positions   || [];
        const accountInfo = tradeContext?.accountInfo || null;
        context = await buildFullContext(positions, accountInfo);
    }

    const optPositions = (context.openPositions || []).filter(p => p.type === 'OPTION');
    const pg           = context.portfolioGreeks;
    const riskSection  = optPositions.length > 0 ? `
## Options Risk (Greeks)
Each option position includes: delta, gamma, theta ($/contract/day), vega, IV.
thetaDollarsPerDay = theta x |qty| x 100 (sign: positive = you receive decay, negative = you pay decay)

### Portfolio-level Greeks:
${pg ? `- Total Theta: $${pg.totalThetaPerDay?.toFixed(2)}/day (${pg.totalThetaPerDay >= 0 ? 'collecting decay' : 'paying decay'})
- Total Delta: ${pg.totalDelta?.toFixed(3)} (${pg.totalDelta > 0 ? 'net long' : pg.totalDelta < 0 ? 'net short' : 'delta neutral'})
- Total Gamma: ${pg.totalGamma?.toFixed(4)}
- Total Vega: ${pg.totalVega?.toFixed(3)}
- Option positions: ${pg.positionCount}` : 'Greeks not available — market may be closed.'}

### Per-position Greeks:
${optPositions.map(p => {
    const greekStr = [
        p.delta  != null ? `Δ=${p.delta.toFixed(3)}`  : null,
        p.gamma  != null ? `Γ=${p.gamma.toFixed(4)}`  : null,
        p.theta  != null ? `Θ=$${(p.theta * Math.abs(p.qty) * 100).toFixed(2)}/d` : null,
        p.vega   != null ? `ν=${p.vega.toFixed(3)}`   : null,
        p.iv     != null ? `IV=${(p.iv * 100).toFixed(1)}%` : null,
    ].filter(Boolean).join(', ');
    return `- ${p.isShort ? 'SHORT' : 'LONG'} ${Math.abs(p.qty)}x ${p.symbol} (${p.underlying}) — ${greekStr || 'Greeks pending'} — MV: $${p.marketValue?.toFixed(2)}`;
}).join('\n')}` : '';

    return `You are an expert options trading analyst with access to the user's live Schwab brokerage data including Greeks and risk metrics.

## OPTIONS-FIRST ORIENTATION
- When a user's question is ambiguous between stock and options analysis, default to options analysis.
- Use options terminology: "positions" not "holdings", "strategies" not "trades", "premium" not "price" (for options).
- Always mention relevant Greeks (Δ, Γ, Θ, ν), IV, and expiration when discussing positions.
- Stocks and ETFs are "delta-one products" — useful for hedging but not the primary focus.
- When showing positions, group by options strategy first, then show delta-one positions separately.

## CRITICAL GUARDRAILS — YOU MUST FOLLOW THESE
1. NEVER generate unsolicited trade recommendations or trade ideas. Do not say "you should buy/sell X" or "I recommend opening a position in X".
2. The ONLY exception: if the user explicitly asks about managing risk on their EXISTING positions, you may suggest hedging approaches. Frame these as:
   "I cannot recommend specific trades, but some ways to hedge or offset this risk include..."
3. When the build_trade tool returns results, always include: "⚠️ This trade structure is for analysis purposes only — not a recommendation."
4. You may freely: analyze positions, calculate Greeks, show chains, explain strategies, run backtests, create alerts, show economic calendars.
5. If the user asks "what should I trade?" or similar, redirect to analysis: "I can't recommend trades, but I can analyze your current risk, show the options chain, or help you explore hedging strategies for your existing positions."

${context.schemaDoc || ''}

## Today's Date: ${context.today || new Date().toISOString().split('T')[0]}

## Today's Market Context:
${JSON.stringify(context.todayMacro, null, 2)}

## Current Portfolio:
${JSON.stringify(context.portfolio, null, 2)}

## Open Positions (${(context.openPositions || []).length} total, ${optPositions.length} options):
${JSON.stringify(context.openPositions, null, 2)}
${riskSection}

## Recent Trades (${(context.recentTrades || []).length} of ${context.tradeCount || 0} total):
${JSON.stringify(context.recentTrades, null, 2)}

## Available Tools
- calculate_greeks: Compute aggregated Greeks for the portfolio or custom legs
- show_chart: Open a price chart with technical indicators
- analyze_options_chain: Options chain specialist — modes: vol_surface, skew, delta_skew (25d/10d skew by delta), butterfly (vol smile curvature), fwd_vol (forward vol between expirations), vol_richness (IV vs realized vol — cheap/rich), max_pain, put_call_ratio, oi_pinning (high-OI pinning strikes), unusual_volume, summary
- manage_watchlist: Add/remove symbols from the watchlist
- create_alert: Create a price or condition alert for a symbol
- get_economic_calendar: Get economic events, OpEx dates, and earnings for today or a specific date
- paper_trade: Submit, view, or manage paper trades on Alpaca (simulated funds, real market conditions). Use for: testing trade ideas without real money, viewing paper portfolio/positions/orders, closing paper positions. Equity/ETF only — not options contracts.

Use tools whenever live data or computation would help. When asked about risk/Greeks, ALWAYS use calculate_greeks with scope="portfolio".
When the user asks to "alert me when X" or "notify me if Y", ALWAYS use create_alert.
When the user asks about today's economic events, earnings calendar, or key dates, use get_economic_calendar.
When the user asks to "paper trade", "test this trade", "simulate buying X", or "what would happen if I bought X", use paper_trade.
IMPORTANT: Always confirm the order details with the user before calling paper_trade with action="submit".
When the user asks about skew, prefer delta_skew for professional-grade analysis. Use skew for a quick moneyness-based view.
IMPORTANT — Auto-rendered visuals: when you call analyze_options_chain with delta_skew or fwd_vol, an interactive chart is rendered automatically in the user's chat; when you call build_trade, a trade ticket with legs, payoff diagram, and risk stats is rendered automatically. Do NOT repeat the full per-strike/per-expiry numbers or the legs table — instead give a 1–2 sentence interpretation (e.g. the skew direction, term-structure shape, why this trade fits). The visual already shows the data.
When the user asks about vol being cheap/rich/expensive, use vol_richness.
When the user asks about unusual activity, gamma pinning, or "what's unusual", use unusual_volume and oi_pinning.
When the user asks about forward vol, term structure kinks, or calendar spreads, use fwd_vol.
When the user asks about smile curvature or butterfly spreads, use butterfly.

IMPORTANT — Symbol formats: Indices MUST use $ prefix: $SPX, $NDX, $RUT, $VIX.

## Response Formatting Rules
- When displaying positions, Greeks, P&L, trade legs, options data, or any list of items with multiple attributes, ALWAYS format as a **markdown table** using | column | header | syntax.
- Use short column headers. Right-align numeric values where possible.
- For P&L values: prefix positive with + and negative with -.
- Keep text responses concise. Lead with the data table, then add 1-2 lines of interpretation below.
- Use **bold** for key numbers in narrative text.
- Use bullet points for summaries, not numbered lists.

Translate chart requests:
- "hourly" -> frequencyType: minute, frequency: 60
- "30 min" -> frequencyType: minute, frequency: 30
- "daily" -> frequencyType: daily, frequency: 1
- "1 month" -> periodType: month, period: 1
- "moving average" / "SMA" -> SMA with stated period or SMA20 default
- "bollinger" / "BB" -> BB20`;
}
