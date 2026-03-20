'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import {
    LayoutDashboard, MessageSquare, BookOpen, Plug,
    Plus, ChevronDown, FolderOpen, Star, BarChart2
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceProvider';

const navItems = [
    { label: 'Overview', href: '/dashboard', icon: LayoutDashboard, section: 'main' },
    { label: 'Trade Journal', href: '/positions', icon: BookOpen, section: 'main' },
    { label: 'Watchlist', href: '/watchlist', icon: Star, section: 'main' },
    { label: 'Charts', href: '/charts', icon: BarChart2, section: 'main' },
    { label: 'Ask Plasma', href: '/chat', icon: MessageSquare, section: 'main' },
    { label: 'Integrations', href: '/settings/integrations', icon: Plug, section: 'settings' },
];

const sections = {
    main: 'Core',
    settings: 'Settings',
};

export default function Sidebar() {
    const pathname = usePathname();
    const { workspaces, activeWorkspace, dispatch } = useWorkspace();
    const [wsOpen, setWsOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [newName, setNewName] = useState('');

    const handleCreate = () => {
        if (newName.trim()) {
            const colors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#3b82f6', '#8b5cf6', '#06b6d4'];
            dispatch({
                type: 'CREATE_WORKSPACE',
                payload: { name: newName.trim(), color: colors[Math.floor(Math.random() * colors.length)] },
            });
            setNewName('');
            setCreating(false);
        }
    };

    let lastSection = '';

    return (
        <aside className="sidebar">
            <div className="sidebar-logo">
                <div className="sidebar-logo-icon">P</div>
                <span className="sidebar-logo-text">Plasma</span>
            </div>

            <nav className="sidebar-nav">
                {navItems.map((item) => {
                    const showSection = item.section !== lastSection;
                    if (showSection) lastSection = item.section;
                    const Icon = item.icon;
                    const isActive = pathname === item.href || (item.href === '/dashboard' && pathname === '/');

                    return (
                        <div key={item.href}>
                            {showSection && (
                                <div className="sidebar-section-label">{sections[item.section]}</div>
                            )}
                            <Link href={item.href} className={`sidebar-item ${isActive ? 'active' : ''}`}>
                                <Icon />
                                <span>{item.label}</span>
                            </Link>
                        </div>
                    );
                })}
            </nav>

            <div className="workspace-selector">
                <div className="workspace-current" onClick={() => setWsOpen(!wsOpen)}>
                    <FolderOpen size={14} />
                    <span style={{ flex: 1, fontWeight: 500 }}>{activeWorkspace?.name || 'Workspace'}</span>
                    <div className="workspace-dot" style={{ background: activeWorkspace?.color }} />
                    <ChevronDown size={14} style={{ transform: wsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                </div>

                {wsOpen && (
                    <div className="workspace-dropdown">
                        {workspaces.map(ws => (
                            <div
                                key={ws.id}
                                className="workspace-option"
                                onClick={() => { dispatch({ type: 'SET_ACTIVE', payload: ws.id }); setWsOpen(false); }}
                                style={{ fontWeight: ws.id === activeWorkspace?.id ? 600 : 400 }}
                            >
                                <div className="workspace-dot" style={{ background: ws.color }} />
                                <span>{ws.name}</span>
                            </div>
                        ))}
                        {creating ? (
                            <div style={{ padding: '8px', display: 'flex', gap: '8px' }}>
                                <input
                                    className="form-input"
                                    placeholder="Name..."
                                    value={newName}
                                    onChange={e => setNewName(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && handleCreate()}
                                    autoFocus
                                    style={{ flex: 1, fontSize: 12, padding: '4px 8px' }}
                                />
                                <button className="btn-primary" onClick={handleCreate} style={{ padding: '4px 12px', fontSize: 12 }}>Add</button>
                            </div>
                        ) : (
                            <div className="workspace-create" onClick={() => setCreating(true)}>
                                <Plus size={14} />
                                <span>New Workspace</span>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </aside>
    );
}
