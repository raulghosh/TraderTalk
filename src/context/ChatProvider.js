'use client';
import { createContext, useContext, useReducer, useEffect, useState } from 'react';

const ChatContext = createContext();

const welcomeMessage = {
    id: 'msg-0',
    role: 'assistant',
    content: `Welcome to Plasma Trading Memory! 🧠\n\nI can help you explore your live trading data. Try asking:\n\n📊 "What are my current positions?"\n💰 "What's my portfolio value?"\n📈 "Show my recent trades"\n🔍 "What positions do I have in AAPL?"\n💵 "How much cash do I have?"\n⚡ "What's my day P&L?"\n\nI'm connected to your live Schwab data.`,
    timestamp: new Date().toISOString(),
    type: 'text',
};

const initialState = {
    messages: [welcomeMessage],
    isLoading: false,
};

function chatReducer(state, action) {
    switch (action.type) {
        case 'ADD_MESSAGE':
            return { ...state, messages: [...state.messages, action.payload] };
        case 'SET_LOADING':
            return { ...state, isLoading: action.payload };
        case 'CLEAR':
            return { ...initialState, messages: [welcomeMessage] };
        default:
            return state;
    }
}

export function ChatProvider({ children }) {
    const [state, dispatch] = useReducer(chatReducer, initialState);
    const [liveContext, setLiveContext] = useState(null);
    const [richContext, setRichContext] = useState(null);

    // Fetch live data for RAG context
    useEffect(() => {
        async function fetchContext() {
            try {
                const statusRes = await fetch('/api/schwab/status');
                const statusData = await statusRes.json();
                if (!statusData.connected) return;

                // Fetch accounts (positions + balances)
                const accountsRes = await fetch('/api/schwab/accounts');
                let accountInfo = null;
                let positions = [];
                if (accountsRes.ok) {
                    const data = await accountsRes.json();
                    const accts = Array.isArray(data) ? data : [data];
                    const acct = accts[0]?.securitiesAccount || accts[0] || {};
                    const bal = acct.currentBalances || {};
                    accountInfo = {
                        equity: bal.liquidationValue || bal.equity || 0,
                        cashBalance: bal.cashBalance || 0,
                        longMarketValue: bal.longMarketValue || 0,
                        shortMarketValue: bal.shortMarketValue || 0,
                    };
                    positions = (acct.positions || []).map(p => ({
                        symbol: p.instrument?.symbol || 'N/A',
                        description: p.instrument?.description || '',
                        type: p.instrument?.assetType || 'EQUITY',
                        quantity: p.longQuantity || -(p.shortQuantity || 0),
                        avgPrice: p.averagePrice || 0,
                        marketValue: p.marketValue || 0,
                        dayPnl: p.currentDayProfitLoss || 0,
                    }));
                }

                // Fetch transactions
                let transactions = [];
                try {
                    const now = new Date();
                    const threeMonthsAgo = new Date(now);
                    threeMonthsAgo.setMonth(now.getMonth() - 3);
                    const txRes = await fetch(
                        `/api/schwab/transactions?startDate=${threeMonthsAgo.toISOString().split('T')[0]}&endDate=${now.toISOString().split('T')[0]}&types=TRADE`
                    );
                    if (txRes.ok) {
                        const txData = await txRes.json();
                        transactions = (Array.isArray(txData) ? txData : []).slice(0, 20).map(tx => {
                            const item = tx.transferItems?.[0] || {};
                            const inst = item.instrument || {};
                            return {
                                date: tx.tradeDate || tx.transactionDate || '',
                                symbol: inst.symbol || '',
                                description: tx.description || '',
                                instruction: item.instruction || '',
                                quantity: item.amount || 0,
                                price: item.price || 0,
                                netAmount: tx.netAmount || 0,
                            };
                        });
                    }
                } catch {}

                setLiveContext({ accountInfo, positions, transactions });

                // Fetch rich context (local trade store + metadata), merged with live positions/account
                try {
                    const ctxRes = await fetch('/api/chat/context');
                    if (ctxRes.ok) {
                        const baseCtx = await ctxRes.json();
                        // Merge live positions and account info into the rich context
                        setRichContext({
                            ...baseCtx,
                            portfolio: accountInfo
                                ? {
                                      equity: accountInfo.equity,
                                      cash: accountInfo.cashBalance,
                                      longValue: accountInfo.longMarketValue,
                                      shortValue: accountInfo.shortMarketValue,
                                  }
                                : baseCtx.portfolio,
                            openPositions:
                                positions.length > 0
                                    ? positions.map(p => ({
                                          symbol: p.symbol,
                                          description: p.description,
                                          type: p.type,
                                          qty: p.quantity,
                                          avgPrice: p.avgPrice,
                                          marketValue: p.marketValue,
                                          dayPnl: p.dayPnl,
                                      }))
                                    : baseCtx.openPositions,
                        });
                    }
                } catch {}
            } catch (err) {
                console.warn('[ChatProvider] Could not fetch live context:', err.message);
            }
        }
        fetchContext();
    }, []);

    const sendMessage = async (text) => {
        const userMsg = {
            id: `msg-${Date.now()}`,
            role: 'user',
            content: text,
            timestamp: new Date().toISOString(),
            type: 'text',
        };
        dispatch({ type: 'ADD_MESSAGE', payload: userMsg });
        dispatch({ type: 'SET_LOADING', payload: true });

        let responseText;

        try {
            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: text,
                    tradeContext: richContext || liveContext || {},
                }),
            });

            if (!res.ok) {
                throw new Error(`API error: ${res.status}`);
            }

            const data = await res.json();
            responseText = data.response;
        } catch (err) {
            console.warn('[Chat] Gemini unavailable, using fallback:', err.message);
            responseText = generateFallbackResponse(text, liveContext || richContext);
        }

        const assistantMsg = {
            id: `msg-${Date.now()}-resp`,
            role: 'assistant',
            content: responseText,
            timestamp: new Date().toISOString(),
            type: 'text',
        };

        dispatch({ type: 'ADD_MESSAGE', payload: assistantMsg });
        dispatch({ type: 'SET_LOADING', payload: false });
    };

    const clearChat = () => dispatch({ type: 'CLEAR' });

    return (
        <ChatContext.Provider value={{ ...state, sendMessage, clearChat }}>
            {children}
        </ChatContext.Provider>
    );
}

