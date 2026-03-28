'use client';
import { useState, useEffect } from 'react';
import { Plus, ExternalLink, LayoutGrid, ArrowLeft } from 'lucide-react';
import { useWorkspace, WIDGET_TYPES } from '@/context/WorkspaceProvider';
import WorkspaceCanvas from '@/components/workspace/WorkspaceCanvas';

/**
 * /workspace — Standalone workspace page.
 *
 * Supports ?id=<wsId> to open a specific workspace directly.
 * Used for pop-out windows and dedicated workspace views.
 */
export default function WorkspacePage() {
    const { workspaces, activeWorkspace, dispatch } = useWorkspace();
    const [targetWsId, setTargetWsId] = useState(null);

    // Read ?id= from URL on mount
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const id = params.get('id');
        if (id && workspaces.some(w => w.id === id)) {
            dispatch({ type: 'SET_ACTIVE', payload: id });
            setTargetWsId(id);
        }
    }, []);

    // Tab bar for switching between workspaces
    return (
        <div>
            <div className="page-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <a href="/dashboard" style={{ color: 'var(--text-muted)', display: 'flex' }}>
                        <ArrowLeft size={16} />
                    </a>
                    <h1 className="page-title" style={{ margin: 0 }}>Workspaces</h1>
                </div>
            </div>

            {/* Workspace tabs */}
            <div style={{
                display: 'flex', alignItems: 'center', gap: 4, marginBottom: 16,
                borderBottom: '1px solid var(--border-subtle)', paddingBottom: 8,
                overflowX: 'auto',
            }}>
                {workspaces.map(ws => (
                    <button
                        key={ws.id}
                        onClick={() => dispatch({ type: 'SET_ACTIVE', payload: ws.id })}
                        style={{
                            padding: '6px 14px', fontSize: 12, fontWeight: 500,
                            borderRadius: '6px 6px 0 0', border: 'none', cursor: 'pointer',
                            background: activeWorkspace?.id === ws.id ? 'var(--bg-card)' : 'transparent',
                            color: activeWorkspace?.id === ws.id ? 'var(--text-primary)' : 'var(--text-muted)',
                            borderBottom: activeWorkspace?.id === ws.id ? `2px solid ${ws.color || 'var(--accent-primary)'}` : '2px solid transparent',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        <span style={{
                            display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                            background: ws.color || '#6366f1', marginRight: 6, verticalAlign: 'middle',
                        }} />
                        {ws.name}
                    </button>
                ))}
                <button
                    onClick={() => {
                        const name = prompt('New workspace name:');
                        if (name?.trim()) {
                            dispatch({
                                type: 'CREATE_WORKSPACE',
                                payload: { name: name.trim(), color: `hsl(${Math.random() * 360}, 60%, 55%)` },
                            });
                        }
                    }}
                    style={{
                        padding: '4px 10px', fontSize: 12, background: 'transparent',
                        border: '1px dashed var(--border-subtle)', borderRadius: 6,
                        color: 'var(--text-muted)', cursor: 'pointer',
                    }}
                >
                    <Plus size={12} /> New
                </button>
                <div style={{ marginLeft: 'auto' }}>
                    <button
                        onClick={() => {
                            const url = `${window.location.origin}/workspace?id=${activeWorkspace?.id}`;
                            window.open(url, `workspace-${activeWorkspace?.id}`, 'width=1200,height=800');
                        }}
                        title="Open in new window"
                        style={{
                            padding: '4px 8px', fontSize: 11, background: 'transparent',
                            border: '1px solid var(--border-subtle)', borderRadius: 4,
                            color: 'var(--text-muted)', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', gap: 4,
                        }}
                    >
                        <ExternalLink size={11} /> Pop out
                    </button>
                </div>
            </div>

            {/* Active workspace canvas */}
            <WorkspaceCanvas />
        </div>
    );
}
