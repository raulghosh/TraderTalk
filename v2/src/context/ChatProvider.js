'use client';
import { createContext, useContext, useReducer } from 'react';
import { trades, getTradesBySymbol, getTradesByRegime, getOpenTrades, getClosedTrades } from '@/lib/mockData';

const ChatContext = createContext();

const initialState = {
    messages: [
        {
            id: 'msg-0',
            role: 'assistant',
            content: `Welcome to Plasma Trading Memory! 🧠\n\nI can help you explore your trading history with enriched context. Try asking:\n\n📊 "What was the market like when I bought NVDA?"\n📰 "What news was breaking when I sold SPY puts?"\n📈 "Show my trades during high VIX"\n🏦 "What was the fed rate when I entered my SPY position?"\n🎯 "Which trades did I make during risk-off periods?"\n💰 "Show my best trades"\n\nI have ${trades.length} trades in your journal, ready to explore.`,
            timestamp: new Date().toISOString(),
            type: 'text',
        },
    ],
    isLoading: false,
};

// --- RAG: Parse user query and find relevant trades ---
function searchTrades(query) {
    const q = query.toLowerCase();
    let results = [];
    let searchType = 'general';

    // Symbol-based search
    const symbols = ['SPY', 'TSLA', 'NVDA', 'AAPL', 'AMZN', 'META', 'MSFT', 'QQQ'];
    const matchedSymbol = symbols.find(s => q.includes(s.toLowerCase()));
    if (matchedSymbol) {
        results = getTradesBySymbol(matchedSymbol);
        searchType = 'symbol';
    }

    // Regime-based search
    if (q.includes('bull') || q.includes('rally')) {
        results = getTradesByRegime('Bull');
        searchType = 'regime';
    } else if (q.includes('risk-off') || q.includes('risk off') || q.includes('pullback') || q.includes('crash') || q.includes('selloff')) {
        results = getTradesByRegime('Risk-Off');
        searchType = 'regime';
    } else if (q.includes('low vol') || q.includes('grind') || q.includes('quiet') || q.includes('calm')) {
        results = getTradesByRegime('Low Vol');
        searchType = 'regime';
    } else if (q.includes('sideways') || q.includes('chop') || q.includes('range')) {
        results = getTradesByRegime('Sideways');
        searchType = 'regime';
    }

    // VIX-based search
    if (q.includes('high vix') || q.includes('vix above') || q.includes('volatile') || q.includes('high volatility')) {
        results = trades.filter(t => t.context.market.vix > 17);
        searchType = 'vix';
    } else if (q.includes('low vix') || q.includes('low volatility')) {
        results = trades.filter(t => t.context.market.vix < 15);
        searchType = 'vix';
    }

    // Performance-based search
    if (q.includes('best') || q.includes('winners') || q.includes('profitable')) {
        results = trades.filter(t => t.pnl > 0).sort((a, b) => b.pnl - a.pnl);
        searchType = 'performance';
    } else if (q.includes('worst') || q.includes('losers') || q.includes('loss')) {
        results = trades.filter(t => t.pnl < 0).sort((a, b) => a.pnl - b.pnl);
        searchType = 'performance';
    }

    // Status search
    if (q.includes('open') && (q.includes('position') || q.includes('trade'))) {
        results = getOpenTrades();
        searchType = 'status';
    } else if (q.includes('closed') && (q.includes('position') || q.includes('trade'))) {
        results = getClosedTrades();
        searchType = 'status';
    }

    // Interest rate / fed search
    if (q.includes('fed') || q.includes('rate') || q.includes('interest')) {
        searchType = 'rates';
        if (results.length === 0) results = [...trades];
    }

    // News search
    if (q.includes('news') || q.includes('headline') || q.includes('what was happening') || q.includes('what happened')) {
        searchType = 'news';
        if (results.length === 0 && matchedSymbol) results = getTradesBySymbol(matchedSymbol);
        if (results.length === 0) results = [...trades];
    }

    // Geopolitical search
    if (q.includes('geopolitical') || q.includes('geo') || q.includes('war') || q.includes('tariff') || q.includes('china')) {
        searchType = 'geopolitical';
        if (results.length === 0) results = [...trades];
    }

    // Market / macro search
    if (q.includes('market') || q.includes('macro') || q.includes('condition') || q.includes('environment') || q.includes('when i')) {
        searchType = 'market';
        if (results.length === 0 && matchedSymbol) results = getTradesBySymbol(matchedSymbol);
        if (results.length === 0) results = [...trades].slice(0, 5);
    }

    // Fallback: if nothing matched specifically
    if (results.length === 0) {
        results = [...trades].slice(0, 5);
        searchType = 'general';
    }

    return { results, searchType };
}

