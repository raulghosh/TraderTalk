'use client';

import DataSourceNode from './DataSourceNode';
import IndicatorNode from './IndicatorNode';
import ConditionNode from './ConditionNode';
import EntryRuleNode from './EntryRuleNode';
import ExitRuleNode from './ExitRuleNode';
import PositionSizingNode from './PositionSizingNode';
import RiskManagementNode from './RiskManagementNode';
import PortfolioNode from './PortfolioNode';
import ReportNode from './ReportNode';

export {
    DataSourceNode,
    IndicatorNode,
    ConditionNode,
    EntryRuleNode,
    ExitRuleNode,
    PositionSizingNode,
    RiskManagementNode,
    PortfolioNode,
    ReportNode,
};

/**
 * Map of node type strings → React components.
 * Passed to <ReactFlow nodeTypes={...} />.
 */
export const NODE_TYPES = {
    data_source:      DataSourceNode,
    indicator:        IndicatorNode,
    condition:        ConditionNode,
    entry_rule:       EntryRuleNode,
    exit_rule:        ExitRuleNode,
    position_sizing:  PositionSizingNode,
    risk_management:  RiskManagementNode,
    portfolio:        PortfolioNode,
    report:           ReportNode,
};
