import './globals.css';
import { WorkspaceProvider } from '@/context/WorkspaceProvider';
import { ChatProvider }      from '@/context/ChatProvider';
import { LayoutProvider }    from '@/context/LayoutProvider';
import { AuthProvider }      from '@/context/AuthProvider';
import { AlertProvider }     from '@/context/AlertProvider';
import AppShell              from '@/components/layout/AppShell';

export const metadata = {
    title:       'Plasma — AI Options Trading Copilot',
    description: 'Next-generation, AI-first options trading platform. Chat-driven market analysis, position management, backtesting, and trade execution.',
};

export default function RootLayout({ children }) {
    return (
        <html lang="en">
            <body>
                <AuthProvider>
                    <WorkspaceProvider>
                        <LayoutProvider>
                            <ChatProvider>
                                <AlertProvider>
                                    <AppShell>
                                        {children}
                                    </AppShell>
                                </AlertProvider>
                            </ChatProvider>
                        </LayoutProvider>
                    </WorkspaceProvider>
                </AuthProvider>
            </body>
        </html>
    );
}
