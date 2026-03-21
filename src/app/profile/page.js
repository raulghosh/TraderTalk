'use client';
import { useState, useEffect } from 'react';
import {
    User, Mail, Phone, MapPin, Key, Save, Eye, EyeOff,
    Plus, Trash2, CheckCircle2, ChevronDown, ChevronUp
} from 'lucide-react';
import { useAuth } from '@/context/AuthProvider';

const TAB_STYLE_BASE = {
    padding: '8px 16px', borderRadius: 8, fontSize: 13, fontWeight: 500,
    border: 'none', cursor: 'pointer', transition: 'all 0.15s',
};

const LLM_PROVIDERS = [
    { id: 'gemini', name: 'Google Gemini', placeholder: 'AIza...' },
    { id: 'openai', name: 'OpenAI', placeholder: 'sk-...' },
    { id: 'anthropic', name: 'Anthropic Claude', placeholder: 'sk-ant-...' },
];
const BROKER_PROVIDERS = [
    { id: 'schwab', name: 'Charles Schwab', fields: [
        { key: 'appKey',    label: 'App Key' },
        { key: 'appSecret', label: 'App Secret' },
    ]},
    { id: 'tradier', name: 'Tradier', fields: [
        { key: 'apiKey',    label: 'API Key' },
        { key: 'accountId', label: 'Account ID' },
    ]},
];

function InputRow({ label, icon: Icon, value, onChange, type = 'text', placeholder }) {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 5 }}>
                {Icon && <Icon size={12} />}{label}
            </label>
            <input
                type={type}
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                style={{
                    padding: '9px 12px', borderRadius: 8,
                    background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)', fontSize: 13, outline: 'none',
                }}
            />
        </div>
    );
}

function MaskedKeyInput({ label, placeholder, onSave }) {
    const [val,    setVal]    = useState('');
    const [show,   setShow]   = useState(false);
    const [saving, setSaving] = useState(false);
    const [saved,  setSaved]  = useState(false);

    async function handleSave() {
        if (!val.trim()) return;
        setSaving(true);
        await onSave(val.trim());
        setSaving(false);
        setSaved(true);
        setVal('');
        setTimeout(() => setSaved(false), 2000);
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>{label}</label>
            <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ flex: 1, position: 'relative' }}>
                    <input
                        type={show ? 'text' : 'password'}
                        value={val}
                        onChange={e => setVal(e.target.value)}
                        placeholder={placeholder || 'Enter new key…'}
                        style={{
                            width: '100%', padding: '9px 36px 9px 12px', borderRadius: 8, boxSizing: 'border-box',
                            background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)', fontSize: 13, outline: 'none',
                        }}
                    />
                    <button type="button" onClick={() => setShow(!show)} style={{
                        position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                        background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)',
                    }}>
                        {show ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                </div>
                <button
                    onClick={handleSave}
                    disabled={!val.trim() || saving}
                    style={{
                        padding: '9px 14px', borderRadius: 8, fontSize: 13, fontWeight: 500,
                        background: saved ? 'var(--green)' : 'var(--accent-primary)',
                        color: 'white', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap',
                        opacity: !val.trim() || saving ? 0.5 : 1,
                    }}
                >
                    {saved ? <CheckCircle2 size={14} /> : saving ? '…' : 'Save'}
                </button>
            </div>
        </div>
    );
}

