import { NextResponse } from 'next/server';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1/models/gemini-2.0-flash:generateContent';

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

    // Build the system prompt with trade context
    const systemPrompt = buildSystemPrompt(tradeContext);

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

function buildSystemPrompt(tradeContext) {
  let prompt = `You are Plasma, an intelligent trading memory assistant connected to the user's live Schwab brokerage account. You help them understand their portfolio, positions, and recent trades.

Your personality:
- You are concise, analytical, and data-driven
- You use financial terminology naturally
- You format responses with markdown: bold for emphasis, tables for comparisons, bullet points for lists
- You reference specific data points from the live account context provided
- When mentioning values, be precise with dollar amounts and percentages

Important rules:
- Only reference data that is provided in the context below
- If the context doesn't contain relevant information, say so honestly
- Never invent or hallucinate data
- Be specific about symbols, quantities, prices, and values
`;

  if (tradeContext && typeof tradeContext === 'object') {
    const { accountInfo, positions, transactions } = tradeContext;

    if (accountInfo) {
      prompt += `\n\n--- ACCOUNT SUMMARY ---\n`;
      prompt += `Equity (Liquidation Value): $${accountInfo.equity?.toLocaleString() || 'N/A'}\n`;
      prompt += `Cash Balance: $${accountInfo.cashBalance?.toLocaleString() || 'N/A'}\n`;
      prompt += `Long Market Value: $${accountInfo.longMarketValue?.toLocaleString() || 'N/A'}\n`;
      prompt += `Short Market Value: $${accountInfo.shortMarketValue?.toLocaleString() || 'N/A'}\n`;
    }

    if (positions && positions.length > 0) {
      prompt += `\n\n--- CURRENT POSITIONS (${positions.length}) ---\n`;
      prompt += JSON.stringify(positions, null, 2);
    }

    if (transactions && transactions.length > 0) {
      prompt += `\n\n--- RECENT TRANSACTIONS (${transactions.length}) ---\n`;
      prompt += JSON.stringify(transactions, null, 2);
    }

    if (!accountInfo && (!positions || positions.length === 0) && (!transactions || transactions.length === 0)) {
      prompt += `\n\nNo live data was provided. The user may not be connected to Schwab yet.`;
    }
  } else {
    prompt += `\n\nNo account data available. The user may not be connected to their brokerage account.`;
  }

  return prompt;
}

