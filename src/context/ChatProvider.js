'use client';
import { createContext, useContext, useReducer, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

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
    const router = useRouter();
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

                // Fetch rich context — server-side already fetches positions + Greeks
                try {
                    const ctxRes = await fetch('/api/chat/context');
                    if (ctxRes.ok) {
                        setRichContext(await ctxRes.json());
                    }
                } catch {}
            } catch (err) {
                console.warn('[ChatProvider] Could not fetch live context:', err.message);
            }
        }
        fetchContext();
    }, []);

    // ── Model selection (persisted in localStorage) ──────────────────────
    const [selectedProvider, setSelectedProvider] = useState('gemini');
    const [selectedModel,    setSelectedModel]    = useState('gemini-2.5-flash');
    const [availableProviders, setAvailableProviders] = useState([]);

    useEffect(() => {
        try {
            const sp = localStorage.getItem('plasma-llm-provider');
            const sm = localStorage.getItem('plasma-llm-model');
            if (sp) setSelectedProvider(sp);
            if (sm) setSelectedModel(sm);
        } catch {}
        // Fetch available providers
        fetch('/api/llm/providers')
            .then(r => r.ok ? r.json() : [])
            .then(setAvailableProviders)
            .catch(() => {});
    }, []);

    const selectModel = (provider, model) => {
        setSelectedProvider(provider);
        setSelectedModel(model);
        try {
            localStorage.setItem('plasma-llm-provider', provider);
            localStorage.setItem('plasma-llm-model',    model);
        } catch {}
    };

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
        let responseArtifacts = [];

        // Build conversation history from existing messages (exclude welcome msg, keep last 20 turns)
        const history = state.messages
            .filter(m => m.role === 'user' || m.role === 'assistant')
            .slice(-20)
            .map(m => ({ role: m.role, content: m.content }));

        try {
            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message:      text,
                    history,
                    tradeContext: richContext || liveContext || {},
                    provider:     selectedProvider,
                    model:        selectedModel,
                }),
            });

            if (!res.ok) {
                throw new Error(`API error: ${res.status}`);
            }

            const data = await res.json();
            responseText = data.response;
            responseArtifacts = data.artifacts || [];
            if (data.action?.type === 'chart' && data.action?.url) {
                router.push(data.action.url);
            }
            if (data.action?.type === 'watchlist' || data.action?.added || data.action?.removed) {
                window.dispatchEvent(new CustomEvent('watchlist-updated'));
            }
            if (data.action?.type === 'workspace' && data.action?.payload) {
                window.dispatchEvent(new CustomEvent('workspace-action', { detail: data.action.payload }));
            }
            if (data.action?.type === 'account' && data.action?.payload) {
                window.dispatchEvent(new CustomEvent('account-switch', { detail: data.action.payload }));
            }
        } catch (err) {
            console.warn('[Chat] Gemini unavailable, using fallback:', err.message);
            responseText = generateFallbackResponse(text, liveContext, richContext);
        }

        const assistantMsg = {
            id: `msg-${Date.now()}-resp`,
            role: 'assistant',
            content: responseText,
            timestamp: new Date().toISOString(),
            type: 'text',
            artifacts: responseArtifacts,
        };

        dispatch({ type: 'ADD_MESSAGE', payload: assistantMsg });
        dispatch({ type: 'SET_LOADING', payload: false });
    };

    const clearChat = () => dispatch({ type: 'CLEAR' });

    // Pin a chat artifact to the active workspace as a persistent widget.
    // Routes through the existing `workspace-action` event handled by WorkspaceProvider.
    const pinArtifact = (artifact) => {
        if (!artifact) return;
        window.dispatchEvent(new CustomEvent('workspace-action', {
            detail: {
                action: 'add_widgets',
                widgets: [{
                    type: 'analysis',
                    config: {
                        vizType: artifact.type,
                        title:   artifact.title,
                        symbol:  artifact.symbol,
                        data:    artifact.data,
                    },
                }],
            },
        }));
    };

    // Panel open state (persisted in localStorage)
    const [isPanelOpen, setIsPanelOpen] = useState(false);
    useEffect(() => {
        try {
            const stored = localStorage.getItem('plasma-chat-panel-open');
            if (stored === 'true') setIsPanelOpen(true);
        } catch {}
    }, []);
    const togglePanel = () => {
        setIsPanelOpen(prev => {
            const next = !prev;
            try { localStorage.setItem('plasma-chat-panel-open', String(next)); } catch {}
            return next;
        });
    };

    return (
        <ChatContext.Provider value={{
            ...state,
            sendMessage, clearChat, pinArtifact,
            isPanelOpen, togglePanel,
            selectedProvider, selectedModel, availableProviders, selectModel,
        }}>
            {children}
        </ChatContext.Provider>
    );
}

