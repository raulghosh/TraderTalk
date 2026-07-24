'use client';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useState, useCallback, useRef } from 'react';
import {
    LayoutDashboard, MessageSquare, BookOpen, Plug,
    Plus, ChevronDown, ChevronLeft, ChevronRight,
    FolderOpen, Star, BarChart2, Bell, Wallet, User, FlaskConical,
    Layers, HelpCircle, LayoutGrid
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceProvider';
import { useLayout } from '@/context/LayoutProvider';
import { useChat } from '@/context/ChatProvider';

const navItems = [
    { label: 'Overview',        href: '/dashboard',              icon: LayoutDashboard, section: 'main' },
    { label: 'Strategies & P&L',href: '/positions',              icon: BookOpen,         section: 'main' },
    { label: 'Options Chain',   href: '/options-chain',          icon: Layers,           section: 'main' },
    { label: 'Watchlist',       href: '/watchlist',              icon: Star,             section: 'main' },
    { label: 'Charts',          href: '/charts',                 icon: BarChart2,        section: 'main' },
    { label: 'Strategy Lab',    href: '/strategy-lab',           icon: FlaskConical,     section: 'main' },
    { label: 'Alerts',          href: '/alerts',                 icon: Bell,             section: 'main' },
    { label: 'Banking',         href: '/banking',                icon: Wallet,           section: 'main' },
    { label: 'Workspaces',      href: '/workspace',              icon: LayoutGrid,       section: 'main' },
    { label: 'Ask Plasma',      href: '/chat',                   icon: MessageSquare,    section: 'main', isChatToggle: true },
    { label: 'Integrations',    href: '/settings/integrations',  icon: Plug,             section: 'settings' },
    { label: 'Profile',         href: '/profile',                icon: User,             section: 'settings' },
    { label: 'Support',         href: '/support',                icon: HelpCircle,       section: 'settings' },
];

const sections = {
    main: 'Trading',
    settings: 'Settings',
};

export default function Sidebar() {
    const pathname = usePathname();
    const { workspaces, activeWorkspace, dispatch: wsDispatch } = useWorkspace();
    const { sidebarMode, sidebarWidth, effectiveSidebarWidth, toggleSidebar, setSidebarWidth } = useLayout();
    const { togglePanel: toggleChatPanel } = useChat();
    const [wsOpen, setWsOpen] = useState(false);
    const [creating, setCreating] = useState(false);
    const [newName, setNewName] = useState('');
    const resizing = useRef(false);

    const isCollapsed = sidebarMode === 'collapsed';
    const isHidden = sidebarMode === 'hidden';

    const handleCreate = () => {
        if (newName.trim()) {
            const colors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#3b82f6', '#8b5cf6', '#06b6d4'];
            wsDispatch({
                type: 'CREATE_WORKSPACE',
                payload: { name: newName.trim(), color: colors[Math.floor(Math.random() * colors.length)] },
            });
            setNewName('');
            setCreating(false);
        }
    };

    // ── Resize handle drag ────────────────────────────────────────────────
    const handleResizeStart = useCallback((e) => {
        e.preventDefault();
        resizing.current = true;
        const startX = e.clientX;
        const startWidth = sidebarWidth;

        const onMove = (ev) => {
            const diff = ev.clientX - startX;
            const newW = startWidth + diff;
            if (newW < 120) {
                // Snap to collapsed — don't update width continuously
                return;
            }
            setSidebarWidth(Math.max(200, Math.min(400, newW)));
        };

        const onUp = (ev) => {
            resizing.current = false;
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            // If dragged below threshold, snap to collapsed mode
            const finalW = startWidth + (ev.clientX - startX);
            if (finalW < 120 && sidebarMode === 'normal') {
                toggleSidebar();
            }
        };

        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    }, [sidebarWidth, sidebarMode, setSidebarWidth, toggleSidebar]);

    let lastSection = '';

    return (
        <aside
            className={`sidebar ${isCollapsed ? 'sidebar-collapsed' : ''} ${isHidden ? 'sidebar-hidden' : ''}`}
            style={{ width: isCollapsed ? 60 : isHidden ? 0 : sidebarWidth }}
        >
            {/* Logo */}
            <div className="sidebar-logo">
                <div className="sidebar-logo-icon">P</div>
                {!isCollapsed && <span className="sidebar-logo-text">Plasma</span>}
            </div>

            {/* Navigation */}
            <nav className="sidebar-nav">
                {navItems.map((item) => {
                    const showSection = item.section !== lastSection;
                    if (showSection) lastSection = item.section;
                    const Icon = item.icon;
                    const isActive = pathname === item.href || (item.href === '/dashboard' && pathname === '/');

                    // "Ask Plasma" toggles the chat panel instead of navigating
                    if (item.isChatToggle) {
                        return (
                            <div key={item.href}>
                                {showSection && !isCollapsed && (
                                    <div className="sidebar-section-label">{sections[item.section]}</div>
                                )}
                                <button
                                    className={`sidebar-item ${isActive ? 'active' : ''}`}
                                    onClick={toggleChatPanel}
                                    title={isCollapsed ? item.label : undefined}
                                    style={{ width: '100%', background: 'none', border: 'none', textAlign: 'left' }}
                                >
                                    <Icon />
                                    {!isCollapsed && <span>{item.label}</span>}
                                </button>
                            </div>
                        );
                    }

                    return (
                        <div key={item.href}>
                            {showSection && !isCollapsed && (
                                <div className="sidebar-section-label">{sections[item.section]}</div>
                            )}
                            <Link
                                href={item.href}
                                className={`sidebar-item ${isActive ? 'active' : ''}`}
                                title={isCollapsed ? item.label : undefined}
                            >
                                <Icon />
                                {!isCollapsed && <span>{item.label}</span>}
                            </Link>
                        </div>
                    );
                })}
            </nav>

            {/* Workspace Selector (hidden when collapsed) */}
            {!isCollapsed && (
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
                                    onClick={() => { wsDispatch({ type: 'SET_ACTIVE', payload: ws.id }); setWsOpen(false); }}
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
            )}

            {/* Collapse/Expand toggle */}
            <div className="sidebar-collapse-btn" onClick={toggleSidebar} title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
                {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </div>

            {/* Resize drag handle */}
            {!isCollapsed && !isHidden && (
                <div className="sidebar-resize-handle" onMouseDown={handleResizeStart} />
            )}
        </aside>
    );
}
