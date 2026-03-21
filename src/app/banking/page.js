'use client';
import { useState, useEffect } from 'react';
import { Wallet, Plus, Trash2, ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, AlertCircle } from 'lucide-react';

function AddAccountModal({ onClose, onAdded }) {
    const [form, setForm] = useState({
        nickname: '', bankName: '', accountType: 'checking',
        routingNumber: '', accountNumber: '', linkedBrokerage: 'schwab',
    });
    const [saving, setSaving] = useState(false);
    const [error,  setError]  = useState('');

    async function handleSubmit(e) {
        e.preventDefault();
        setSaving(true);
        setError('');
        const res = await fetch('/api/banking/accounts', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(form),
        });
        setSaving(false);
        if (res.ok) { onAdded(await res.json()); onClose(); }
        else { const d = await res.json(); setError(d.error || 'Failed to add account'); }
    }

    const inp = {
        padding: '9px 12px', borderRadius: 8, width: '100%', boxSizing: 'border-box',
        background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)',
        color: 'var(--text-primary)', fontSize: 13, outline: 'none',
    };
    const lbl = { display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 5, fontWeight: 500 };

    return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 16, padding: 28, width: '100%', maxWidth: 440 }}>
                <h2 style={{ margin: '0 0 20px', fontSize: 17, fontWeight: 600, color: 'var(--text-primary)' }}>Link Bank Account</h2>
                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div><label style={lbl}>Bank Name</label><input style={inp} value={form.bankName} onChange={e => setForm(f => ({ ...f, bankName: e.target.value }))} placeholder="Chase" required /></div>
                        <div><label style={lbl}>Nickname</label><input style={inp} value={form.nickname} onChange={e => setForm(f => ({ ...f, nickname: e.target.value }))} placeholder="Primary Checking" /></div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div>
                            <label style={lbl}>Account Type</label>
                            <select style={{ ...inp, cursor: 'pointer' }} value={form.accountType} onChange={e => setForm(f => ({ ...f, accountType: e.target.value }))}>
                                <option value="checking">Checking</option>
                                <option value="savings">Savings</option>
                            </select>
                        </div>
                        <div>
                            <label style={lbl}>Linked Brokerage</label>
                            <select style={{ ...inp, cursor: 'pointer' }} value={form.linkedBrokerage} onChange={e => setForm(f => ({ ...f, linkedBrokerage: e.target.value }))}>
                                <option value="schwab">Schwab</option>
                                <option value="tradier">Tradier</option>
                            </select>
                        </div>
                    </div>
                    <div><label style={lbl}>Routing Number</label><input style={inp} value={form.routingNumber} onChange={e => setForm(f => ({ ...f, routingNumber: e.target.value }))} placeholder="9 digits" maxLength={9} required /></div>
                    <div><label style={lbl}>Account Number</label><input style={inp} value={form.accountNumber} onChange={e => setForm(f => ({ ...f, accountNumber: e.target.value }))} placeholder="Account number" required /></div>
                    {error && <p style={{ margin: 0, fontSize: 12, color: 'var(--red)' }}>{error}</p>}
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                        <AlertCircle size={11} /> Account details are encrypted at rest.
                    </p>
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button type="button" onClick={onClose} style={{ flex: 1, padding: 10, borderRadius: 8, background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                        <button type="submit" disabled={saving} style={{ flex: 2, padding: 10, borderRadius: 8, background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>{saving ? 'Saving…' : 'Link Account'}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

function TransferModal({ accounts, onClose, onTransferred }) {
    const [form, setForm] = useState({ type: 'deposit', fromAccountId: '', toAccountId: '', amount: '', note: '' });
    const [saving, setSaving] = useState(false);

    async function handleSubmit(e) {
        e.preventDefault();
        setSaving(true);
        const res = await fetch('/api/banking/transfers', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...form, amount: parseFloat(form.amount) }),
        });
        setSaving(false);
        if (res.ok) { onTransferred(await res.json()); onClose(); }
    }

    const inp = { padding: '9px 12px', borderRadius: 8, width: '100%', boxSizing: 'border-box', background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)', fontSize: 13, outline: 'none' };
    const lbl = { display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 5, fontWeight: 500 };

    return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 16, padding: 28, width: '100%', maxWidth: 400 }}>
                <h2 style={{ margin: '0 0 20px', fontSize: 17, fontWeight: 600, color: 'var(--text-primary)' }}>Transfer Funds</h2>
                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                        <label style={lbl}>Transfer Type</label>
                        <select style={{ ...inp, cursor: 'pointer' }} value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                            <option value="deposit">Deposit (Bank → Brokerage)</option>
                            <option value="withdrawal">Withdrawal (Brokerage → Bank)</option>
                            <option value="internal">Internal Transfer</option>
                        </select>
                    </div>
                    <div><label style={lbl}>From Account</label><input style={inp} value={form.fromAccountId} onChange={e => setForm(f => ({ ...f, fromAccountId: e.target.value }))} placeholder="Account ID or name" /></div>
                    <div><label style={lbl}>To Account</label><input style={inp} value={form.toAccountId} onChange={e => setForm(f => ({ ...f, toAccountId: e.target.value }))} placeholder="Account ID or name" /></div>
                    <div><label style={lbl}>Amount ($)</label><input style={inp} type="number" step="0.01" min="0.01" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} placeholder="0.00" required /></div>
                    <div><label style={lbl}>Note (optional)</label><input style={inp} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="Optional note…" /></div>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)' }}>Mock mode: transfers complete immediately.</p>
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button type="button" onClick={onClose} style={{ flex: 1, padding: 10, borderRadius: 8, background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                        <button type="submit" disabled={saving} style={{ flex: 2, padding: 10, borderRadius: 8, background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>{saving ? 'Processing…' : 'Transfer'}</button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default function BankingPage() {
    const [accounts,      setAccounts]      = useState([]);
    const [transfers,     setTransfers]     = useState([]);
    const [showAddModal,  setShowAddModal]  = useState(false);
    const [showTransfer,  setShowTransfer]  = useState(false);
    const [loadingAccts,  setLoadingAccts]  = useState(true);
    const [loadingTxns,   setLoadingTxns]   = useState(true);

    useEffect(() => {
        fetch('/api/banking/accounts').then(r => r.json()).then(d => { setAccounts(d); setLoadingAccts(false); });
        fetch('/api/banking/transfers').then(r => r.json()).then(d => { setTransfers(d); setLoadingTxns(false); });
    }, []);

    async function handleRemoveAccount(id) {
        if (!confirm('Remove this linked account?')) return;
        await fetch('/api/banking/accounts', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
        setAccounts(prev => prev.filter(a => a.id !== id));
    }

    const typeIcon = { deposit: ArrowDownCircle, withdrawal: ArrowUpCircle, internal: ArrowLeftRight };

    const cardStyle = { background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 12, padding: 20, marginBottom: 20 };
    const h2Style   = { margin: '0 0 16px', fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 };

    return (
        <div style={{ padding: 24, maxWidth: 900, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
                <div>
                    <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Wallet size={20} style={{ color: 'var(--accent-primary)' }} /> Banking
                    </h1>
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                        Manage linked bank accounts and transfers
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                    <button onClick={() => setShowTransfer(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 16px', borderRadius: 8, fontSize: 13, fontWeight: 500, background: 'var(--bg-tertiary)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                        <ArrowLeftRight size={14} /> Transfer
                    </button>
                    <button onClick={() => setShowAddModal(true)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600, background: 'var(--accent-primary)', color: 'white', border: 'none', cursor: 'pointer' }}>
                        <Plus size={15} /> Link Account
                    </button>
                </div>
            </div>

            <div style={{ background: 'rgba(234,179,8,0.1)', border: '1px solid rgba(234,179,8,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 20, fontSize: 12, color: 'var(--yellow, #eab308)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={14} /> Mock mode — transfers complete instantly. Real ACH integration requires broker API configuration.
            </div>

            {/* Linked Accounts */}
            <div style={cardStyle}>
                <h2 style={h2Style}><Wallet size={16} /> Linked Accounts</h2>
                {loadingAccts ? (
                    <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading…</p>
                ) : accounts.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 32 }}>
                        <Wallet size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                        <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: 13 }}>No linked accounts. Add one to get started.</p>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {accounts.map(acc => (
                            <div key={acc.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', background: 'var(--bg-tertiary)', borderRadius: 10, border: '1px solid var(--border-subtle)' }}>
                                <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--bg-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <Wallet size={18} style={{ color: 'var(--accent-primary)' }} />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{acc.nickname || acc.bankName}</div>
                                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                        {acc.bankName} · {acc.accountType} · {acc.accountNumber} · Linked to {acc.linkedBrokerage}
                                    </div>
                                </div>
                                <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 20, background: acc.verified ? 'rgba(34,197,94,0.15)' : 'rgba(234,179,8,0.15)', color: acc.verified ? 'var(--green)' : 'var(--yellow, #eab308)' }}>
                                    {acc.verified ? 'Verified' : 'Pending'}
                                </span>
                                <button onClick={() => handleRemoveAccount(acc.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}>
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Transfer History */}
            <div style={cardStyle}>
                <h2 style={h2Style}><ArrowLeftRight size={16} /> Transfer History</h2>
                {loadingTxns ? (
                    <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading…</p>
                ) : transfers.length === 0 ? (
                    <p style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: 24 }}>No transfers yet.</p>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {transfers.map(tx => {
                            const Icon = typeIcon[tx.type] || ArrowLeftRight;
                            const isDeposit = tx.type === 'deposit';
                            return (
                                <div key={tx.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                                    <Icon size={16} style={{ color: isDeposit ? 'var(--green)' : 'var(--red)', flexShrink: 0 }} />
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                                            {tx.type.charAt(0).toUpperCase() + tx.type.slice(1)}
                                            {tx.note && <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>— {tx.note}</span>}
                                        </div>
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                            {new Date(tx.initiatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                        </div>
                                    </div>
                                    <div style={{ fontSize: 14, fontWeight: 600, color: isDeposit ? 'var(--green)' : 'var(--red)' }}>
                                        {isDeposit ? '+' : '-'}${tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                    </div>
                                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: 'rgba(34,197,94,0.15)', color: 'var(--green)' }}>
                                        {tx.status}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {showAddModal && <AddAccountModal onClose={() => setShowAddModal(false)} onAdded={acc => setAccounts(prev => [...prev, acc])} />}
            {showTransfer && <TransferModal accounts={accounts} onClose={() => setShowTransfer(false)} onTransferred={tx => setTransfers(prev => [tx, ...prev])} />}
        </div>
    );
}
