'use client';
import { usePathname } from 'next/navigation';
import { Bell, Search, Settings } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceProvider';

const pageTitles = {
    '/': 'Dashboard',
    '/dashboard': 'Dashboard',
    '/chat': 'Copilot Chat',
    '/positions': 'Positions & P&L',
    '/options': 'Options Chain',
    '/charts': 'Charts',
    '/trade': 'Trade',
    '/scenarios': 'Scenario Analysis',
    '/backtest': 'Backtester',
    '/reports': 'Reports',
};

export default function Topbar() {
    const pathname = usePathname();
    const { activeWorkspace } = useWorkspace();

    const isMarketOpen = false; // After hours

    return (
        <header className="topbar">
            <div className="topbar-left">
                <h1 className="topbar-title">{pageTitles[pathname] || 'Plasma'}</h1>
                <div className="market-status">
                    <div className={`market-status-dot ${isMarketOpen ? 'open' : ''}`} />
                    <span>{isMarketOpen ? 'Market Open' : 'After Hours'}</span>
                </div>
            </div>
            <div className="topbar-right">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>
                        {activeWorkspace?.name}
                    </span>
                    <div className="workspace-dot" style={{ background: activeWorkspace?.color }} />
                </div>
                <button className="topbar-btn"><Search size={16} /></button>
                <button className="topbar-btn" style={{ position: 'relative' }}>
                    <Bell size={16} />
                    <span style={{
                        position: 'absolute', top: 6, right: 6, width: 6, height: 6,
                        borderRadius: '50%', background: 'var(--red)',
                    }} />
                </button>
                <button className="topbar-btn"><Settings size={16} /></button>
            </div>
        </header>
    );
}
