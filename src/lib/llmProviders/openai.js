/**
 * OpenAI provider adapter
 * Uses the Chat Completions API with parallel function calling.
 */

import { artifactFor } from '../agents.js';

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

export function formatTools(toolDefs) {
    return toolDefs.map(t => ({
        type: 'function',
        function: {
            name:        t.name,
            description: t.description,
            parameters:  t.parameters,
        },
    }));
}

export async function chat({ apiKey, systemPrompt, userMessage, history = [], toolDefs, executeTool, tradeContext, model = 'gpt-4o' }) {
    const tools = formatTools(toolDefs);

    // Convert conversation history to OpenAI format
    const historyMessages = history.map(m => ({ role: m.role, content: m.content }));
    const messages = [
        { role: 'system', content: systemPrompt },
        ...historyMessages,
        { role: 'user',   content: userMessage  },
    ];

    let actionResult = null;
    let finalText    = '';
    let attempts     = 0;
    const artifacts  = [];

    while (attempts < 3) {
        attempts++;

        const res = await fetch(OPENAI_URL, {
            method:  'POST',
            headers: {
                'Content-Type':  'application/json',
                'Authorization': `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                model,
                messages,
                tools,
                tool_choice: 'auto',
                max_tokens:  4096,
                temperature: 0.7,
            }),
        });

        if (!res.ok) {
            const txt = await res.text();
            throw new Error(`OpenAI ${res.status}: ${txt.slice(0, 200)}`);
        }

        const data    = await res.json();
        const choice  = data.choices?.[0];
        const message = choice?.message;

        if (!message) throw new Error('Empty response from OpenAI');

        // Append assistant message
        messages.push(message);

        if (message.tool_calls?.length > 0) {
            for (const tc of message.tool_calls) {
                const { name } = tc.function;
                const args     = JSON.parse(tc.function.arguments || '{}');
                const result   = await executeTool(name, args, tradeContext);

                const artifact = artifactFor(name, result);
                if (artifact) artifacts.push(artifact);

                if (name === 'show_chart')      actionResult = result;
                if (name === 'manage_watchlist' && (result.added || result.removed))
                    actionResult = { type: 'watchlist', ...result };
                if (name === 'create_alert' && result.id)
                    actionResult = { type: 'alert', ...result };

                messages.push({
                    role:         'tool',
                    tool_call_id: tc.id,
                    content:      JSON.stringify(result),
                });
            }
            continue;
        }

        finalText = message.content || 'No response generated.';
        break;
    }

    return { text: finalText, action: actionResult, artifacts };
}
