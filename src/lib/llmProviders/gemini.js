/**
 * Gemini provider adapter
 * Handles the Gemini function-calling loop and normalizes output.
 */

import { artifactFor } from '../agents.js';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/** Convert our universal TOOL_DEFINITIONS to Gemini format */
export function formatTools(toolDefs) {
    return [{
        functionDeclarations: toolDefs.map(t => ({
            name:        t.name,
            description: t.description,
            parameters:  t.parameters,
        })),
    }];
}

/**
 * Run a single-turn chat with Gemini, including the function-calling loop.
 * @param {string}   apiKey
 * @param {string}   systemPrompt
 * @param {string}   userMessage
 * @param {Array}    toolDefs      — universal TOOL_DEFINITIONS
 * @param {Function} executeTool   — (name, args, ctx) => result
 * @param {*}        tradeContext
 * @param {string}   model
 * @returns {{ text: string, action: object|null }}
 */
export async function chat({ apiKey, systemPrompt, userMessage, history = [], toolDefs, executeTool, tradeContext, model = 'gemini-2.5-flash' }) {
    const url      = `${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`;
    const tools    = formatTools(toolDefs);

    // Convert conversation history to Gemini format (assistant → 'model')
    const historyContents = history.map(m => ({
        role:  m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
    }));
    const contents = [...historyContents, { role: 'user', parts: [{ text: userMessage }] }];

    let actionResult = null;
    let finalText    = '';
    let attempts     = 0;
    const artifacts  = [];

    while (attempts < 3) {
        attempts++;

        const res = await fetch(url, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                system_instruction: { parts: [{ text: systemPrompt }] },
                contents,
                tools,
                generationConfig: { temperature: 0.7, maxOutputTokens: 4096, topP: 0.9 },
            }),
        });

        if (!res.ok) {
            const txt = await res.text();
            throw new Error(`Gemini ${res.status}: ${txt.slice(0, 200)}`);
        }

        const data      = await res.json();
        const candidate = data?.candidates?.[0];
        const parts     = candidate?.content?.parts || [];

        const fnCall = parts.find(p => p.functionCall);
        if (fnCall) {
            const { name, args } = fnCall.functionCall;
            const toolResult = await executeTool(name, args, tradeContext);

            const artifact = artifactFor(name, toolResult);
            if (artifact) artifacts.push(artifact);

            if (name === 'show_chart')      actionResult = toolResult;
            if (name === 'manage_watchlist' && (toolResult.added || toolResult.removed))
                actionResult = { type: 'watchlist', ...toolResult };
            if (name === 'create_alert' && toolResult.id)
                actionResult = { type: 'alert', ...toolResult };

            contents.push({ role: 'model',    parts: [{ functionCall: { name, args } }] });
            contents.push({ role: 'function', parts: [{ functionResponse: { name, response: { content: toolResult } } }] });
            continue;
        }

        finalText = parts.find(p => p.text)?.text || 'No response generated.';
        break;
    }

    return { text: finalText, action: actionResult, artifacts };
}
