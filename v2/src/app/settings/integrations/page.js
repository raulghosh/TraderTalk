
'use client';

import { useState } from 'react';
import { ShieldCheck, Server, AlertCircle, CheckCircle2, Lock, ExternalLink } from 'lucide-react';
import { broker } from '@/services/broker';

export default function IntegrationsPage() {
    const [connecting, setConnecting] = useState(false);
    const [connected, setConnected] = useState(false);
    const [apiKey, setApiKey] = useState('');
    const [apiSecret, setApiSecret] = useState('');

    const handleConnect = () => {
        if (!apiKey || !apiSecret) return;

        setConnecting(true);

        // Simulate OAuth flow delay
        setTimeout(() => {
            // In a real app, this would redirect to Schwab's OAuth URL
            // window.location.href = `https://api.schwab.com/oauth/authorize?...`;

            broker.setProvider('SCHWAB');
            setConnected(true);
            setConnecting(false);
        }, 2000);
    };

    const handleDisconnect = () => {
        broker.setProvider('MOCK');
        setConnected(false);
        setApiKey('');
        setApiSecret('');
    };

    return (
        <div className="dashboard-container">
            <header className="mb-8">
                <h1 className="text-3xl font-bold mb-2">Integrations</h1>
                <p className="text-text-secondary">Manage external data sources and broker connections.</p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Schwab Integration Card */}
                <div className="card p-6 border-l-4 border-l-[#00a1e4]"> {/* Schwab Blue */}
                    <div className="flex justify-between items-start mb-6">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-full bg-[#00a1e4]/10 flex items-center justify-center text-[#00a1e4]">
                                <Server size={24} />
                            </div>
                            <div>
                                <h3 className="text-xl font-semibold">Charles Schwab / ThinkOrSwim</h3>
                                <p className="text-sm text-text-secondary">Official Trader API</p>
                            </div>
                        </div>
                        {connected ? (
                            <span className="badge bg-green-500/10 text-green-400 border-green-500/20 px-3 py-1 flex items-center gap-1">
                                <CheckCircle2 size={12} /> Connected
                            </span>
                        ) : (
                            <span className="badge bg-gray-500/10 text-gray-400 border-gray-500/20 px-3 py-1">
                                Disconnected
                            </span>
                        )}
                    </div>

                    <div className="space-y-4 mb-6">
                        <p className="text-sm text-text-secondary leading-relaxed">
                            Connect your Schwab account to stream real-time market data, view positions, and execute trades directly from Plasma Copilot.
                        </p>

                        {!connected && (
                            <div className="bg-bg-secondary p-4 rounded-lg border border-border-subtle">
                                <div className="flex items-center gap-2 mb-4 text-accent-primary text-xs uppercase tracking-wider font-semibold">
                                    <Lock size={12} /> Secure Connection
                                </div>
                                <div className="space-y-3">
                                    <div>
                                        <label className="text-xs text-text-secondary uppercase mb-1 block">App Key (Client ID)</label>
                                        <input
                                            type="text"
                                            className="form-input w-full font-mono text-sm"
                                            placeholder="Enter your Schwab App Key..."
                                            value={apiKey}
                                            onChange={(e) => setApiKey(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label className="text-xs text-text-secondary uppercase mb-1 block">App Secret</label>
                                        <input
                                            type="password"
                                            className="form-input w-full font-mono text-sm"
                                            placeholder="Enter your Schwab App Secret..."
                                            value={apiSecret}
                                            onChange={(e) => setApiSecret(e.target.value)}
                                        />
                                    </div>
                                </div>
                                <div className="mt-4 flex items-center gap-2 text-xs text-text-mute">
                                    <AlertCircle size={12} />
                                    Keys are stored locally in your session and never sent to our servers.
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end gap-3">
                        <a href="https://developer.schwab.com/" target="_blank" className="btn-secondary flex items-center gap-2">
                            <ExternalLink size={14} /> Developer Portal
                        </a>
                        {connected ? (
                            <button onClick={handleDisconnect} className="btn-secondary text-red-400 hover:bg-red-500/10 hover:border-red-500/50">
                                Disconnect
                            </button>
                        ) : (
                            <button
                                onClick={handleConnect}
                                disabled={!apiKey || !apiSecret || connecting}
                                className="btn-primary bg-[#00a1e4] hover:bg-[#008bc4] border-[#00a1e4]"
                            >
                                {connecting ? 'Authenticating...' : 'Connect to Schwab'}
                            </button>
                        )}
                    </div>
                </div>

                {/* Coming Soon: Tradier */}
                <div className="card p-6 opacity-60 grayscale hover:grayscale-0 transition-all">
                    <div className="flex justify-between items-start mb-6">
                        <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-500">
                                <ShieldCheck size={24} />
                            </div>
                            <div>
                                <h3 className="text-xl font-semibold">Tradier</h3>
                                <p className="text-sm text-text-secondary">Brokerage API</p>
                            </div>
                        </div>
                        <span className="badge bg-yellow-500/10 text-yellow-500 border-yellow-500/20 px-3 py-1">
                            Coming Soon
                        </span>
                    </div>
                    <p className="text-sm text-text-secondary mb-6">
                        Low-latency trading API with simplified integration. Currently in development.
                    </p>
                </div>
            </div>
        </div>
    );
}
