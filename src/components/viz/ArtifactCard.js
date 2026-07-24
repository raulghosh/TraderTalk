'use client';
import { useState } from 'react';
import { Pin, Check } from 'lucide-react';
import { getViz } from './index';

/**
 * ArtifactCard — inline chat wrapper around a visual core.
 * Renders the viz for `artifact.type` and offers "Pin to workspace",
 * which promotes the same data into a persistent canvas widget.
 */
export default function ArtifactCard({ artifact, onPin }) {
    const [pinned, setPinned] = useState(false);
    const Viz = getViz(artifact?.type);
    if (!Viz) return null;

    const handlePin = () => {
        onPin?.(artifact);
        setPinned(true);
    };

    return (
        <div style={{
            marginTop: 8, border: '1px solid var(--border-subtle)', borderRadius: 10,
            background: 'var(--bg-tertiary)', padding: '10px 10px 8px', overflow: 'hidden',
        }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>{artifact.title}</span>
                <button
                    onClick={handlePin}
                    disabled={pinned}
                    title={pinned ? 'Pinned to workspace' : 'Pin to workspace'}
                    style={{
                        display: 'inline-flex', alignItems: 'center', gap: 4,
                        fontSize: 10, padding: '3px 8px', borderRadius: 6,
                        border: '1px solid var(--border-subtle)',
                        background: pinned ? 'transparent' : 'var(--bg-secondary)',
                        color: pinned ? 'var(--green, #10b981)' : 'var(--text-muted)',
                        cursor: pinned ? 'default' : 'pointer',
                    }}
                >
                    {pinned ? <><Check size={11} /> Pinned</> : <><Pin size={11} /> Pin to workspace</>}
                </button>
            </div>
            <Viz data={artifact.data} />
        </div>
    );
}
