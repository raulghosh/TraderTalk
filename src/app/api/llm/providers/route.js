import { NextResponse } from 'next/server';
import { getLLMApiKey } from '@/lib/credentialStore';

const PROVIDERS = [
    {
        id:     'gemini',
        name:   'Google Gemini',
        models: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-pro'],
    },
    {
        id:     'openai',
        name:   'OpenAI',
        models: ['gpt-4o', 'gpt-4o-mini', 'o1-mini'],
    },
    {
        id:     'anthropic',
        name:   'Anthropic Claude',
        models: ['claude-sonnet-4-20250514', 'claude-haiku-3-5-20241022'],
    },
];

export async function GET() {
    const result = PROVIDERS.map(p => ({
        ...p,
        configured: !!getLLMApiKey(p.id),
    }));
    return NextResponse.json(result);
}
