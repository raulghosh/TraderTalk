/**
 * Anthropic Claude provider adapter
 * Uses the Messages API with tool use.
 */

import { artifactFor } from '../agents.js';

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

export function formatTools(toolDefs) {
    // Anthropic uses 'input_schema' instead of 'parameters'
    return toolDefs.map(t => ({
        name:         t.name,
        description:  t.description,
        input_schema: t.parameters,
    }));
}

export async function chat({ apiKey, systemPrompt, userMessage, history = [], toolDefs, executeTool, tradeContext, model = 'claude-sonnet-4-20250514' }) {
    const tools = formatTools(toolDefs);

    // Convert conversation history to Anthropic format
    const historyMessages = history.map(m => ({ role: m.role, content: m.content }));
    const messages = [...historyMessages, { role: 'user', content: userMessage }];

    let actionResult = null;
    let finalText    = '';
    let attempts     = 0;
    const artifacts  = [];

    while (attempts < 3) {
        attempts++;

        const res = await fetch(ANTHROPIC_URL, {
            method:  'POST',
            headers: {
                'Content-Type':      'application/json',
                'x-api-key':         apiKey,
                'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
                model,
                system:     systemPrompt,
                messages,
                tools,
                max_tokens: 4096,
            }),
        });

        if (!res.ok) {
            const txt = await res.text();
            throw new Error(`Anthropic ${res.status}: ${txt.slice(0, 200)}`);
        }

        const data    = await res.json();
        const content = data.content || [];

        // Append assistant message
        messages.push({ role: 'assistant', content });

        const toolUseBlocks = content.filter(c => c.type === 'tool_use');
        if (toolUseBlocks.length > 0) {
            const toolResults = [];
            for (const block of toolUseBlocks) {
                const result = await executeTool(block.name, block.input, tradeContext);

                const artifact = artifactFor(block.name, result);
                if (artifact) artifacts.push(artifact);

                if (block.name === 'show_chart')      actionResult = result;
                if (block.name === 'manage_watchlist' && (result.added || result.removed))
                    actionResult = { type: 'watchlist', ...result };
                if (block.name === 'create_alert' && result.id)
                    actionResult = { type: 'alert', ...result };

                toolResults.push({
                    type:        'tool_result',
                    tool_use_id: block.id,
                    content:     JSON.stringify(result),
                });
            }
            messages.push({ role: 'user', content: toolResults });
            continue;
        }

        const textBlock = content.find(c => c.type === 'text');
        finalText = textBlock?.text || 'No response generated.';
        break;
    }

    return { text: finalText, action: actionResult, artifacts };
}
