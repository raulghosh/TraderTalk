'use client';
import { getViz } from '@/components/viz';

/**
 * AnalysisWidget — workspace mount for a visual pinned from chat.
 * Reads the snapshot stored in config (vizType + data) and renders the
 * SAME viz core the chat artifact card used. No re-fetch in v1 — the
 * pinned snapshot is shown as-is (refresh-on-demand comes later).
 */
export default function AnalysisWidget({ config }) {
    const Viz = getViz(config?.vizType);

    if (!Viz || !config?.data) {
        return (
            <div style={{ padding: 12, fontSize: 12, color: 'var(--text-muted)' }}>
                This analysis snapshot is unavailable.
            </div>
        );
    }

    return (
        <div style={{ padding: 8, height: '100%', overflow: 'auto' }}>
            <Viz data={config.data} />
        </div>
    );
}
