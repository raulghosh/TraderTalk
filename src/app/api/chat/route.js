import { NextResponse } from 'next/server';
import { buildFullContext } from '@/lib/contextBuilder';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

/**
 * POST /api/chat
 * Receives { message, tradeContext } and returns a Gemini-generated response.
 */
export async function POST(request) {
  try {
    const { message, tradeContext } = await request.json();

    if (!message) {
      return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      return NextResponse.json({ error: 'Gemini API key not configured' }, { status: 500 });
    }

    // Build the system prompt with rich context
    const systemPrompt = await buildSystemPrompt(tradeContext);

    const response = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: message }],
          },
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048,
          topP: 0.9,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('[Gemini API] Error:', response.status, errText);
      return NextResponse.json(
        { error: `Gemini API error: ${response.status}` },
        { status: 502 }
      );
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';

    // Parse and execute any action in the response
    const actionMatch = text.match(/<action>([\s\S]*?)<\/action>/);
    let actionResult = null;
    if (actionMatch) {
        try {
            const action = JSON.parse(actionMatch[1].trim());
            if (action.type === 'watchlist_add' && action.symbol) {
                const { addToWatchlist } = await import('@/lib/watchlistStore');
                actionResult = addToWatchlist(action.symbol);
            } else if (action.type === 'watchlist_remove' && action.symbol) {
                const { removeFromWatchlist } = await import('@/lib/watchlistStore');
                actionResult = removeFromWatchlist(action.symbol);
            } else if (action.type === 'chart' && action.symbol) {
                const params = new URLSearchParams({ symbol: action.symbol });
                if (action.periodType) params.set('periodType', action.periodType);
                if (action.period != null) params.set('period', action.period);
                if (action.frequencyType) params.set('frequencyType', action.frequencyType);
                if (action.frequency != null) params.set('frequency', action.frequency);
                if (action.indicators?.length) params.set('indicators', action.indicators.join(','));
                actionResult = { type: 'chart', url: `/charts?${params}` };
            }
        } catch {}
    }
    // Strip the action block from the visible response
    const cleanText = text.replace(/<action>[\s\S]*?<\/action>/g, '').trim();
    return NextResponse.json({ response: cleanText, action: actionResult });
  } catch (err) {
    console.error('[Chat API] Error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

async function buildSystemPrompt(tradeContext) {
  // If the client passed a rich context (from /api/chat/context), use it directly.
  // Otherwise fall back to building context server-side from the local store.
  let context = tradeContext;

  if (!context || (!context.schemaDoc && !context.recentTrades)) {
    // Enrich with live positions/account if provided in old format
    const positions = tradeContext?.positions || [];
    const accountInfo = tradeContext?.accountInfo || null;
    context = await buildFullContext(positions, accountInfo);
  }

  // Build risk summary string for options
  const optPositions = (context.openPositions || []).filter(p => p.type === 'OPTION');
  const pg = context.portfolioGreeks;
  const riskSection = optPositions.length > 0 ? `
## Options Risk (Greeks)
Each option position includes: delta, gamma, theta ($/contract/day), vega, IV.
thetaDollarsPerDay = theta × |qty| × 100 (sign: positive = you receive decay, negative = you pay decay)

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

  const prompt = `You are an expert options trading assistant with access to the user's live Schwab brokerage data including Greeks and risk metrics.

${context.schemaDoc || ''}

## Today's Date: ${context.today || new Date().toISOString().split('T')[0]}

## Today's Market Context:
${JSON.stringify(context.todayMacro, null, 2)}

## Current Portfolio:
${JSON.stringify(context.portfolio, null, 2)}

## Open Positions (${(context.openPositions || []).length} total, ${optPositions.length} options):
${JSON.stringify(context.openPositions, null, 2)}
${riskSection}

## Recent Trades (${(context.recentTrades || []).length} of ${context.tradeCount || 0} total, ${context.dateRange?.from} to ${context.dateRange?.to}):
${JSON.stringify(context.recentTrades, null, 2)}

When asked about risk, Greeks, or exposure:
- Summarize portfolio-level theta, delta, gamma, vega
- Explain what each means in plain English (e.g. "You collect $X per day in theta decay")
- Flag any concentrated risk (large delta, high gamma near expiry, etc.)
- Relate risk to current market context (VIX regime, days to OpEx, FOMC proximity)
Be concise, specific, and use actual numbers from the data above.

## Actions
When the user asks to add or remove a symbol from their watchlist, respond with BOTH a natural language message AND an action JSON block at the end:

<action>
{"type": "watchlist_add", "symbol": "AAPL"}
</action>

or

<action>
{"type": "watchlist_remove", "symbol": "AAPL"}
</action>

Always confirm what you did in natural language first, then add the action block.

When the user asks to see a chart (e.g. "show me the hourly chart of SPX", "chart AAPL with 50 SMA"), respond naturally AND include an action block:

<action>
{"type": "chart", "symbol": "SPX", "periodType": "day", "period": 5, "frequencyType": "minute", "frequency": 60, "indicators": ["SMA50", "BB20"]}
</action>

Translate user requests:
- "hourly" → frequencyType: minute, frequency: 60
- "30 min" → frequencyType: minute, frequency: 30
- "daily" → frequencyType: daily, frequency: 1
- "1 week" → periodType: day, period: 5
- "1 month" → periodType: month, period: 1
- "moving average" / "MA" / "SMA" → SMA with the stated period or SMA20 default
- "EMA" → EMA with stated period or EMA21 default
- "bollinger" / "bands" / "BB" → BB20`;

  return prompt;
}