function generateFallbackResponse(query, context) {
    if (!context) {
        return "I'm not connected to live data right now. Please connect to Schwab in Settings → Integrations.";
    }

    const q = query.toLowerCase();
    let response = '';

    if (q.includes('position') || q.includes('holding')) {
        if (context.positions?.length > 0) {
            response = `You have **${context.positions.length}** open positions:\n\n`;
            context.positions.forEach(p => {
                response += `• **${p.symbol}** — ${p.quantity} shares, Mkt Value: $${p.marketValue.toLocaleString()}, Day P&L: $${p.dayPnl.toFixed(2)}\n`;
            });
        } else {
            response = 'You have no open positions right now.';
        }
    } else if (q.includes('equity') || q.includes('portfolio') || q.includes('value') || q.includes('balance')) {
        const ai = context.accountInfo;
        if (ai) {
            response = `📊 **Account Summary:**\n• Equity: $${ai.equity.toLocaleString()}\n• Cash: $${ai.cashBalance.toLocaleString()}\n• Long Value: $${ai.longMarketValue.toLocaleString()}\n• Short Value: $${Math.abs(ai.shortMarketValue).toLocaleString()}`;
        }
    } else if (q.includes('trade') || q.includes('recent') || q.includes('transaction')) {
        if (context.transactions?.length > 0) {
            response = `Here are your recent trades:\n\n`;
            context.transactions.slice(0, 5).forEach(t => {
                const d = t.date ? new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
                response += `• ${d} — **${t.symbol}** ${t.instruction} ${t.quantity} @ $${t.price.toFixed(2)} (Net: $${t.netAmount.toFixed(2)})\n`;
            });
        } else {
            response = 'No recent trades found.';
        }
    } else {
        const ai = context.accountInfo;
        response = `Here's a quick summary:\n• Equity: $${ai?.equity?.toLocaleString() || 'N/A'}\n• Positions: ${context.positions?.length || 0}\n• Recent trades: ${context.transactions?.length || 0}\n\nAsk me about specific positions, trades, or your portfolio!`;
    }

    return response;
}

export function useChat() {
    const ctx = useContext(ChatContext);
    if (!ctx) throw new Error('useChat must be used within ChatProvider');
    return ctx;
}
