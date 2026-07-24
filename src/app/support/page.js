'use client';
import { useState, useEffect, useRef } from 'react';
import {
    MessageSquare, Ticket, HelpCircle, ChevronDown, ChevronRight,
    Send, Phone, Mail, AlertTriangle, Plus, X, Loader2,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// ── FAQ Data ──────────────────────────────────────────────────────────────

const FAQ_ITEMS = [
    {
        category: 'Getting Started',
        items: [
            {
                q: 'How do I connect my Schwab brokerage account?',
                a: 'Go to **Settings → Integrations** and click "Connect Schwab." You\'ll be redirected to Schwab\'s OAuth page to authorize access. You need a Schwab developer app (API key + secret) configured in your `.env.local` file.',
            },
            {
                q: 'Can I use Plasma without connecting a brokerage?',
                a: 'Yes! Charts, Strategy Lab, paper trading (via Alpaca), and the AI chatbot all work without Schwab. The dashboard and positions pages will show limited data until you connect.',
            },
            {
                q: 'How do I switch LLM providers?',
                a: 'Open the **Ask Plasma** chat panel (sparkle icon) and use the model selector dropdown at the top. You can choose between Gemini, OpenAI, and Anthropic. Add your API keys in **Profile → API Keys**.',
            },
        ],
    },
    {
        category: 'Options Analysis',
        items: [
            {
                q: 'How do I view an options chain?',
                a: 'Navigate to **Options Chain** in the sidebar, enter a symbol (e.g., SPY), and select an expiration date. You can also ask Plasma: "show me the options chain for AAPL."',
            },
            {
                q: 'What analysis tools does the AI chatbot have?',
                a: 'Ask Plasma can perform: **vol surface** analysis, **delta skew** (25d/10d), **butterfly** (smile curvature), **forward vol** (term structure), **vol richness** (IV vs realized), **max pain**, **put/call ratio**, **OI pinning**, and **unusual volume** detection. Just describe what you want in natural language.',
            },
            {
                q: 'How is IV Rank calculated?',
                a: 'IV Rank = (Current IV - 52-week Low IV) / (52-week High IV - 52-week Low IV) × 100. Plasma builds this from daily ATM IV snapshots. If you see "N/A," it means fewer than 20 snapshots have been collected — the data builds over time.',
            },
            {
                q: 'Can Plasma recommend trades?',
                a: 'No. Plasma has guardrails that prevent unsolicited trade recommendations. It will freely analyze positions, compute Greeks, show chains, and explain strategies — but it won\'t tell you what to buy or sell. The one exception: if you ask about hedging your existing positions, it can suggest hedging approaches.',
            },
        ],
    },
    {
        category: 'Integrations',
        items: [
            {
                q: 'What is paper trading?',
                a: 'Paper trading lets you simulate trades with virtual money using real market prices. Plasma uses **Alpaca** for paper trading (equity/ETF only). Ask Plasma: "paper trade 10 shares of SPY" to try it.',
            },
            {
                q: 'What data sources does Plasma use?',
                a: '**Schwab** for live positions, options chains, and account data. **Alpaca** for paper trading and historical price bars (5+ years). **FRED** for macro economic data. **multpl.com** for S&P 500 P/E and dividend yield.',
            },
        ],
    },
    {
        category: 'Troubleshooting',
        items: [
            {
                q: 'The dashboard shows no data',
                a: 'This usually means Schwab is not connected. Go to **Settings → Integrations** and connect your Schwab account. Some widgets (VIX, market vitals) will still show data from fallback sources.',
            },
            {
                q: 'The AI chatbot is not responding',
                a: 'Check that you have a valid LLM API key configured. Go to **Profile → API Keys** and verify your Gemini (or OpenAI/Anthropic) key is set. Also check your browser console for errors.',
            },
            {
                q: 'Charts are blank or not loading',
                a: 'Try refreshing the page. If the issue persists, ensure the symbol is valid and that either Schwab or Alpaca is connected for price data.',
            },
        ],
    },
];

// ── Ticket Status Badges ──────────────────────────────────────────────────

const STATUS_COLORS = {
    'open':        { bg: '#422006', color: '#fbbf24', label: 'Open' },
    'in-progress': { bg: '#1e3a5f', color: '#60a5fa', label: 'In Progress' },
    'resolved':    { bg: '#14532d', color: '#4ade80', label: 'Resolved' },
    'escalated':   { bg: '#450a0a', color: '#f87171', label: 'Escalated' },
};

const CATEGORIES = ['account', 'trading', 'technical', 'billing', 'other'];
const PRIORITIES = ['low', 'medium', 'high', 'critical'];

// ── Main Page ─────────────────────────────────────────────────────────────

export default function SupportPage() {
    const [activeTab, setActiveTab] = useState('faq');

    const tabs = [
        { id: 'faq',     label: 'FAQ',          icon: HelpCircle },
        { id: 'chat',    label: 'Chat Support',  icon: MessageSquare },
        { id: 'tickets', label: 'My Tickets',    icon: Ticket },
    ];

    return (
        <div className="support-page">
            <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 20 }}>Help & Support</h1>

            {/* Tabs */}
            <div className="support-tabs">
                {tabs.map(tab => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.id}
                            className={`support-tab ${activeTab === tab.id ? 'support-tab--active' : ''}`}
                            onClick={() => setActiveTab(tab.id)}
                        >
                            <Icon size={16} />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Tab Content */}
            <div className="support-tab-content">
                {activeTab === 'faq'     && <FaqSection />}
                {activeTab === 'chat'    && <SupportChat />}
                {activeTab === 'tickets' && <TicketSection />}
            </div>
        </div>
    );
}

