'use client';
import { create } from 'zustand';
import { nanoid } from 'nanoid';
import { applyNodeChanges, applyEdgeChanges, addEdge } from '@xyflow/react';

// ── Default workflow metadata ────────────────────────────────────────────────
const defaultMeta = () => ({
    id: nanoid(12),
    name: 'Untitled Strategy',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
});

// ── Undo / Redo snapshot helper ──────────────────────────────────────────────
const MAX_UNDO = 50;

function snapshot(state) {
    return {
        nodes: structuredClone(state.nodes),
        edges: structuredClone(state.edges),
    };
}

// ── Zustand store ────────────────────────────────────────────────────────────
const useWorkflowStore = create((set, get) => ({
    // ── State ────────────────────────────────────────────────────────────────
    nodes: [],
    edges: [],
    selectedNodeId: null,
    workflowMeta: defaultMeta(),

    // Backtest
    backtestStatus: 'idle',   // idle | running | complete | error
    backtestResults: null,
    backtestError: null,

    // Undo / Redo
    undoStack: [],
    redoStack: [],

    // ── Private: push undo snapshot ──────────────────────────────────────────
    _pushUndo: () => {
        const s = get();
        set({
            undoStack: [...s.undoStack.slice(-MAX_UNDO), snapshot(s)],
            redoStack: [],
        });
    },

    // ── ReactFlow callbacks (called on every drag / connect) ─────────────────
    onNodesChange: (changes) => {
        set((s) => ({ nodes: applyNodeChanges(changes, s.nodes) }));
    },

    onEdgesChange: (changes) => {
        set((s) => ({ edges: applyEdgeChanges(changes, s.edges) }));
    },

    onConnect: (connection) => {
        get()._pushUndo();
        set((s) => ({
            edges: addEdge(
                { ...connection, id: `e-${nanoid(8)}`, animated: true },
                s.edges,
            ),
        }));
    },

    // ── Node CRUD ────────────────────────────────────────────────────────────
    addNode: (type, position, data = {}) => {
        get()._pushUndo();
        const id = `${type}_${nanoid(8)}`;
        const newNode = {
            id,
            type,
            position,
            data: { label: type.replace(/_/g, ' '), ...data },
        };
        set((s) => ({
            nodes: [...s.nodes, newNode],
            selectedNodeId: id,
        }));
        return id;
    },

    removeNode: (nodeId) => {
        get()._pushUndo();
        set((s) => ({
            nodes: s.nodes.filter((n) => n.id !== nodeId),
            edges: s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
            selectedNodeId: s.selectedNodeId === nodeId ? null : s.selectedNodeId,
        }));
    },

    updateNodeData: (nodeId, data) => {
        set((s) => ({
            nodes: s.nodes.map((n) =>
                n.id === nodeId ? { ...n, data: { ...n.data, ...data } } : n,
            ),
        }));
    },

    selectNode: (nodeId) => set({ selectedNodeId: nodeId }),

    // ── Undo / Redo ─────────────────────────────────────────────────────────
    undo: () => {
        const { undoStack } = get();
        if (undoStack.length === 0) return;
        const prev = undoStack[undoStack.length - 1];
        set((s) => ({
            undoStack: s.undoStack.slice(0, -1),
            redoStack: [...s.redoStack, snapshot(s)],
            nodes: prev.nodes,
            edges: prev.edges,
        }));
    },

    redo: () => {
        const { redoStack } = get();
        if (redoStack.length === 0) return;
        const next = redoStack[redoStack.length - 1];
        set((s) => ({
            redoStack: s.redoStack.slice(0, -1),
            undoStack: [...s.undoStack, snapshot(s)],
            nodes: next.nodes,
            edges: next.edges,
        }));
    },

    // ── Workflow persistence ─────────────────────────────────────────────────
    saveWorkflow: async () => {
        const { nodes, edges, workflowMeta } = get();
        const payload = {
            ...workflowMeta,
            updatedAt: new Date().toISOString(),
            nodes: nodes.map(({ id, type, position, data }) => ({ id, type, position, data })),
            edges: edges.map(({ id, source, target, sourceHandle, targetHandle }) => ({ id, source, target, sourceHandle, targetHandle })),
        };
        const res = await fetch('/api/workflows', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('Failed to save workflow');
        return payload;
    },

    loadWorkflow: (workflow) => {
        set({
            nodes: (workflow.nodes || []).map((n) => ({
                ...n,
                data: n.data || { label: n.type?.replace(/_/g, ' ') },
            })),
            edges: (workflow.edges || []).map((e) => ({ ...e, animated: true })),
            workflowMeta: {
                id: workflow.id || nanoid(12),
                name: workflow.name || 'Untitled Strategy',
                createdAt: workflow.createdAt || new Date().toISOString(),
                updatedAt: workflow.updatedAt || new Date().toISOString(),
            },
            selectedNodeId: null,
            undoStack: [],
            redoStack: [],
            backtestStatus: 'idle',
            backtestResults: null,
            backtestError: null,
        });
    },

    resetWorkflow: () => {
        set({
            nodes: [],
            edges: [],
            selectedNodeId: null,
            workflowMeta: defaultMeta(),
            undoStack: [],
            redoStack: [],
            backtestStatus: 'idle',
            backtestResults: null,
            backtestError: null,
        });
    },

    setWorkflowName: (name) => {
        set((s) => ({
            workflowMeta: { ...s.workflowMeta, name, updatedAt: new Date().toISOString() },
        }));
    },

    // ── Backtest state ───────────────────────────────────────────────────────
    setBacktestStatus: (status) => set({ backtestStatus: status }),
    setBacktestResults: (results) => set({ backtestResults: results, backtestStatus: 'complete' }),
    setBacktestError: (error) => set({ backtestError: error, backtestStatus: 'error' }),
}));

export default useWorkflowStore;
