'use client';
import { useState } from 'react';
import { Sparkles, Eye, EyeOff, LogIn } from 'lucide-react';
import { useAuth } from '@/context/AuthProvider';

export default function LoginPage() {
    const { login } = useAuth();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPw,   setShowPw]   = useState(false);
    const [loading,  setLoading]  = useState(false);
    const [error,    setError]    = useState('');

    async function handleSubmit(e) {
        e.preventDefault();
        setError('');
        setLoading(true);
        const result = await login(username.trim(), password);
        if (!result.success) {
            setError(result.error || 'Login failed');
            setLoading(false);
        }
    }

    return (
        <div style={{
            minHeight: '100vh',
            background: 'var(--bg-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
        }}>
            <div style={{ width: '100%', maxWidth: 400 }}>
                {/* Logo */}
                <div style={{ textAlign: 'center', marginBottom: 40 }}>
                    <div style={{
                        width: 56, height: 56, borderRadius: 16,
                        background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        marginBottom: 16,
                    }}>
                        <Sparkles size={28} color="white" />
                    </div>
                    <h1 style={{ fontSize: 28, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                        Plasma
                    </h1>
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>
                        AI-first options trading copilot
                    </p>
                </div>

                {/* Card */}
                <div style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 16,
                    padding: 32,
                }}>
                    <h2 style={{ fontSize: 18, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 24, marginTop: 0 }}>
                        Sign in
                    </h2>

                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 500 }}>
                                Username
                            </label>
                            <input
                                type="text"
                                value={username}
                                onChange={e => setUsername(e.target.value)}
                                placeholder="admin"
                                autoComplete="username"
                                required
                                style={{
                                    width: '100%', padding: '10px 12px', borderRadius: 8,
                                    background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
                                    color: 'var(--text-primary)', fontSize: 14,
                                    outline: 'none', boxSizing: 'border-box',
                                }}
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6, fontWeight: 500 }}>
                                Password
                            </label>
                            <div style={{ position: 'relative' }}>
                                <input
                                    type={showPw ? 'text' : 'password'}
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    autoComplete="current-password"
                                    required
                                    style={{
                                        width: '100%', padding: '10px 40px 10px 12px', borderRadius: 8,
                                        background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
                                        color: 'var(--text-primary)', fontSize: 14,
                                        outline: 'none', boxSizing: 'border-box',
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPw(!showPw)}
                                    style={{
                                        position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                                        background: 'none', border: 'none', cursor: 'pointer',
                                        color: 'var(--text-muted)', padding: 2,
                                    }}
                                >
                                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                                </button>
                            </div>
                        </div>

                        {error && (
                            <p style={{
                                margin: 0, fontSize: 13, color: 'var(--red)',
                                background: 'rgba(var(--red-rgb,239,68,68),0.1)',
                                border: '1px solid rgba(var(--red-rgb,239,68,68),0.2)',
                                padding: '8px 12px', borderRadius: 8,
                            }}>
                                {error}
                            </p>
                        )}

                        <button
                            type="submit"
                            disabled={loading}
                            style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                                padding: '11px 16px', borderRadius: 8, fontSize: 14, fontWeight: 600,
                                background: loading ? 'var(--bg-tertiary)' : 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
                                color: loading ? 'var(--text-muted)' : 'white',
                                border: 'none', cursor: loading ? 'not-allowed' : 'pointer',
                                marginTop: 4,
                            }}
                        >
                            {loading ? (
                                <>Signing in…</>
                            ) : (
                                <><LogIn size={15} /> Sign in</>
                            )}
                        </button>
                    </form>

                    <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginBottom: 0, marginTop: 20 }}>
                        Default credentials: <code style={{ color: 'var(--accent-primary)' }}>admin / admin</code>
                    </p>
                </div>
            </div>
        </div>
    );
}
