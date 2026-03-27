/**
 * POST /api/support/chat
 *
 * Support chatbot — a separate Gemini 2.5 Flash instance focused on
 * app help, navigation, and troubleshooting.  NOT the trading chatbot.
 *
 * Body: { message, sessionId?, history?: [{role, content}] }
 * Response: { response, suggestEscalation, sessionId }
 */

import { NextResponse } from 'next/server';
import { getLLMApiKey } from '@/lib/credentialStore';
import { appendSupportLog } from '@/lib/supportStore';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

const SYSTEM_PROMPT = `You are the Plasma Support Assistant — a friendly, knowledgeable help agent for the Plasma options trading copilot platform.

## Your Role
You help users with app navigation, feature questions, troubleshooting, and general platform guidance. You do NOT provide trading advice, portfolio analysis, or market commentary — that's the main Plasma AI chatbot's job.

## Platform Knowledge

### Pages & Navigation
- **Dashboard** (Overview) — Portfolio summary, volatility regime (VIX/VVIX/SKEW), strategy cards with aggregate Greeks, P&L analysis, market context
- **Strategies & P&L** — Trade journal with FIFO-based P&L, auto-detected strategy grouping (iron condors, spreads, etc.), realized/unrealized breakdown
- **Options Chain** — Dedicated options chain viewer with calls/puts table, IV, Greeks, OI, volume per strike
- **Watchlist** — Symbol watchlist with live quotes, IV Rank, IV Percentile columns
- **Charts** — Price charts powered by lightweight-charts with SMA, EMA, Bollinger Bands overlays
- **Strategy Lab** — Drag-and-drop visual workflow builder for backtesting strategies (uses ReactFlow)
- **Alerts** — Price alerts and economic event notifications (FOMC, CPI, NFP, PCE countdowns)
- **Banking** — Account transfers and banking features
- **Profile** — User settings, API key management
- **Integrations** — Connect Schwab brokerage, Tradier, configure LLM providers (Gemini, OpenAI, Anthropic)

### Key Features
- **Ask Plasma** — AI chatbot (right-side panel) for options analysis, Greeks, vol surface, skew, forward vol, paper trading
- **Paper Trading** — Simulated trades via Alpaca (equity/ETF only). Ask Plasma to "paper trade 10 shares of SPY"
- **Economic Calendar** — Proactive alerts at 30/15/5 min before FOMC, CPI, NFP, PCE releases
- **Multi-Workspace** — Create workspaces for different strategies (e.g., "Tech Vol", "Index Spreads") with custom widget layouts
- **Multi-LLM** — Switch between Gemini, OpenAI, and Anthropic in the chat panel

### Common Troubleshooting
- **"Connect to Schwab" prompt**: User needs to go to Integrations → Click "Connect Schwab" → Complete OAuth flow. Requires a Schwab developer app.
- **Empty dashboard**: Schwab not connected. Connect via Integrations page, or explore features that work without it (charts, paper trading, strategy lab).
- **Charts not loading**: Try refreshing the page. If persistent, check browser console for errors.
- **Chat not responding**: Check that an LLM API key is configured in Profile → API Keys. Gemini is the default provider.
- **Strategy Lab drag-drop not working**: Ensure you're dragging from the left palette onto the canvas. Nodes connect via handles on their edges.

### Contact Information (for escalation)
- Email: support@plasma.trade
- Phone: 1-800-752-7621
- Hours: Mon–Fri, 9 AM – 6 PM ET

## Response Style
- Be concise and helpful
- Use bullet points for step-by-step instructions
- If you genuinely cannot answer a question about the app, say so honestly
- Never guess about features that don't exist
- If the user's question is about trading/markets (not app help), redirect them: "For trading analysis, use the Ask Plasma chatbot in the main app (click the sparkle icon on the right side)."
`;

// Uncertainty markers — if we see these 2x in a row, suggest escalation
const UNCERTAINTY_MARKERS = [
    "I'm not sure",
    "I don't have information",
    "I can't help with that",
    "I don't know",
    "I'm unable to",
    "beyond my knowledge",
    "I cannot answer",
];

export async function POST(request) {
    try {
        const body = await request.json();
        const { message, history = [], sessionId: incomingSessionId } = body;

        if (!message) {
            return NextResponse.json({ error: 'message is required' }, { status: 400 });
        }

        const sessionId = incomingSessionId || `support-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const apiKey = getLLMApiKey('gemini');
        if (!apiKey) {
            return NextResponse.json(
                { error: 'Gemini API key not configured. Add it in Profile → API Keys.' },
                { status: 500 }
            );
        }

        // Build Gemini conversation contents from history
        const contents = [];
        for (const msg of history) {
            contents.push({
                role: msg.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: msg.content }],
            });
        }
        contents.push({ role: 'user', parts: [{ text: message }] });

        const res = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
                contents,
                generationConfig: {
                    temperature: 0.5,
                    maxOutputTokens: 1024,
                    topP: 0.9,
                },
            }),
        });

        if (!res.ok) {
            const errText = await res.text();
            console.error('[Support Chat] Gemini error:', res.status, errText);
            return NextResponse.json({ error: `Gemini API error: ${res.status}` }, { status: 502 });
        }

        const data = await res.json();
        const responseText = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'I apologize, I was unable to generate a response. Please try again.';

        // Check for escalation: count consecutive uncertain responses in history
        const isUncertain = UNCERTAINTY_MARKERS.some(m => responseText.toLowerCase().includes(m.toLowerCase()));
        const lastAssistantMsg = [...history].reverse().find(m => m.role === 'assistant');
        const wasLastUncertain = lastAssistantMsg
            ? UNCERTAINTY_MARKERS.some(m => lastAssistantMsg.content.toLowerCase().includes(m.toLowerCase()))
            : false;
        const suggestEscalation = isUncertain && wasLastUncertain;

        // Log interaction
        try {
            appendSupportLog(sessionId, {
                type: 'chat',
                messages: [
                    { role: 'user', content: message, timestamp: new Date().toISOString() },
                    { role: 'assistant', content: responseText, timestamp: new Date().toISOString() },
                ],
                escalated: suggestEscalation,
            });
        } catch (logErr) {
            console.warn('[Support Chat] Failed to log:', logErr.message);
        }

        return NextResponse.json({
            response: responseText,
            suggestEscalation,
            sessionId,
        });
    } catch (err) {
        console.error('[Support Chat] Error:', err);
        return NextResponse.json({ error: err.message }, { status: 500 });
    }
}
