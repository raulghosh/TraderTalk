'use client';
import SkewCurve from './SkewCurve';
import TermStructure from './TermStructure';
import TradeTicket from './TradeTicket';

/**
 * Registry of visual cores, keyed by artifact/viz type.
 * Mounted in BOTH places a visual can appear:
 *   - the inline chat artifact card (ArtifactCard)
 *   - the pinned workspace widget (AnalysisWidget)
 * One component, two mounts — so a skew curve in chat and on the canvas
 * are literally the same code path (no duplicate visuals).
 */
export const VIZ_REGISTRY = {
    skew_curve:     SkewCurve,
    term_structure: TermStructure,
    trade_ticket:   TradeTicket,
};

export function getViz(type) {
    return VIZ_REGISTRY[type] || null;
}
