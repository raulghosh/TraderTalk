/**
 * Workflow serialization — converts between the ReactFlow internal format
 * and a clean JSON contract shared with the Python backtesting engine.
 */

/**
 * Serialize a workflow for persistence / backend consumption.
 */
export function serializeWorkflow(nodes, edges, meta) {
    return {
        version: '1.0',
        meta: {
            id:        meta.id,
            name:      meta.name,
            createdAt: meta.createdAt,
            updatedAt: new Date().toISOString(),
        },
        nodes: nodes.map(({ id, type, position, data }) => ({
            id,
            type,
            position: { x: Math.round(position.x), y: Math.round(position.y) },
            config: stripInternalKeys(data),
        })),
        edges: edges.map(({ id, source, target, sourceHandle, targetHandle }) => ({
            id,
            source,
            target,
            sourceHandle:  sourceHandle || null,
            targetHandle:  targetHandle || null,
        })),
    };
}

/**
 * Deserialize a saved workflow back to ReactFlow nodes/edges.
 */
export function deserializeWorkflow(json) {
    const nodes = (json.nodes || []).map((n) => ({
        id:       n.id,
        type:     n.type,
        position: n.position || { x: 0, y: 0 },
        data:     { label: n.type?.replace(/_/g, ' '), ...(n.config || n.data || {}) },
    }));

    const edges = (json.edges || []).map((e) => ({
        id:           e.id,
        source:       e.source,
        target:       e.target,
        sourceHandle: e.sourceHandle || undefined,
        targetHandle: e.targetHandle || undefined,
        animated:     true,
    }));

    const meta = json.meta || {
        id:        json.id || 'unknown',
        name:      json.name || 'Untitled Strategy',
        createdAt: json.createdAt || new Date().toISOString(),
        updatedAt: json.updatedAt || new Date().toISOString(),
    };

    return { nodes, edges, meta };
}

/**
 * Validate that a workflow forms a valid DAG and contains required nodes.
 * Returns { valid: boolean, errors: string[] }.
 */
export function validateWorkflow(json) {
    const errors = [];
    const nodes = json.nodes || [];
    const edges = json.edges || [];

    // Must have at least one data source and one report
    const hasDataSource = nodes.some((n) => n.type === 'data_source');
    const hasReport     = nodes.some((n) => n.type === 'report');

    if (!hasDataSource) errors.push('Workflow must contain at least one Data Source node.');
    if (!hasReport)     errors.push('Workflow must contain a Report node to view results.');

    // Check for orphan nodes (no incoming or outgoing edges) — excluding data_source and report
    const connectedIds = new Set();
    edges.forEach((e) => {
        connectedIds.add(e.source);
        connectedIds.add(e.target);
    });
    nodes.forEach((n) => {
        if (n.type !== 'data_source' && n.type !== 'report' && !connectedIds.has(n.id)) {
            errors.push(`Node "${n.config?.label || n.id}" is not connected to any other node.`);
        }
    });

    // Check for cycles (simple DFS)
    const adj = {};
    nodes.forEach((n) => { adj[n.id] = []; });
    edges.forEach((e) => {
        if (adj[e.source]) adj[e.source].push(e.target);
    });

    const visited = new Set();
    const inStack = new Set();
    let hasCycle = false;

    function dfs(nodeId) {
        if (hasCycle) return;
        visited.add(nodeId);
        inStack.add(nodeId);
        for (const neighbor of (adj[nodeId] || [])) {
            if (inStack.has(neighbor)) { hasCycle = true; return; }
            if (!visited.has(neighbor)) dfs(neighbor);
        }
        inStack.delete(nodeId);
    }

    nodes.forEach((n) => { if (!visited.has(n.id)) dfs(n.id); });
    if (hasCycle) errors.push('Workflow contains a cycle — connections must form a DAG.');

    return { valid: errors.length === 0, errors };
}

// ── helpers ──────────────────────────────────────────────────────────────────

/** Strip React-internal / UI-only keys from node data for the backend. */
function stripInternalKeys(data) {
    if (!data) return {};
    const { label, notes, ...config } = data;
    // keep label and notes in the serialised config (useful for humans reading the JSON)
    return { label, notes, ...config };
}
