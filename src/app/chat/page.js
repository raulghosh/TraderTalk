'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useChat } from '@/context/ChatProvider';

/**
 * /chat route — opens the persistent chat panel and redirects to dashboard.
 * The chat UI now lives in the ChatPanel component (right sidebar).
 */
export default function ChatPage() {
    const router = useRouter();
    const { isPanelOpen, togglePanel } = useChat();

    useEffect(() => {
        if (!isPanelOpen) togglePanel();
        router.replace('/dashboard');
    }, []);

    return null;
}
