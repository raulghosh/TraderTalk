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

  const prompt = `You are a trading assistant with access to the user's Schwab brokerage data.
You can analyze their trades, positions, and market context.

${context.schemaDoc || ''}

## Today's Date: ${context.today || new Date().toISOString().split('T')[0]}
## Today's Market Context:
${JSON.stringify(context.todayMacro, null, 2)}

## Current Portfolio:
${JSON.stringify(context.portfolio, null, 2)}

## Open Positions (${(context.openPositions || []).length}):
${JSON.stringify(context.openPositions, null, 2)}

## Recent Trades (${(context.recentTrades || []).length} of ${context.tradeCount || 0} total, ${context.dateRange?.from} to ${context.dateRange?.to}):
${JSON.stringify(context.recentTrades, null, 2)}

Answer questions about the user's trades and portfolio. Use the metadata (VIX regime, FOMC proximity, etc.) to provide market context for their trades. Be concise and specific.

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