function generateFallbackResponse(query, live, rich) {
    // Merge both context sources — rich has local store trades, live has Schwab API data
    const ctx = live || rich || {};
    const positions = ctx.positions || rich?.openPositions || [];
    const accountInfo = ctx.accountInfo || (rich?.portfolio ? {
        equity: rich.portfolio.equity, cashBalance: rich.portfolio.cash,
        longMarketValue: rich.portfolio.longValue, shortMarketValue: rich.portfolio.shortValue,
    } : null);
    // Prefer rich context recentTrades (from local store with metadata) over live transactions
    const trades = rich?.recentTrades || ctx.transactions || [];

    if (!accountInfo && positions.length === 0 && trades.length === 0) {
        return "I'm not connected to live data right now. Please connect to Schwab in Settings → Integrations.";
    }

    const q = query.toLowerCase();

    if (q.includes('position') || q.includes('holding')) {
        if (positions.length > 0) {
            let r = `You have **${positions.length}** open positions:\n\n`;
            positions.forEach(p => {
                const sym = p.symbol || 'N/A';
                const qty = p.quantity ?? p.qty ?? 0;
                const mv  = p.marketValue || 0;
                const pnl = p.dayPnl || 0;
                r += `• **${sym}** — ${qty} units, Mkt Value: $${mv.toLocaleString()}, Day P&L: $${pnl.toFixed(2)}\n`;
            });
            return r;
        }
        return 'You have no open positions right now.';
    }

    if (q.includes('equity') || q.includes('portfolio') || q.includes('value') || q.includes('balance')) {
        if (accountInfo) {
            return `📊 **Account Summary:**\n• Equity: $${accountInfo.equity?.toLocaleString() || 'N/A'}\n• Cash: $${accountInfo.cashBalance?.toLocaleString() || 'N/A'}\n• Long Value: $${accountInfo.longMarketValue?.toLocaleString() || '0'}\n• Short Value: $${Math.abs(accountInfo.shortMarketValue || 0).toLocaleString()}`;
        }
    }

    if (q.includes('trade') || q.includes('recent') || q.includes('transaction') || q.includes('best') || q.includes('worst') || q.includes('market') || q.includes('nvda') || q.includes('aapl') || q.includes('spx') || q.includes('spy') || q.includes('vix') || q.includes('fed') || q.includes('rate') || q.includes('bought') || q.includes('sold')) {
        if (trades.length > 0) {
            let r = `Here are your recent trades:\n\n`;
            trades.slice(0, 8).forEach(t => {
                const date = t.date ? new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
                // Rich context has legs[]; live context has symbol/instruction
                if (t.legs?.length > 0) {
                    const firstLeg = t.legs[0];
                    const legStr = t.legs.length > 1 ? ` (${t.legs.length} legs)` : '';
                    const sym = firstLeg.symbol || firstLeg.underlyingSymbol || '??';
                    const metaStr = t.meta ? ` [VIX: ${t.meta.vix ?? '?'}, ${t.meta.vixRegime || ''}${t.meta.isFomcDay ? ', FOMC DAY' : ''}]` : '';
                    r += `• ${date} — **${sym}** ${firstLeg.instruction} ${firstLeg.qty} @ $${firstLeg.price?.toFixed(2)}${legStr} · Net: $${(t.netAmount || 0).toFixed(2)}${metaStr}\n`;
                } else {
                    r += `• ${date} — **${t.symbol || '??'}** ${t.instruction || ''} ${t.quantity || ''} @ $${(t.price || 0).toFixed(2)} · Net: $${(t.netAmount || 0).toFixed(2)}\n`;
                }
            });
            if (trades.length > 8) r += `\n_...and ${trades.length - 8} more trades_`;
            return r;
        }
        return 'No recent trades found. Try clicking **Sync Trades** on the Overview page first.';
    }

    // Default summary
    return `Here's a quick summary:\n• Equity: $${accountInfo?.equity?.toLocaleString() || 'N/A'}\n• Positions: ${positions.length}\n• Recent trades: ${trades.length}\n\nAsk me about specific positions, trades, or your portfolio!`;
}

export function useChat() {
    const ctx = useContext(ChatContext);
    if (!ctx) throw new Error('useChat must be used within ChatProvider');
    return ctx;
}