// --- Generate contextual response ---
function generateResponse(query, { results, searchType }) {
    if (results.length === 0) {
        return "I couldn't find any trades matching your query. Try asking about a specific symbol (NVDA, TSLA, SPY), market regime (bull rally, risk-off), or time period.";
    }

    let response = '';

    switch (searchType) {
        case 'symbol': {
            const sym = results[0].symbol;
            response = `📊 **Your ${sym} Trades** (${results.length} found)\n\n`;
            results.forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toLocaleString()}` : `-$${Math.abs(t.pnl).toLocaleString()}`;
                response += `**${t.strategy}** — ${date}\n`;
                response += `${t.instrument} | P&L: ${pnlStr} (${t.pnlPct}%) | Status: ${t.status}\n`;
                response += `🏷️ Regime: ${t.context.regime} | VIX: ${t.context.market.vix} | SPY: $${t.context.market.spy}\n`;
                response += `📰 ${t.context.news[0].headline}\n\n`;
            });
            break;
        }

        case 'regime': {
            const regime = results[0]?.context.regime || 'various';
            response = `🏷️ **Trades During "${regime}" Periods** (${results.length} found)\n\n`;
            const totalPnl = results.reduce((s, t) => s + t.pnl, 0);
            response += `Net P&L: ${totalPnl >= 0 ? '+' : ''}$${totalPnl.toLocaleString()}\n\n`;
            results.forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toLocaleString()}` : `-$${Math.abs(t.pnl).toLocaleString()}`;
                response += `${t.symbol} ${t.strategy} (${date}) — ${pnlStr}\n`;
            });
            break;
        }

        case 'vix': {
            const high = query.toLowerCase().includes('high');
            response = `📈 **Trades During ${high ? 'High' : 'Low'} VIX Environments** (${results.length} found)\n\n`;
            results.forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toLocaleString()}` : `-$${Math.abs(t.pnl).toLocaleString()}`;
                response += `**${t.symbol} ${t.strategy}** (${date}) — VIX: ${t.context.market.vix} | ${pnlStr}\n`;
                response += `Regime: ${t.context.regime} | IV Rank: ${t.context.positioning.ivRank}\n\n`;
            });
            break;
        }

        case 'performance': {
            const best = query.toLowerCase().includes('best') || query.toLowerCase().includes('winner');
            response = `${best ? '🏆' : '📉'} **Your ${best ? 'Best' : 'Worst'} Trades**\n\n`;
            results.slice(0, 5).forEach((t, i) => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toLocaleString()}` : `-$${Math.abs(t.pnl).toLocaleString()}`;
                response += `${i + 1}. **${t.symbol} ${t.strategy}** (${date}) — ${pnlStr} (${t.pnlPct}%)\n`;
                response += `   Regime: ${t.context.regime} | VIX: ${t.context.market.vix}\n`;
            });
            break;
        }

        case 'rates': {
            response = `🏦 **Interest Rate Environment Across Your Trades**\n\n`;
            response += `| Trade | Date | Fed Rate | 10Y Yield | Regime |\n`;
            response += `|-------|------|----------|-----------|--------|\n`;
            results.forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                response += `| ${t.symbol} ${t.strategy} | ${date} | ${t.context.market.fedFundsRate}% | ${t.context.market.tenYearYield}% | ${t.context.regime} |\n`;
            });
            break;
        }

        case 'news': {
            response = `📰 **News Headlines Around Your Trades**\n\n`;
            results.slice(0, 6).forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                response += `**${t.symbol} ${t.strategy}** (${date}):\n`;
                t.context.news.forEach(n => {
                    const icon = n.sentiment === 'bullish' ? '🟢' : n.sentiment === 'bearish' ? '🔴' : '🟡';
                    response += `${icon} ${n.headline} — *${n.source}*\n`;
                });
                response += '\n';
            });
            break;
        }

        case 'geopolitical': {
            response = `🌍 **Geopolitical Context Across Your Trades**\n\n`;
            results.slice(0, 6).forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                response += `**${t.symbol}** (${date}): ${t.context.geopolitical}\n\n`;
            });
            break;
        }

        case 'market': {
            response = `📊 **Market Conditions at Trade Entry**\n\n`;
            results.slice(0, 6).forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toLocaleString()}` : `-$${Math.abs(t.pnl).toLocaleString()}`;
                response += `**${t.symbol} ${t.strategy}** (${date}) — ${pnlStr}\n`;
                response += `SPY: $${t.context.market.spy} (${t.context.market.spyChange >= 0 ? '+' : ''}${t.context.market.spyChange}%) | VIX: ${t.context.market.vix} | 10Y: ${t.context.market.tenYearYield}% | Fed: ${t.context.market.fedFundsRate}%\n`;
                response += `Regime: ${t.context.regime}\n`;
                response += `📰 ${t.context.news[0].headline}\n\n`;
            });
            break;
        }

        case 'status': {
            const open = results[0]?.status === 'open';
            response = `${open ? '🟢' : '🔵'} **${open ? 'Open' : 'Closed'} Positions** (${results.length})\n\n`;
            const totalPnl = results.reduce((s, t) => s + t.pnl, 0);
            response += `Total P&L: ${totalPnl >= 0 ? '+' : ''}$${totalPnl.toLocaleString()}\n\n`;
            results.forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toLocaleString()}` : `-$${Math.abs(t.pnl).toLocaleString()}`;
                response += `**${t.symbol}** ${t.strategy} (${date}) — ${pnlStr} (${t.pnlPct}%)\n`;
            });
            break;
        }

        default: {
            response = `Here are your most recent trades:\n\n`;
            results.forEach(t => {
                const date = new Date(t.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const pnlStr = t.pnl >= 0 ? `+$${t.pnl.toLocaleString()}` : `-$${Math.abs(t.pnl).toLocaleString()}`;
                response += `**${t.symbol} ${t.strategy}** (${date}) — ${pnlStr} | ${t.context.regime}\n`;
            });
            response += `\nTry asking about a specific symbol, regime, or "what was the market like when I bought NVDA?"`;
        }
    }

    return response;
}

function chatReducer(state, action) {
    switch (action.type) {
        case 'ADD_MESSAGE':
            return { ...state, messages: [...state.messages, action.payload] };
        case 'SET_LOADING':
            return { ...state, isLoading: action.payload };
        case 'CLEAR':
            return { ...initialState, messages: [initialState.messages[0]] };
        default:
            return state;
    }
}

export function ChatProvider({ children }) {
    const [state, dispatch] = useReducer(chatReducer, initialState);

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

        // Simulate AI thinking delay
        await new Promise(resolve => setTimeout(resolve, 600 + Math.random() * 800));

        // RAG: search enriched trades and generate response
        const searchResults = searchTrades(text);
        const response = generateResponse(text, searchResults);

        const assistantMsg = {
            id: `msg-${Date.now()}-resp`,
            role: 'assistant',
            content: response,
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

export function useChat() {
    const ctx = useContext(ChatContext);
    if (!ctx) throw new Error('useChat must be used within ChatProvider');
    return ctx;
}
