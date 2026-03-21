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
        const { message, tradeContext, provider = 'gemini', model } = await request.json();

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

        const { text, action } = await providerModule.chat({
            apiKey,
            systemPrompt,
            userMessage:  message,
            toolDefs:     TOOL_DEFINITIONS,
            executeTool,
            tradeContext,
            model:        selectedModel,
        });

        return NextResponse.json({ response: text, action });
    } catch (err) {
        console.error('[Chat API] Error:', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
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

    return `You are an expert options trading assistant with access to the user's live Schwab brokerage data including Greeks and risk metrics.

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
- analyze_options_chain: Analyze options chain (vol surface, skew, max pain, put/call ratio)
- manage_watchlist: Add/remove symbols from the watchlist
- create_alert: Create a price or condition alert for a symbol

Use tools whenever live data or computation would help. When asked about risk/Greeks, ALWAYS use calculate_greeks with scope="portfolio".
When the user asks to "alert me when X" or "notify me if Y", ALWAYS use create_alert.

IMPORTANT — Symbol formats: Indices MUST use $ prefix: $SPX, $NDX, $RUT, $VIX.

Translate chart requests:
- "hourly" -> frequencyType: minute, frequency: 60
- "30 min" -> frequencyType: minute, frequency: 30
- "daily" -> frequencyType: daily, frequency: 1
- "1 month" -> periodType: month, period: 1
- "moving average" / "SMA" -> SMA with stated period or SMA20 default
- "bollinger" / "BB" -> BB20`;
}
