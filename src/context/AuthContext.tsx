import React, { createContext, useContext, useEffect, useState } from 'react';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  picture?: string;
  provider: 'google' | 'email';
}

interface AuthContextValue {
  user: AuthUser | null;
  signInWithGoogleJwt: (credential: string) => void;
  signInWithEmail: (email: string, name?: string) => void;
  signOut: () => void;
}

const STORAGE_KEY = 'kilajo_auth_user';
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function decodeJwtPayload(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length < 2) throw new Error('Invalid JWT credential');
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const json = decodeURIComponent(
    atob(padded)
      .split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
      .join('')
  );
  return JSON.parse(json) as Record<string, unknown>;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      if (user) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [user]);

  const signInWithGoogleJwt = (credential: string) => {
    const payload = decodeJwtPayload(credential);
    setUser({
      id: String(payload.sub ?? ''),
      name: String(payload.name ?? payload.email ?? 'Google Trader'),
      email: String(payload.email ?? ''),
      picture: typeof payload.picture === 'string' ? payload.picture : undefined,
      provider: 'google',
    });
  };

  const signInWithEmail = (email: string, name?: string) => {
    const derivedName = name?.trim() || email.split('@')[0] || 'Trader';
    setUser({
      id: `email_${email.toLowerCase()}`,
      name: derivedName,
      email,
      provider: 'email',
    });
  };

  const signOut = () => {
    if (window.google?.accounts?.id) {
      window.google.accounts.id.disableAutoSelect();
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, signInWithGoogleJwt, signInWithEmail, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
