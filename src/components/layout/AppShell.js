'use client';
import { usePathname } from 'next/navigation';
import LayoutShell from './LayoutShell';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import ChatPanel from './ChatPanel';
import AlertNotifications from '@/components/alerts/AlertNotification';

const NO_SHELL_PATHS = ['/login'];

export default function AppShell({ children }) {
    const pathname = usePathname();

    if (NO_SHELL_PATHS.includes(pathname)) {
        return <>{children}</>;
    }

    return (
        <LayoutShell>
            <Sidebar />
            <Topbar />
            {children}
            <ChatPanel />
            <AlertNotifications />
        </LayoutShell>
    );
}
