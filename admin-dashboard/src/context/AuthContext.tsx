import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { isFirebaseConfigured } from '../config/firebase';
import { signInAdmin, signOutAdmin, subscribeToAdminAuth } from '../services/adminAuth';
import type { AdminUserProfile, LoginFormValues } from '../types/admin';

export interface AuthContextValue {
  user: AdminUserProfile | null;
  loading: boolean;
  error: string | null;
  isConfigured: boolean;
  signIn: (values: LoginFormValues) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
  testValue?: AuthContextValue;
}

export function AuthProvider({ children, testValue }: AuthProviderProps) {
  const [user, setUser] = useState<AdminUserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(!testValue && isFirebaseConfigured());
  const [error, setError] = useState<string | null>(null);
  const configured = isFirebaseConfigured();

  useEffect(() => {
    if (testValue) {
      return;
    }

    if (!configured) {
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToAdminAuth((resolvedUser, authError) => {
      setUser(resolvedUser);
      if (authError) {
        setError(authError);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, [configured, testValue]);

  const signIn = useCallback(async (values: LoginFormValues): Promise<boolean> => {
    setError(null);
    setLoading(true);
    try {
      const adminProfile = await signInAdmin(values);
      setUser(adminProfile);
      return true;
    } catch (err) {
      setUser(null);
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      await signOutAdmin();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value: AuthContextValue = testValue ?? {
    user,
    loading,
    error,
    isConfigured: configured,
    signIn,
    signOut,
    clearError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
