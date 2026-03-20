'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
    ShieldCheck, Server, AlertCircle, CheckCircle2, Lock,
    ExternalLink, Loader2, XCircle, Zap
} from 'lucide-react';

// useSearchParams must live inside a Suspense boundary
function IntegrationsContent() {
    const [connected, setConnected] = useState(false);
    const [checking, setChecking] = useState(true);
    const searchParams = useSearchParams();
    const status = searchParams.get('status');
    const errorMsg = searchParams.get('message');

    // Check connection status on mount
    useEffect(() => {
        checkStatus();
    }, []);

    const checkStatus = async () => {
        setChecking(true);
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 5000);
            const res = await fetch('/api/schwab/status', { signal: controller.signal });
            clearTimeout(timeout);
            const data = await res.json();
            setConnected(data.connected);
        } catch {
            setConnected(false);
        } finally {
            setChecking(false);
        }
    };

    const handleConnect = () => {
        // Redirect to Schwab OAuth login
        window.location.href = '/api/schwab/login';
    };

    const handleDisconnect = async () => {
        await fetch('/api/schwab/logout', { method: 'POST' });
        setConnected(false);
    };

    return (
        <div>
            <div className="page-header">
                <div>
                    <h1 className="page-title">Integrations</h1>
                    <p className="page-subtitle">Connect your brokerage to enrich your trading memory with live data</p>
                </div>
            </div>

            {/* Status Banner */}
            {status === 'success' && (
                <div style={{
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    borderRadius: 8,
                    padding: '12px 16px',
                    marginBottom: 'var(--space-lg)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    color: '#10b981',
                    fontSize: 13,
                }}>
                    <CheckCircle2 size={16} />
                    Successfully connected to Schwab! Your account data is now available.
                </div>
            )}

            {status === 'error' && (
                <div style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    borderRadius: 8,
                    padding: '12px 16px',
                    marginBottom: 'var(--space-lg)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    color: '#ef4444',
                    fontSize: 13,
                }}>
                    <XCircle size={16} />
                    Connection failed: {errorMsg || 'Unknown error'}. Please try again.
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: 'var(--space-lg)' }}>
                {/* Schwab Integration Card */}
                <div className="card" style={{ overflow: 'hidden' }}>
                    <div style={{
                        background: 'linear-gradient(135deg, rgba(0,161,228,0.1), rgba(0,161,228,0.02))',
                        borderBottom: '1px solid var(--border-subtle)',
                        padding: '20px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{
                                width: 44, height: 44, borderRadius: 10,
                                background: 'rgba(0,161,228,0.15)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                color: '#00a1e4',
                            }}>
                                <Server size={22} />
                            </div>
                            <div>
                                <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)' }}>Charles Schwab / thinkorswim</div>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Trader API — Individual</div>
                            </div>
                        </div>
                        {checking ? (
                            <span className="badge" style={{ background: 'rgba(148,163,184,0.1)', color: 'var(--text-muted)', fontSize: 11 }}>
                                <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> Checking...
                            </span>
                        ) : connected ? (
                            <span className="badge badge-green" style={{ fontSize: 11 }}>
                                <CheckCircle2 size={12} /> Connected
                            </span>
                        ) : (
                            <span className="badge" style={{ background: 'rgba(148,163,184,0.1)', color: 'var(--text-muted)', fontSize: 11 }}>
                                Disconnected
                            </span>
                        )}
                    </div>

                    <div style={{ padding: '20px' }}>
                        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, margin: '0 0 16px' }}>
                            Connect your Schwab brokerage account to pull your real trading history, positions, and account balances into Plasma. Your trade data will be enriched with market context for conversational recall.
                        </p>

                        {!connected && (
                            <div style={{
                                background: 'var(--bg-tertiary)',
                                borderRadius: 8,
                                padding: '16px',
                                border: '1px solid var(--border-subtle)',
                                marginBottom: 16,
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, color: '#6366f1', fontSize: 11, textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px' }}>
                                    <Lock size={12} /> OAuth 2.0 Secure Flow
                                </div>
                                <ul style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.8, margin: 0, paddingLeft: 16 }}>
                                    <li>You will be redirected to Schwab's login page</li>
                                    <li>Authorize Plasma to read account data</li>
                                    <li>Your credentials are never stored — only encrypted tokens</li>
                                    <li>Sessions expire every 30 minutes (auto-refreshed)</li>
                                </ul>
                            </div>
                        )}

                        {connected && (
                            <div style={{
                                background: 'rgba(16, 185, 129, 0.05)',
                                borderRadius: 8,
                                padding: '16px',
                                border: '1px solid rgba(16, 185, 129, 0.15)',
                                marginBottom: 16,
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, color: '#10b981', fontSize: 12, fontWeight: 600 }}>
                                    <Zap size={14} /> Live Connection Active
                                </div>
                                <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.6 }}>
                                    Your account data and trade history are being pulled from Schwab. Visit the Dashboard or Trade Journal to see your live positions.
                                </p>
                            </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                            <a
                                href="https://developer.schwab.com/"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
                            >
                                <ExternalLink size={13} /> Dev Portal
                            </a>
                            {connected ? (
                                <button
                                    onClick={handleDisconnect}
                                    className="btn-secondary"
                                    style={{ color: '#ef4444', fontSize: 13 }}
                                >
                                    Disconnect
                                </button>
                            ) : (
                                <button
                                    onClick={handleConnect}
                                    className="btn-primary"
                                    style={{ fontSize: 13, background: '#00a1e4', borderColor: '#00a1e4' }}
                                    disabled={checking}
                                >
                                    Connect to Schwab
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* Gemini AI Card */}
                <div className="card" style={{ overflow: 'hidden' }}>
                    <div style={{
                        background: 'linear-gradient(135deg, rgba(99,102,241,0.1), rgba(99,102,241,0.02))',
                        borderBottom: '1px solid var(--border-subtle)',
                        padding: '20px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{
                                width: 44, height: 44, borderRadius: 10,
                                background: 'rgba(99,102,241,0.15)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                color: '#6366f1',
                            }}>
                                <ShieldCheck size={22} />
                            </div>
                            <div>
                                <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)' }}>Google Gemini</div>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>AI Chat Engine — gemini-2.0-flash</div>
                            </div>
                        </div>
                        <span className="badge badge-green" style={{ fontSize: 11 }}>
                            <CheckCircle2 size={12} /> Configured via .env
                        </span>
                    </div>
                    <div style={{ padding: '20px' }}>
                        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, margin: '0 0 16px' }}>
                            Gemini powers the "Ask Plasma" chat interface. Your API key is configured via the <code style={{ fontSize: 12, color: '#6366f1' }}>.env.local</code> file and never exposed to the browser.
                        </p>
                        <div style={{
                            background: 'var(--bg-tertiary)',
                            borderRadius: 8,
                            padding: '12px 16px',
                            border: '1px solid var(--border-subtle)',
                            fontSize: 12,
                            color: 'var(--text-muted)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                        }}>
                            <AlertCircle size={14} />
                            Set <code style={{ color: 'var(--text-primary)' }}>GEMINI_API_KEY</code> in .env.local to enable AI chat.
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function IntegrationsPage() {
    return (
        <Suspense fallback={<div style={{ padding: 40, color: 'var(--text-muted)', fontSize: 14 }}>Loading…</div>}>
            <IntegrationsContent />
        </Suspense>
    );
}
