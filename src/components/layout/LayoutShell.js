'use client';
import { useLayout } from '@/context/LayoutProvider';
import { useChat } from '@/context/ChatProvider';
import { Children, cloneElement, isValidElement } from 'react';

/**
 * LayoutShell reads sidebar width and chat panel state from context
 * and applies dynamic margins to the main wrapper.
 *
 * Expected children order: <Sidebar />, <Topbar />, {page}, <ChatPanel />
 */
export default function LayoutShell({ children }) {
    const { effectiveSidebarWidth } = useLayout();
    const { isPanelOpen } = useChat();

    const childArray = Children.toArray(children);
    // children[0] = Sidebar, children[1] = Topbar, children[2] = page, children[3] = ChatPanel
    const sidebar = childArray[0];
    const topbar  = childArray[1];
    const page    = childArray[2];
    const chatPanel = childArray[3];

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
                <main className="main-content">
                    {page}
                </main>
            </div>
            {chatPanel}
        </div>
    );
}
