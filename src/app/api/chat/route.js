import { NextResponse } from 'next/server';
import { buildFullContext } from '@/lib/contextBuilder';
import { TOOL_DEFINITIONS, executeTool } from '@/lib/agents';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

/**
 * POST /api/chat
 * Receives { message, tradeContext } and returns a Gemini-generated response.
 * Uses Gemini function calling for tool execution (charts, Greeks, options chain, watchlist).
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

    // Build Gemini request with function calling
    const contents = [{ role: 'user', parts: [{ text: message }] }];

    const geminiTools = [{
      functionDeclarations: TOOL_DEFINITIONS.map(t => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      })),
    }];

    let actionResult = null;
    let finalText = '';
    let attempts = 0;

    // Function calling loop (max 3 round-trips)
    while (attempts < 3) {
      attempts++;

      const res = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents,
          tools: geminiTools,
          generationConfig: { temperature: 0.7, maxOutputTokens: 4096, topP: 0.9 },
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        console.error('[Gemini]', res.status, errText);
        return NextResponse.json({ error: `Gemini API error: ${res.status}` }, { status: 502 });
      }

      const data = await res.json();
      const candidate = data?.candidates?.[0];
      const parts = candidate?.content?.parts || [];

      // Check for function calls
      const fnCall = parts.find(p => p.functionCall);
      if (fnCall) {
        const { name, args } = fnCall.functionCall;
        console.log(`[Agent] Tool call: ${name}(${JSON.stringify(args)})`);

        const toolResult = await executeTool(name, args, tradeContext);

        // Handle chart/watchlist actions (client-side effects)
        if (name === 'show_chart') {
          actionResult = toolResult;
        } else if (name === 'manage_watchlist') {
          if (toolResult.added || toolResult.removed) {
            actionResult = { type: 'watchlist', ...toolResult };
          }
        }

        // Add the function call and response to the conversation
        contents.push({ role: 'model', parts: [{ functionCall: { name, args } }] });
        contents.push({ role: 'function', parts: [{ functionResponse: { name, response: { content: toolResult } } }] });

        continue; // Loop back to get Gemini's final text
      }

      // Text response (no more tool calls)
      finalText = parts.find(p => p.text)?.text || 'No response generated.';
      break;
    }

    return NextResponse.json({ response: finalText, action: actionResult });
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
    p.delta  != null ? `\u0394=${p.delta.toFixed(3)}`  : null,
    p.gamma  != null ? `\u0393=${p.gamma.toFixed(4)}`  : null,
    p.theta  != null ? `\u0398=$${(p.theta * Math.abs(p.qty) * 100).toFixed(2)}/d` : null,
    p.vega   != null ? `\u03BD=${p.vega.toFixed(3)}`   : null,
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

## Available Tools
You have access to these tools that you can call:
- calculate_greeks: Compute aggregated Greeks for the portfolio or custom legs
- show_chart: Open a price chart with technical indicators
- analyze_options_chain: Analyze options chain (vol surface, skew, max pain, put/call ratio)
- manage_watchlist: Add/remove symbols from the watchlist

Use these tools whenever the user's request would benefit from live data or computation.
When asked about risk/Greeks, ALWAYS use calculate_greeks with scope="portfolio" to get live data.
When asked about options chain, skew, vol surface, or max pain, use analyze_options_chain.

IMPORTANT — Symbol formats for analyze_options_chain:
- Equities/ETFs: AAPL, SPY, QQQ, IWM, TSLA (no prefix)
- Indices MUST use $ prefix: $SPX (not SPX), $NDX (not NDX), $RUT (not RUT), $VIX (not VIX)

When asked about risk, Greeks, or exposure:
- Summarize portfolio-level theta, delta, gamma, vega
- Explain what each means in plain English (e.g. "You collect $X per day in theta decay")
- Flag any concentrated risk (large delta, high gamma near expiry, etc.)
- Relate risk to current market context (VIX regime, days to OpEx, FOMC proximity)
Be concise, specific, and use actual numbers from the data above.

Translate user chart requests:
- "hourly" -> frequencyType: minute, frequency: 60
- "30 min" -> frequencyType: minute, frequency: 30
- "daily" -> frequencyType: daily, frequency: 1
- "1 week" -> periodType: day, period: 5
- "1 month" -> periodType: month, period: 1
- "moving average" / "MA" / "SMA" -> SMA with the stated period or SMA20 default
- "EMA" -> EMA with stated period or EMA21 default
- "bollinger" / "bands" / "BB" -> BB20`;

  return prompt;
}
