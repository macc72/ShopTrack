import React, { useEffect } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { LoginScreen } from './components/auth/LoginScreen';
import { ManagerLayout } from './components/manager/ManagerLayout';
import { SellerWorkspace } from './components/seller/SellerWorkspace';
import { AuthProvider, useAuth } from './context/AuthContext';

function AppShell() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="text-lg font-bold text-slate-900 font-display">ShopTrack</div>
          <div className="text-xs text-slate-500">Loading workspace...</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (user.role === 'manager') {
    return <ManagerLayout />;
  }

  return <SellerWorkspace />;
}

export default function App() {
  useEffect(() => {
    registerSW({
      immediate: true,
      onRegisteredSW() {
        // Service worker active for offline caching
      },
    });
  }, []);

  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
