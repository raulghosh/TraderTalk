'use client';
import { createContext, useContext, useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user,    setUser]    = useState(null);
    const [loading, setLoading] = useState(true);
    const router   = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        checkSession();
    }, []);

    async function checkSession() {
        try {
            const res  = await fetch('/api/auth/session');
            const data = await res.json();
            if (data.authenticated) {
                setUser(data.user);
            } else {
                setUser(null);
                if (pathname !== '/login') router.replace('/login');
            }
        } catch {
            setUser(null);
        } finally {
            setLoading(false);
        }
    }

    async function login(username, password) {
        const res  = await fetch('/api/auth/login', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (res.ok) {
            setUser(data.user);
            const from = new URLSearchParams(window.location.search).get('from') || '/dashboard';
            router.replace(from);
            return { success: true };
        }
        return { success: false, error: data.error };
    }

    async function logout() {
        await fetch('/api/auth/logout', { method: 'POST' });
        setUser(null);
        router.replace('/login');
    }

    return (
        <AuthContext.Provider value={{
            user,
            loading,
            isAuthenticated: !!user,
            login,
            logout,
            refresh: checkSession,
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
