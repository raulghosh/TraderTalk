'use client';
import { useCallback, useRef, useMemo, useState } from 'react';
import {
    ReactFlow,
    Background,
    Controls,
    MiniMap,
    ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import useWorkflowStore from '@/lib/workflowStore';
import { NODE_TYPES } from '@/components/strategy-lab/nodes';
import NodePalette from '@/components/strategy-lab/NodePalette';
import PropertiesPanel from '@/components/strategy-lab/PropertiesPanel';
import { isValidConnection } from '@/components/strategy-lab/connectionRules';
import { serializeWorkflow, validateWorkflow } from '@/lib/workflowSerializer';
import {
    Play, Save, Undo2, Redo2, Trash2, FileCode, Plus,
} from 'lucide-react';

// ── Main page wrapper with ReactFlowProvider ─────────────────────────────────
export default function StrategyLabPage() {
    return (
        <ReactFlowProvider>
            <StrategyLabInner />
        </ReactFlowProvider>
    );
}

// ── Inner component (must be inside ReactFlowProvider) ───────────────────────
function StrategyLabInner() {
    const reactFlowWrapper = useRef(null);
    const [reactFlowInstance, setReactFlowInstance] = useState(null);
    const [showCodePreview, setShowCodePreview] = useState(false);
    const [validationErrors, setValidationErrors] = useState([]);

    // Zustand selectors — individual selectors to avoid unnecessary re-renders
    const nodes          = useWorkflowStore((s) => s.nodes);
    const edges          = useWorkflowStore((s) => s.edges);
    const onNodesChange  = useWorkflowStore((s) => s.onNodesChange);
    const onEdgesChange  = useWorkflowStore((s) => s.onEdgesChange);
    const onConnect      = useWorkflowStore((s) => s.onConnect);
    const addNode        = useWorkflowStore((s) => s.addNode);
    const selectNode     = useWorkflowStore((s) => s.selectNode);
    const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);
    const undo           = useWorkflowStore((s) => s.undo);
    const redo           = useWorkflowStore((s) => s.redo);
    const undoStack      = useWorkflowStore((s) => s.undoStack);
    const redoStack      = useWorkflowStore((s) => s.redoStack);
    const workflowMeta   = useWorkflowStore((s) => s.workflowMeta);
    const setWorkflowName = useWorkflowStore((s) => s.setWorkflowName);
    const resetWorkflow  = useWorkflowStore((s) => s.resetWorkflow);
    const saveWorkflow   = useWorkflowStore((s) => s.saveWorkflow);
    const backtestStatus = useWorkflowStore((s) => s.backtestStatus);

    // ── Drag-and-drop from palette onto canvas ───────────────────────────────
    const onDragOver = useCallback((e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    }, []);

    const onDrop = useCallback(
        (e) => {
            e.preventDefault();
            const type = e.dataTransfer.getData('application/reactflow-type');
            if (!type || !reactFlowInstance) return;

            const position = reactFlowInstance.screenToFlowPosition({
                x: e.clientX,
                y: e.clientY,
            });
            addNode(type, position);
        },
        [reactFlowInstance, addNode],
    );

    // ── Node selection ───────────────────────────────────────────────────────
    const onNodeClick = useCallback((_e, node) => selectNode(node.id), [selectNode]);
    const onPaneClick = useCallback(() => selectNode(null), [selectNode]);

    // ── Connection validation ────────────────────────────────────────────────
    const checkConnection = useCallback(
        (connection) => isValidConnection(connection, nodes, edges),
        [nodes, edges],
    );

    // ── Run backtest ─────────────────────────────────────────────────────────
    const handleRunBacktest = useCallback(() => {
        const serialised = serializeWorkflow(nodes, edges, workflowMeta);
        const { valid, errors } = validateWorkflow(serialised);
        setValidationErrors(errors);
        if (!valid) return;

        // TODO — Sprint 3: POST to /api/backtest
        console.log('[StrategyLab] Workflow ready for backtesting:', serialised);
        alert('Workflow validated! Backtesting engine coming in Sprint 3.');
    }, [nodes, edges, workflowMeta]);

    // ── Save workflow ────────────────────────────────────────────────────────
    const handleSave = useCallback(async () => {
        try {
            await saveWorkflow();
        } catch (err) {
            console.error('[StrategyLab] Save failed:', err);
        }
    }, [saveWorkflow]);

    // ── Code preview ─────────────────────────────────────────────────────────
    const codePreview = useMemo(() => {
        if (!showCodePreview) return '';
        const s = serializeWorkflow(nodes, edges, workflowMeta);
        return JSON.stringify(s, null, 2);
    }, [showCodePreview, nodes, edges, workflowMeta]);

    // ── Keyboard shortcuts ───────────────────────────────────────────────────
    const onKeyDown = useCallback(
        (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) {
                e.preventDefault();
                undo();
            }
            if ((e.metaKey || e.ctrlKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
                e.preventDefault();
                redo();
            }
        },
        [undo, redo],
    );

    return (
        <div
            className="strategy-lab"
            onKeyDown={onKeyDown}
            tabIndex={0}
            style={{ display: 'flex', flexDirection: 'column', flex: 1, height: '100%', minHeight: 0, overflow: 'hidden', outline: 'none' }}
        >
            {/* ── Top toolbar ────────────────────────────────────── */}
            <div
                className="strategy-lab__toolbar"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 16px', background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                        className="strategy-lab__name-input"
                        value={workflowMeta.name}
                        onChange={(e) => setWorkflowName(e.target.value)}
                        placeholder="Strategy name…"
                    />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button className="strategy-lab__btn" onClick={undo} disabled={undoStack.length === 0} title="Undo (⌘Z)">
                        <Undo2 size={15} /> Undo
                    </button>
                    <button className="strategy-lab__btn" onClick={redo} disabled={redoStack.length === 0} title="Redo (⌘⇧Z)">
                        <Redo2 size={15} /> Redo
                    </button>
                    <div style={{ width: 1, height: 20, background: 'var(--border-subtle)' }} />
                    <button className="strategy-lab__btn" onClick={handleSave} title="Save workflow">
                        <Save size={15} /> Save
                    </button>
                    <button className="strategy-lab__btn" onClick={() => setShowCodePreview(!showCodePreview)} title="Toggle code preview">
                        <FileCode size={15} /> Code
                    </button>
                    <button className="strategy-lab__btn strategy-lab__btn--danger" onClick={resetWorkflow} title="Clear canvas">
                        <Trash2 size={15} /> Clear
                    </button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                        className="strategy-lab__btn strategy-lab__btn--primary"
                        onClick={handleRunBacktest}
                        disabled={backtestStatus === 'running'}
                    >
                        <Play size={15} />
                        {backtestStatus === 'running' ? 'Running…' : 'Run Backtest'}
                    </button>
                </div>
            </div>

            {/* ── Validation errors ──────────────────────────────── */}
            {validationErrors.length > 0 && (
                <div style={{ padding: '8px 16px', background: 'var(--red-dim)', borderBottom: '1px solid var(--red)', flexShrink: 0 }}>
                    {validationErrors.map((err, i) => (
                        <div key={i} style={{ fontSize: 12, color: 'var(--red)' }}>{err}</div>
                    ))}
                </div>
            )}

            {/* ── Main layout: palette | canvas | properties ────── */}
            <div
                className="strategy-lab__body"
                style={{ display: 'flex', flex: 1, height: '100%', minHeight: 0, overflow: 'hidden', position: 'relative' }}
            >
                {/* Left: Node palette */}
                <NodePalette />

                {/* Center: ReactFlow canvas */}
                <div
                    className="strategy-lab__canvas"
                    ref={reactFlowWrapper}
                    style={{ flex: 1, position: 'relative', minWidth: 0, minHeight: 0, overflow: 'hidden' }}
                >
                    <ReactFlow
                        style={{ width: '100%', height: '100%' }}
                        nodes={nodes}
                        edges={edges}
                        onNodesChange={onNodesChange}
                        onEdgesChange={onEdgesChange}
                        onConnect={onConnect}
                        onInit={setReactFlowInstance}
                        onDrop={onDrop}
                        onDragOver={onDragOver}
                        onNodeClick={onNodeClick}
                        onPaneClick={onPaneClick}
                        isValidConnection={checkConnection}
                        nodeTypes={NODE_TYPES}
                        fitView
                        deleteKeyCode={['Backspace', 'Delete']}
                        proOptions={{ hideAttribution: true }}
                        defaultEdgeOptions={{
                            animated: true,
                            style: { stroke: 'rgba(99,102,241,0.5)', strokeWidth: 2 },
                        }}
                    >
                        <Background color="rgba(255,255,255,0.03)" gap={20} />
                        <Controls
                            showInteractive={false}
                            style={{ background: 'var(--bg-tertiary)', borderColor: 'var(--border-subtle)' }}
                        />
                        <MiniMap
                            nodeColor={(n) => {
                                const colors = {
                                    data_source: '#3b82f6',
                                    indicator: '#f59e0b',
                                    condition: '#10b981',
                                    entry_rule: '#ef4444',
                                    exit_rule: '#f97316',
                                    position_sizing: '#f97316',
                                    risk_management: '#ef4444',
                                    portfolio: '#8b5cf6',
                                    report: '#06b6d4',
                                };
                                return colors[n.type] || '#94a3b8';
                            }}
                            maskColor="rgba(10,14,26,0.85)"
                            style={{ background: 'var(--bg-secondary)' }}
                        />
                    </ReactFlow>

                    {/* Empty state */}
                    {nodes.length === 0 && (
                        <div className="strategy-lab__empty">
                            <Plus size={40} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
                            <p>Drag nodes from the left panel to build your strategy</p>
                            <p style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                                Connect Data Source → Indicators → Conditions → Entry/Exit → Portfolio → Report
                            </p>
                        </div>
                    )}
                </div>

                {/* Right: Properties panel */}
                <PropertiesPanel />
            </div>

            {/* ── Code preview drawer ────────────────────────────── */}
            {showCodePreview && (
                <div className="strategy-lab__code-drawer">
                    <div className="strategy-lab__code-header">
                        <span>Workflow JSON</span>
                        <button
                            className="strategy-lab__btn"
                            onClick={() => {
                                navigator.clipboard.writeText(codePreview);
                            }}
                        >
                            Copy
                        </button>
                    </div>
                    <pre className="strategy-lab__code-body">{codePreview}</pre>
                </div>
            )}
        </div>
    );
}
