/**
 * Connection validation rules for the Strategy Lab workflow editor.
 *
 * Each handle has a `type` attribute (set on the Handle component's `id` prop).
 * Only compatible handle types may be connected.
 */

const VALID_CONNECTIONS = {
    // source handle type → set of allowed target handle types
    data:        new Set(['data']),
    signal:      new Set(['signal', 'signal_a', 'signal_b']),
    trigger:     new Set(['trigger']),
    order:       new Set(['order', 'position']),
    sized_order: new Set(['sized_order']),
    portfolio:   new Set(['portfolio']),
};

/**
 * Returns true if `connection` is valid according to handle-type rules.
 * Called by ReactFlow's `isValidConnection` prop.
 *
 * @param {object} connection - { source, target, sourceHandle, targetHandle }
 * @param {Array}  nodes      - current ReactFlow nodes (unused for now, reserved)
 * @param {Array}  edges      - current ReactFlow edges
 */
export function isValidConnection(connection, nodes, edges) {
    const { source, target, sourceHandle, targetHandle } = connection;

    // Prevent self-connections
    if (source === target) return false;

    // Prevent duplicate edges between the same pair of handles
    const duplicate = edges.some(
        (e) =>
            e.source === source &&
            e.target === target &&
            e.sourceHandle === sourceHandle &&
            e.targetHandle === targetHandle,
    );
    if (duplicate) return false;

    // Check type compatibility
    const allowed = VALID_CONNECTIONS[sourceHandle];
    if (!allowed) return false; // unknown source handle type

    return allowed.has(targetHandle);
}
