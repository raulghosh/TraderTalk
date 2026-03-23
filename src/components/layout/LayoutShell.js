'use client';
import { useLayout } from '@/context/LayoutProvider';
import { useChat } from '@/context/ChatProvider';
import { usePathname } from 'next/navigation';
import { Children } from 'react';

/**
 * LayoutShell reads sidebar width and chat panel state from context
 * and applies dynamic margins to the main wrapper.
 *
 * Expected children order: <Sidebar />, <Topbar />, {page}, <ChatPanel />, [...rest]
 */

// Pages that need a full-height, zero-padding canvas layout
const FULL_HEIGHT_PATHS = ['/strategy-lab'];

export default function LayoutShell({ children }) {
    const { effectiveSidebarWidth } = useLayout();
    const { isPanelOpen } = useChat();
    const pathname = usePathname();

    const childArray = Children.toArray(children);
    const sidebar   = childArray[0];
    const topbar    = childArray[1];
    const page      = childArray[2];
    const chatPanel = childArray[3];
    const rest      = childArray.slice(4); // AlertNotifications, etc.

    const isFullHeight = FULL_HEIGHT_PATHS.some((p) => pathname?.startsWith(p));

    const mainContentClass = isFullHeight
        ? 'main-content main-content--full'
        : 'main-content';

    return (
        <div className="app-layout">
            {sidebar}
            <div
                className="main-wrapper"
                style={{
                    marginLeft: effectiveSidebarWidth,
                    marginRight: isPanelOpen ? 380 : 0,
                }}
            >
                {topbar}
                <main className={mainContentClass}>
                    {page}
                </main>
            </div>
            {chatPanel}
            {rest}
        </div>
    );
}
