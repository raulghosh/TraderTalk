'use client';
import { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, X, RotateCcw, User, ChevronDown } from 'lucide-react';
import { useChat } from '@/context/ChatProvider';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import ArtifactCard from '@/components/viz/ArtifactCard';

const quickHints = [
    'Show my positions',
    'What\'s my P&L?',
    'Recent trades',
    'Portfolio Greeks',
];

export default function ChatPanel() {
    const { messages, isLoading, sendMessage, clearChat, pinArtifact, isPanelOpen, togglePanel,
            selectedProvider, selectedModel, availableProviders, selectModel } = useChat();
    const [input,        setInput]        = useState('');
    const [showModels,   setShowModels]   = useState(false);
    const messagesEndRef = useRef(null);
    const inputRef       = useRef(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isLoading]);

    useEffect(() => {
        if (isPanelOpen) {
            setTimeout(() => inputRef.current?.focus(), 300);
        }
    }, [isPanelOpen]);

    const handleSend = () => {
        if (!input.trim() || isLoading) return;
        sendMessage(input.trim());
        setInput('');
    };

    return (
        <>
            {/* Floating toggle button */}
            <button
                className={`chat-toggle-fab ${isPanelOpen ? 'panel-open' : ''}`}
                onClick={togglePanel}
                title={isPanelOpen ? 'Close Plasma' : 'Open Plasma'}
            >
                {isPanelOpen ? <X size={20} /> : <Sparkles size={20} />}
            </button>

            {/* Panel */}
            <aside className={`chat-panel ${isPanelOpen ? 'open' : ''}`}>
                {/* Header */}
                <div className="chat-panel-header">
                    <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Sparkles size={16} style={{ color: 'var(--accent-primary)' }} />
                        Plasma AI
                    </h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {/* Model selector */}
                        <div style={{ position: 'relative' }}>
                            <button
                                onClick={() => setShowModels(!showModels)}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 4,
                                    padding: '3px 8px', borderRadius: 6, fontSize: 11,
                                    background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
                                    color: 'var(--text-muted)', cursor: 'pointer',
                                }}
                            >
                                {selectedModel.split('-')[0]}
                                <ChevronDown size={10} />
                            </button>
                            {showModels && (
                                <div style={{
                                    position: 'absolute', top: '100%', right: 0, zIndex: 100, marginTop: 4,
                                    background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)',
                                    borderRadius: 8, padding: 6, minWidth: 200,
                                    boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
                                }}>
                                    {availableProviders.length === 0 && (
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '4px 8px' }}>No providers configured</div>
                                    )}
                                    {availableProviders.map(p => (
                                        <div key={p.id}>
                                            <div style={{ fontSize: 10, color: 'var(--text-muted)', padding: '4px 8px 2px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                                {p.name} {!p.configured && '(no key)'}
                                            </div>
                                            {p.models.map(m => (
                                                <button key={m} onClick={() => { selectModel(p.id, m); setShowModels(false); }} style={{
                                                    display: 'block', width: '100%', textAlign: 'left',
                                                    padding: '5px 8px', borderRadius: 5, fontSize: 12,
                                                    background: selectedModel === m ? 'var(--accent-primary)' : 'transparent',
                                                    color: selectedModel === m ? 'white' : 'var(--text-secondary)',
                                                    border: 'none', cursor: p.configured ? 'pointer' : 'not-allowed',
                                                    opacity: p.configured ? 1 : 0.5,
                                                }}>
                                                    {m}
                                                </button>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        <button className="chat-panel-close" onClick={clearChat} title="Clear chat">
                            <RotateCcw size={14} />
                        </button>
                        <button className="chat-panel-close" onClick={togglePanel} title="Close panel">
                            <X size={16} />
                        </button>
                    </div>
                </div>

                {/* Messages */}
                <div className="chat-panel-messages">
                    {messages.map((msg) => (
                        <div key={msg.id} style={{
                            display: 'flex',
                            gap: 8,
                            flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                        }}>
                            <div style={{
                                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                background: msg.role === 'assistant'
                                    ? 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))'
                                    : 'var(--bg-tertiary)',
                                color: msg.role === 'assistant' ? 'white' : 'var(--text-secondary)',
                            }}>
                                {msg.role === 'assistant' ? <Sparkles size={13} /> : <User size={13} />}
                            </div>
                            <div className={msg.role === 'assistant' ? 'chat-msg chat-msg--assistant' : 'chat-msg chat-msg--user'}>
                                {msg.role === 'assistant'
                                    ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                                    : msg.content
                                }
                                {msg.artifacts?.map(art => (
                                    <ArtifactCard key={art.id} artifact={art} onPin={pinArtifact} />
                                ))}
                            </div>
                        </div>
                    ))}
                    {isLoading && (
                        <div style={{ display: 'flex', gap: 8 }}>
                            <div style={{
                                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
                                color: 'white',
                            }}>
                                <Sparkles size={13} />
                            </div>
                            <div style={{
                                background: 'var(--bg-tertiary)', padding: '8px 16px',
                                borderRadius: 12, fontSize: 13,
                            }}>
                                <div className="chat-typing"><span /><span /><span /></div>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                {/* Quick hints (show only when few messages) */}
                {messages.length <= 2 && (
                    <div style={{
                        padding: '0 16px 8px', display: 'flex', flexWrap: 'wrap', gap: 6,
                    }}>
                        {quickHints.map((hint, i) => (
                            <button
                                key={i}
                                onClick={() => { sendMessage(hint); }}
                                style={{
                                    padding: '4px 10px', fontSize: 11, borderRadius: 12,
                                    border: '1px solid var(--border-subtle)', background: 'transparent',
                                    color: 'var(--text-muted)', cursor: 'pointer',
                                    transition: 'all 0.15s',
                                }}
                                onMouseOver={e => { e.target.style.borderColor = 'var(--accent-primary)'; e.target.style.color = 'var(--accent-primary)'; }}
                                onMouseOut={e => { e.target.style.borderColor = 'var(--border-subtle)'; e.target.style.color = 'var(--text-muted)'; }}
                            >
                                {hint}
                            </button>
                        ))}
                    </div>
                )}

                {/* Input */}
                <div className="chat-panel-input">
                    <input
                        ref={inputRef}
                        placeholder="Ask Plasma..."
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSend()}
                    />
                    <button onClick={handleSend} disabled={!input.trim() || isLoading}>
                        <Send size={14} />
                    </button>
                </div>
            </aside>
        </>
    );
}
