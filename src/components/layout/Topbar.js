'use client';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, Search, Settings, Menu, User } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceProvider';
import { useLayout } from '@/context/LayoutProvider';
import { useAlerts } from '@/context/AlertProvider';

const pageTitles = {
    '/':                     'Dashboard',
    '/dashboard':            'Dashboard',
    '/chat':                 'Copilot Chat',
    '/positions':            'Positions & P&L',
    '/options':              'Options Chain',
    '/charts':               'Charts',
    '/trade':                'Trade',
    '/scenarios':            'Scenario Analysis',
    '/backtest':             'Backtester',
    '/reports':              'Reports',
    '/alerts':               'Alerts',
    '/banking':              'Banking',
    '/profile':              'Profile',
    '/settings/integrations':'Integrations',
};

export default function Topbar() {
    const pathname = usePathname();
    const router   = useRouter();
    const { activeWorkspace }       = useWorkspace();
    const { sidebarMode, setSidebarMode } = useLayout();
    const { activeCount }           = useAlerts();

    const isMarketOpen = false; // TODO: wire up to real market hours check

    return (
        <header className="topbar">
            <div className="topbar-left">
                {sidebarMode === 'hidden' && (
                    <button
                        className="topbar-btn"
                        onClick={() => setSidebarMode('normal')}
                        title="Show sidebar"
                        style={{ marginRight: 8 }}
                    >
                        <Menu size={16} />
                    </button>
                )}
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

                {/* Alerts bell with count badge */}
                <button
                    className="topbar-btn"
                    style={{ position: 'relative' }}
                    onClick={() => router.push('/alerts')}
                    title="View alerts"
                >
                    <Bell size={16} />
                    {activeCount > 0 && (
                        <span style={{
                            position: 'absolute', top: 4, right: 4,
                            minWidth: 14, height: 14, borderRadius: 7,
                            background: 'var(--red)', color: 'white',
                            fontSize: 9, fontWeight: 700,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            padding: '0 2px',
                        }}>
                            {activeCount > 9 ? '9+' : activeCount}
                        </span>
                    )}
                </button>

                {/* Profile icon */}
                <button
                    className="topbar-btn"
                    onClick={() => router.push('/profile')}
                    title="Profile & Settings"
                >
                    <User size={16} />
                </button>

                {/* Settings → Integrations */}
                <button
                    className="topbar-btn"
                    onClick={() => router.push('/settings/integrations')}
                    title="Integrations"
                >
                    <Settings size={16} />
                </button>
            </div>
        </header>
    );
}