export default function ProfilePage() {
    const { user, logout } = useAuth();
    const [tab, setTab] = useState('personal');

    // Profile state
    const [profile, setProfile] = useState({
        name: '', email: '', phone: '',
        address: { street: '', city: '', state: '', zip: '' },
    });
    const [saving,  setSaving]  = useState(false);
    const [saved,   setSaved]   = useState(false);

    // Credential state
    const [creds, setCreds] = useState({ brokerKeys: {}, llmKeys: {} });

    useEffect(() => {
        fetch('/api/profile').then(r => r.json()).then(d => setProfile({
            name:    d.name    || '',
            email:   d.email   || '',
            phone:   d.phone   || '',
            address: { street: d.address?.street || '', city: d.address?.city || '', state: d.address?.state || '', zip: d.address?.zip || '' },
        }));
        fetch('/api/credentials').then(r => r.json()).then(setCreds);
    }, []);

    async function saveProfile() {
        setSaving(true);
        await fetch('/api/profile', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(profile),
        });
        setSaving(false);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    }

    async function saveKey(category, provider, field, value) {
        await fetch('/api/credentials', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ category, provider, field, value }),
        });
        const updated = await fetch('/api/credentials').then(r => r.json());
        setCreds(updated);
    }

    async function deleteKey(category, provider) {
        if (!confirm(`Remove all stored keys for ${provider}?`)) return;
        await fetch('/api/credentials', {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ category, provider }),
        });
        const updated = await fetch('/api/credentials').then(r => r.json());
        setCreds(updated);
    }

    const cardStyle = { background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 24, marginBottom: 20 };
    const h3Style   = { margin: '0 0 20px', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 };
    const gridStyle = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 };

    return (
        <div style={{ padding: 24, maxWidth: 800, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
                <div>
                    <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--text-primary)' }}>Profile</h1>
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                        Signed in as <strong style={{ color: 'var(--accent-primary)' }}>{user?.username}</strong>
                    </p>
                </div>
                <button onClick={logout} style={{
                    padding: '8px 16px', borderRadius: 8, fontSize: 13,
                    background: 'transparent', border: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)', cursor: 'pointer',
                }}>
                    Sign out
                </button>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
                {[['personal', 'Personal Info'], ['keys', 'API Keys & Credentials']].map(([id, label]) => (
                    <button key={id} onClick={() => setTab(id)} style={{
                        ...TAB_STYLE_BASE,
                        background: tab === id ? 'var(--accent-primary)' : 'var(--bg-tertiary)',
                        color: tab === id ? 'white' : 'var(--text-secondary)',
                    }}>
                        {label}
                    </button>
                ))}
            </div>

            {tab === 'personal' && (
                <>
                    <div style={cardStyle}>
                        <h3 style={h3Style}><User size={16} /> Personal Information</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <InputRow label="Full Name" icon={User} value={profile.name} onChange={v => setProfile(p => ({ ...p, name: v }))} placeholder="John Doe" />
                            <div style={gridStyle}>
                                <InputRow label="Email" icon={Mail} value={profile.email} onChange={v => setProfile(p => ({ ...p, email: v }))} placeholder="john@example.com" />
                                <InputRow label="Phone" icon={Phone} value={profile.phone} onChange={v => setProfile(p => ({ ...p, phone: v }))} placeholder="+1-555-0123" />
                            </div>
                        </div>
                    </div>

                    <div style={cardStyle}>
                        <h3 style={h3Style}><MapPin size={16} /> Address</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <InputRow label="Street" value={profile.address.street} onChange={v => setProfile(p => ({ ...p, address: { ...p.address, street: v } }))} placeholder="123 Main St" />
                            <div style={gridStyle}>
                                <InputRow label="City"  value={profile.address.city}  onChange={v => setProfile(p => ({ ...p, address: { ...p.address, city: v } }))}  placeholder="New York" />
                                <InputRow label="State" value={profile.address.state} onChange={v => setProfile(p => ({ ...p, address: { ...p.address, state: v } }))} placeholder="NY" />
                            </div>
                            <div style={{ maxWidth: 200 }}>
                                <InputRow label="ZIP" value={profile.address.zip} onChange={v => setProfile(p => ({ ...p, address: { ...p.address, zip: v } }))} placeholder="10001" />
                            </div>
                        </div>
                    </div>

                    <button onClick={saveProfile} disabled={saving} style={{
                        display: 'flex', alignItems: 'center', gap: 8,
                        padding: '10px 20px', borderRadius: 8, fontSize: 14, fontWeight: 600,
                        background: saved ? 'var(--green)' : 'var(--accent-primary)',
                        color: 'white', border: 'none', cursor: saving ? 'wait' : 'pointer',
                    }}>
                        {saved ? <><CheckCircle2 size={15} /> Saved!</> : <><Save size={15} /> {saving ? 'Saving…' : 'Save Changes'}</>}
                    </button>
                </>
            )}

            {tab === 'keys' && (
                <>
                    {/* LLM Keys */}
                    <div style={cardStyle}>
                        <h3 style={h3Style}><Key size={16} /> LLM Provider Keys</h3>
                        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -12, marginBottom: 20 }}>
                            Add your own API keys to use any LLM in the chatbot. Keys fall back to server-configured env vars if not set.
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                            {LLM_PROVIDERS.map(p => {
                                const stored = creds.llmKeys?.[p.id]?.apiKey;
                                return (
                                    <div key={p.id} style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: 20 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                                            <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)' }}>{p.name}</span>
                                            {stored && (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{stored}</span>
                                                    <button onClick={() => deleteKey('llmKeys', p.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: 2 }}>
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                        <MaskedKeyInput
                                            label={stored ? 'Update API Key' : 'API Key'}
                                            placeholder={p.placeholder}
                                            onSave={v => saveKey('llmKeys', p.id, 'apiKey', v)}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Broker Keys */}
                    <div style={cardStyle}>
                        <h3 style={h3Style}><Key size={16} /> Broker API Keys</h3>
                        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -12, marginBottom: 20 }}>
                            Stored securely and used for automatic re-authentication.
                        </p>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                            {BROKER_PROVIDERS.map(broker => (
                                <div key={broker.id} style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: 20 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                                        <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)' }}>{broker.name}</span>
                                        {creds.brokerKeys?.[broker.id] && (
                                            <button onClick={() => deleteKey('brokerKeys', broker.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--red)', padding: 2, fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                                                <Trash2 size={13} /> Remove
                                            </button>
                                        )}
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                        {broker.fields.map(f => (
                                            <MaskedKeyInput
                                                key={f.key}
                                                label={f.label}
                                                placeholder={`Enter ${f.label}…`}
                                                onSave={v => saveKey('brokerKeys', broker.id, f.key, v)}
                                            />
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