// ── FAQ Section ───────────────────────────────────────────────────────────

function FaqSection() {
    const [openItems, setOpenItems] = useState(new Set());

    const toggle = (key) => {
        setOpenItems(prev => {
            const next = new Set(prev);
            next.has(key) ? next.delete(key) : next.add(key);
            return next;
        });
    };

    return (
        <div className="faq-section">
            {FAQ_ITEMS.map((cat) => (
                <div key={cat.category} style={{ marginBottom: 24 }}>
                    <h3 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12, color: 'var(--accent-primary)' }}>
                        {cat.category}
                    </h3>
                    {cat.items.map((item, i) => {
                        const key = `${cat.category}-${i}`;
                        const isOpen = openItems.has(key);
                        return (
                            <div key={key} className="faq-item">
                                <button className="faq-question" onClick={() => toggle(key)}>
                                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    <span>{item.q}</span>
                                </button>
                                {isOpen && (
                                    <div className="faq-answer">
                                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.a}</ReactMarkdown>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

// ── Support Chat ──────────────────────────────────────────────────────────

function SupportChat() {
    const [messages, setMessages] = useState([
        { role: 'assistant', content: "Hi! I'm the Plasma Support Assistant. I can help with app navigation, features, troubleshooting, and general questions about the platform. What can I help you with?" },
    ]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [sessionId, setSessionId] = useState(null);
    const [showEscalation, setShowEscalation] = useState(false);
    const [showTicketForm, setShowTicketForm] = useState(false);
    const scrollRef = useRef(null);

    useEffect(() => {
        scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const sendMessage = async () => {
        const text = input.trim();
        if (!text || loading) return;

        const userMsg = { role: 'user', content: text };
        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setLoading(true);
        setShowEscalation(false);

        try {
            const history = messages.filter(m => m.role !== 'system');
            const res = await fetch('/api/support/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text, sessionId, history }),
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error || 'Failed to get response');

            if (data.sessionId && !sessionId) setSessionId(data.sessionId);

            setMessages(prev => [...prev, { role: 'assistant', content: data.response }]);

            if (data.suggestEscalation) {
                setShowEscalation(true);
            }
        } catch (err) {
            setMessages(prev => [...prev, { role: 'assistant', content: `Sorry, I encountered an error: ${err.message}. Please try again or contact support directly.` }]);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="support-chat">
            {/* Messages */}
            <div className="support-chat__messages">
                {messages.map((msg, i) => (
                    <div key={i} className={`support-chat__msg support-chat__msg--${msg.role}`}>
                        {msg.role === 'assistant' ? (
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                        ) : (
                            <span>{msg.content}</span>
                        )}
                    </div>
                ))}
                {loading && (
                    <div className="support-chat__msg support-chat__msg--assistant">
                        <Loader2 size={16} className="spin" /> Thinking...
                    </div>
                )}
                {showEscalation && <EscalationCard onCreateTicket={() => setShowTicketForm(true)} />}
                <div ref={scrollRef} />
            </div>

            {/* Input */}
            <div className="support-chat__input-row">
                <input
                    className="form-input"
                    placeholder="Describe your issue..."
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
                    disabled={loading}
                />
                <button className="btn-primary" onClick={sendMessage} disabled={loading || !input.trim()}>
                    <Send size={16} />
                </button>
            </div>

            {/* Ticket Form Modal */}
            {showTicketForm && (
                <TicketFormModal
                    chatTranscript={messages}
                    onClose={() => setShowTicketForm(false)}
                    defaultDescription={messages.filter(m => m.role === 'user').map(m => m.content).join('\n')}
                />
            )}
        </div>
    );
}

// ── Escalation Card ───────────────────────────────────────────────────────

function EscalationCard({ onCreateTicket }) {
    return (
        <div className="escalation-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <AlertTriangle size={18} color="#fbbf24" />
                <strong>Need more help?</strong>
            </div>
            <p style={{ fontSize: 13, marginBottom: 16, color: 'var(--text-secondary)' }}>
                It looks like I wasn&apos;t able to fully resolve your question. Here are other ways to get help:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <a href="mailto:support@plasma.trade" className="escalation-link">
                    <Mail size={16} /> support@plasma.trade
                </a>
                <a href="tel:+18007527621" className="escalation-link">
                    <Phone size={16} /> 1-800-752-7621
                </a>
                <button className="btn-primary" onClick={onCreateTicket} style={{ marginTop: 4 }}>
                    <Ticket size={16} /> Create a Support Ticket
                </button>
            </div>
        </div>
    );
}

// ── Ticket Section ────────────────────────────────────────────────────────

function TicketSection() {
    const [tickets, setTickets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);

    useEffect(() => {
        fetchTickets();
    }, []);

    const fetchTickets = async () => {
        try {
            const res = await fetch('/api/support/tickets');
            const data = await res.json();
            setTickets(data.tickets || []);
        } catch (err) {
            console.error('Failed to fetch tickets:', err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="ticket-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 style={{ fontSize: 15, fontWeight: 600 }}>Your Tickets</h3>
                <button className="btn-primary" onClick={() => setShowForm(true)} style={{ fontSize: 13 }}>
                    <Plus size={14} /> New Ticket
                </button>
            </div>

            {loading ? (
                <p style={{ color: 'var(--text-secondary)' }}>Loading tickets...</p>
            ) : tickets.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)' }}>
                    <Ticket size={32} style={{ opacity: 0.3, marginBottom: 12 }} />
                    <p>No tickets yet. Create one if you need help!</p>
                </div>
            ) : (
                <div className="ticket-list">
                    {tickets.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(t => {
                        const badge = STATUS_COLORS[t.status] || STATUS_COLORS['open'];
                        return (
                            <div key={t.id} className="ticket-item">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontWeight: 500, fontSize: 14 }}>{t.subject}</span>
                                    <span className="ticket-badge" style={{ background: badge.bg, color: badge.color }}>
                                        {badge.label}
                                    </span>
                                </div>
                                <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.4 }}>
                                    {t.description.slice(0, 120)}{t.description.length > 120 ? '...' : ''}
                                </p>
                                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 6, display: 'flex', gap: 12 }}>
                                    <span>Category: {t.category}</span>
                                    <span>Priority: {t.priority}</span>
                                    <span>Created: {new Date(t.createdAt).toLocaleDateString()}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {showForm && (
                <TicketFormModal
                    onClose={() => { setShowForm(false); fetchTickets(); }}
                />
            )}
        </div>
    );
}

// ── Ticket Form Modal ─────────────────────────────────────────────────────

function TicketFormModal({ onClose, chatTranscript = null, defaultDescription = '' }) {
    const [subject, setSubject] = useState('');
    const [description, setDescription] = useState(defaultDescription);
    const [category, setCategory] = useState('technical');
    const [priority, setPriority] = useState('medium');
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    const handleSubmit = async () => {
        if (!subject.trim() || !description.trim()) return;
        setSubmitting(true);

        try {
            const res = await fetch('/api/support/tickets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    subject: subject.trim(),
                    description: description.trim(),
                    category,
                    priority,
                    chatTranscript: chatTranscript?.map(m => ({ role: m.role, content: m.content })) || null,
                }),
            });

            if (!res.ok) throw new Error('Failed to create ticket');
            setSubmitted(true);
            setTimeout(() => onClose(), 1500);
        } catch (err) {
            console.error('Failed to submit ticket:', err);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="ticket-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="ticket-modal">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 600 }}>New Support Ticket</h3>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
                        <X size={18} />
                    </button>
                </div>

                {submitted ? (
                    <div style={{ textAlign: 'center', padding: 20 }}>
                        <p style={{ color: '#4ade80', fontWeight: 500 }}>Ticket submitted successfully!</p>
                    </div>
                ) : (
                    <>
                        <div className="ticket-form-field">
                            <label>Subject</label>
                            <input
                                className="form-input"
                                placeholder="Brief summary of the issue"
                                value={subject}
                                onChange={e => setSubject(e.target.value)}
                            />
                        </div>

                        <div className="ticket-form-field">
                            <label>Description</label>
                            <textarea
                                className="form-input"
                                placeholder="Describe the issue in detail..."
                                rows={4}
                                value={description}
                                onChange={e => setDescription(e.target.value)}
                                style={{ resize: 'vertical' }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: 12 }}>
                            <div className="ticket-form-field" style={{ flex: 1 }}>
                                <label>Category</label>
                                <select className="form-input" value={category} onChange={e => setCategory(e.target.value)}>
                                    {CATEGORIES.map(c => <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>)}
                                </select>
                            </div>
                            <div className="ticket-form-field" style={{ flex: 1 }}>
                                <label>Priority</label>
                                <select className="form-input" value={priority} onChange={e => setPriority(e.target.value)}>
                                    {PRIORITIES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
                                </select>
                            </div>
                        </div>

                        {chatTranscript && (
                            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>
                                Chat transcript will be attached to this ticket.
                            </p>
                        )}

                        <button
                            className="btn-primary"
                            onClick={handleSubmit}
                            disabled={submitting || !subject.trim() || !description.trim()}
                            style={{ width: '100%', marginTop: 16, padding: '10px 0' }}
                        >
                            {submitting ? 'Submitting...' : 'Submit Ticket'}
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
