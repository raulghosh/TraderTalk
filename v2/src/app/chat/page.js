'use client';
import { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, RotateCcw, User } from 'lucide-react';
import { useChat } from '@/context/ChatProvider';

const hints = [
    'What was the market like when I bought NVDA?',
    'Show my trades during high VIX',
    'What news was breaking when I sold SPY puts?',
    'Which trades were during risk-off periods?',
    'Show my best trades',
    'What was the fed rate across my trades?',
    'Show my open positions',
    'Tell me about my TSLA trades',
];

export default function ChatPage() {
    const { messages, isLoading, sendMessage, clearChat } = useChat();
    const [input, setInput] = useState('');
    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isLoading]);

    const handleSend = () => {
        if (!input.trim() || isLoading) return;
        sendMessage(input.trim());
        setInput('');
    };

    const handleHint = (hint) => {
        sendMessage(hint);
    };

    return (
        <div className="chat-container">
            <div className="chat-messages">
                {messages.map((msg) => (
                    <div key={msg.id} className={`chat-message ${msg.role}`}>
                        <div className={`chat-avatar ${msg.role}`}>
                            {msg.role === 'assistant' ? <Sparkles size={16} /> : <User size={16} />}
                        </div>
                        <div className="chat-bubble">
                            {msg.content}
                        </div>
                    </div>
                ))}
                {isLoading && (
                    <div className="chat-message assistant">
                        <div className="chat-avatar assistant"><Sparkles size={16} /></div>
                        <div className="chat-bubble">
                            <div className="chat-typing">
                                <span /><span /><span />
                            </div>
                        </div>
                    </div>
                )}
                <div ref={messagesEndRef} />
            </div>

            <div className="chat-input-area">
                <div className="chat-input-wrapper">
                    <Sparkles size={18} style={{ color: 'var(--accent-primary)', flexShrink: 0 }} />
                    <input
                        ref={inputRef}
                        className="chat-input"
                        placeholder="Ask about your trades, market conditions, or news..."
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSend()}
                    />
                    <button className="topbar-btn" onClick={clearChat} title="Clear chat" style={{ background: 'transparent', border: 'none' }}>
                        <RotateCcw size={14} />
                    </button>
                    <button
                        className="chat-send-btn"
                        onClick={handleSend}
                        disabled={!input.trim() || isLoading}
                    >
                        <Send size={16} />
                    </button>
                </div>
                <div className="chat-hints">
                    {hints.map((hint, i) => (
                        <button key={i} className="chat-hint" onClick={() => handleHint(hint)}>
                            {hint}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
