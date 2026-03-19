import './globals.css';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import { WorkspaceProvider } from '@/context/WorkspaceProvider';
import { ChatProvider } from '@/context/ChatProvider';

export const metadata = {
  title: 'Plasma — AI Options Trading Copilot',
  description: 'Next-generation, AI-first options trading platform. Chat-driven market analysis, position management, backtesting, and trade execution.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <WorkspaceProvider>
          <ChatProvider>
            <div className="app-layout">
              <Sidebar />
              <div className="main-wrapper">
                <Topbar />
                <main className="main-content">
                  {children}
                </main>
              </div>
            </div>
          </ChatProvider>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
