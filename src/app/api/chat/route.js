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

    return NextResponse.json({ response: text });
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

Answer questions about the user's trades and portfolio. Use the metadata (VIX regime, FOMC proximity, etc.) to provide market context for their trades. Be concise and specific.`;

  return prompt;
}

