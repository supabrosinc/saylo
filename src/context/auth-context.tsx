import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
} from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Session, User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured, storageAdapter } from '@/lib/supabase';
import { ProfileRow } from '@/types/database.types';
import { sendEmailOtpViaSmtp, verifyEmailOtpViaSmtp } from '@/services/email-otp-service';

WebBrowser.maybeCompleteAuthSession();

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: ProfileRow | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isConfigured: boolean;
  signInWithPassword: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUpWithPassword: (
    email: string,
    password: string,
    name?: string,
    handle?: string,
    registrationMethod?: 'google' | 'apple' | 'manual'
  ) => Promise<{ error: Error | null }>;
  sendOtp: (email: string) => Promise<{ error: Error | null }>;
  verifyOtp: (email: string, token: string, mode?: 'signin' | 'register') => Promise<{ error: Error | null }>;
  signInWithOAuth: (provider: 'google' | 'apple') => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  updateProfile: (updates: Partial<ProfileRow>) => Promise<{ error: Error | null }>;
  completeRegistration: (name: string, handle: string, dateOfBirth: string) => Promise<{ error: Error | null }>;
  isRegistrationPending: boolean;
}

const STORAGE_KEY_PROFILE = '@saylo_active_profile';
const STORAGE_KEY_USER = '@saylo_active_user';

async function loadProfile(
  userId: string,
  defaultMeta?: {
    name?: string;
    handle?: string;
    email?: string;
    registration_method?: 'google' | 'apple' | 'manual';
  }
): Promise<ProfileRow | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      const existingProfile = data as ProfileRow;
      if (defaultMeta?.email && existingProfile.email !== defaultMeta.email) {
        const { data: updated } = await supabase
          .from('profiles')
          .update({ email: defaultMeta.email })
          .eq('id', userId)
          .select()
          .maybeSingle();
        return (updated as ProfileRow) || { ...existingProfile, email: defaultMeta.email };
      }
      return existingProfile;
    }

    // Profile does not exist in public.profiles yet: create it now
    const cleanHandle = defaultMeta?.handle
      ? defaultMeta.handle.startsWith('@')
        ? defaultMeta.handle
        : `@${defaultMeta.handle}`
      : `@user_${userId.slice(0, 5)}`;

    const newProfile: ProfileRow = {
      id: userId,
      email: defaultMeta?.email || null,
      name: defaultMeta?.name || 'Saylo User',
      handle: cleanHandle,
      avatar_url: null,
      bio: 'Hey there! I am using Saylo.',
      status: 'Available',
      phone: null,
      date_of_birth: null,
      last_seen_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      registration_method: defaultMeta?.registration_method || 'manual',
    };

    const { data: inserted } = await supabase
      .from('profiles')
      .upsert(newProfile)
      .select()
      .maybeSingle();

    return (inserted as ProfileRow) || newProfile;
  } catch (err) {
    console.warn('Network or error in loadProfile:', err);
    return null;
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRegistrationPending, setIsRegistrationPending] = useState(false);

  // Helper to persist auth data locally for lifetime session preservation
  const persistSessionLocally = useCallback(async (p: ProfileRow | null, u: User | null) => {
    try {
      if (p) {
        await storageAdapter.setItem(STORAGE_KEY_PROFILE, JSON.stringify(p));
      } else {
        await storageAdapter.removeItem(STORAGE_KEY_PROFILE);
      }

      if (u) {
        await storageAdapter.setItem(STORAGE_KEY_USER, JSON.stringify(u));
      } else {
        await storageAdapter.removeItem(STORAGE_KEY_USER);
      }
    } catch (e) {
      console.warn('Failed to persist session locally:', e);
    }
  }, []);

  // Initialize and restore session immediately on mount
  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      try {
        // 1. First, check persistent local storage for an existing active profile
        const cachedProfileStr = await storageAdapter.getItem(STORAGE_KEY_PROFILE);
        const cachedUserStr = await storageAdapter.getItem(STORAGE_KEY_USER);

        let restoredProfile: ProfileRow | null = null;
        let restoredUser: User | null = null;

        if (cachedProfileStr) {
          try {
            restoredProfile = JSON.parse(cachedProfileStr);
          } catch {}
        }
        if (cachedUserStr) {
          try {
            restoredUser = JSON.parse(cachedUserStr);
          } catch {}
        }

        if (isMounted && restoredProfile) {
          setProfile(restoredProfile);
          if (restoredUser) setUser(restoredUser);
        }

        // 2. If Supabase is configured, check live session and keep in sync
        if (isSupabaseConfigured) {
          try {
            const { data: { session: currentSession } } = await supabase.auth.getSession();
            if (isMounted) {
              setSession(currentSession);
              if (currentSession?.user) {
                setUser(currentSession.user);
                const p = await loadProfile(currentSession.user.id, {
                  email: currentSession.user.email,
                  name: currentSession.user.user_metadata?.name,
                  handle: currentSession.user.user_metadata?.handle,
                });
                const resolvedProfile = p || restoredProfile;
                if (resolvedProfile) {
                  setProfile(resolvedProfile);
                  persistSessionLocally(resolvedProfile, currentSession.user);
                }
              } else {
                // A cached profile/user is not a login. Clear identity state when
                // Supabase has no active session so cached/demo data cannot unlock routes.
                setUser(null);
                setProfile(null);
              }
            }
          } catch (sessionErr) {
            console.warn('Supabase getSession error (offline or unreachable):', sessionErr);
          }
        } else {
          // Cached profile data is useful for rendering while offline, but it is
          // never an authenticated session and must not unlock the app.
          if (isMounted) {
            setSession(null);
            setUser(null);
          }
        }
      } catch (err) {
        console.warn('Error during initAuth:', err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    initAuth();

    let subscription: any = null;
    if (isSupabaseConfigured) {
      try {
        const sub = supabase.auth.onAuthStateChange(async (_event, newSession) => {
          if (!isMounted) return;
          setSession(newSession);
          setUser(newSession?.user ?? null);
          if (newSession?.user) {
            const p = await loadProfile(newSession.user.id, {
              name: newSession.user.user_metadata?.name,
              handle: newSession.user.user_metadata?.handle,
            });
            if (p) {
              setProfile(p);
              persistSessionLocally(p, newSession.user);
            }
          } else {
            // Only clear if user explicitly signed out
            if (_event === 'SIGNED_OUT') {
              setProfile(null);
              persistSessionLocally(null, null);
            }
          }
          setIsLoading(false);
        });
        subscription = sub.data?.subscription;
      } catch (e) {
        console.warn('Failed to subscribe to auth state changes:', e);
      }
    }

    return () => {
      isMounted = false;
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, [persistSessionLocally]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return { error: new Error('Authentication service is currently not configured.') };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { error };
      }

      if (data?.user) {
        setUser(data.user);
        setSession(data.session);
        const p = await loadProfile(data.user.id, {
          name: data.user.user_metadata?.name,
          handle: data.user.user_metadata?.handle,
        });
        if (p) {
          setProfile(p);
          await persistSessionLocally(p, data.user);
        }
      }

      return { error: null };
    } catch (err: any) {
      return { error: new Error(err?.message || 'Failed to sign in. Please try again.') };
    }
  }, [persistSessionLocally]);

  const signUpWithPassword = useCallback(
    async (
      email: string,
      password: string,
      name?: string,
      handle?: string,
      registrationMethod: 'google' | 'apple' | 'manual' = 'manual'
    ) => {
      const cleanHandle = handle
        ? handle.startsWith('@')
          ? handle
          : `@${handle}`
        : `@${email.split('@')[0]}`;

      if (!isSupabaseConfigured) {
        return { error: new Error('Authentication service is currently not configured.') };
      }

      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              name: name || email.split('@')[0],
              handle: cleanHandle,
              registration_method: registrationMethod,
            },
          },
        });

        if (error) {
          return { error };
        }

        if (data?.user) {
          setUser(data.user);
          setSession(data.session);

          const initialProfile: ProfileRow = {
            id: data.user.id,
            email: data.user.email || email,
            name: name || email.split('@')[0] || 'Saylo User',
            handle: cleanHandle,
            avatar_url: null,
            bio: 'Hey there! I am using Saylo.',
            status: 'Available',
            phone: null,
            date_of_birth: null,
            last_seen_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            registration_method: registrationMethod,
          };

          const p = await loadProfile(data.user.id, {
            name: initialProfile.name,
            handle: initialProfile.handle,
            registration_method: registrationMethod,
          });
          const chosen = p || initialProfile;
          setProfile(chosen);
          await persistSessionLocally(chosen, data.user);
        }

        return { error: null };
      } catch (err: any) {
        return { error: new Error(err?.message || 'Failed to sign up. Please try again.') };
      }
    },
    [persistSessionLocally]
  );

  // Send 6-digit OTP to user's email via Gmail SMTP Service
  const sendOtp = useCallback(async (email: string) => {
    try {
      const result = await sendEmailOtpViaSmtp(email);
      if (!result.success) {
        return { error: new Error(result.error || 'Failed to send OTP code to your email.') };
      }
      return { error: null };
    } catch (err: any) {
      return { error: new Error(err?.message || 'Failed to send OTP code.') };
    }
  }, []);

  // Verify 6-digit OTP code without mock login fallbacks
  const verifyOtp = useCallback(
    async (email: string, token: string, mode: 'signin' | 'register' = 'signin') => {
      const cleanEmail = email.trim().toLowerCase();
      const cleanToken = token.trim();
      setIsRegistrationPending(mode === 'register');

      try {
        const result = await verifyEmailOtpViaSmtp(cleanEmail, cleanToken);
        if (!result.success) {
          setIsRegistrationPending(false);
          return { error: new Error(result.error || 'Invalid or expired OTP code.') };
        }

        // Fetch current authenticated session
        if (isSupabaseConfigured) {
          const { data: { session: freshSession } } = await supabase.auth.getSession();
          if (!freshSession?.user) {
            setIsRegistrationPending(false);
            return {
              error: new Error('Email verified, but no active Saylo session was created. Please try again.')
            };
          }
          if (freshSession.user.email?.toLowerCase() !== cleanEmail) {
            setIsRegistrationPending(false);
            return {
              error: new Error('The active Saylo session does not match this email address. Please sign in again.')
            };
          }

          setUser(freshSession.user);
          setSession(freshSession);

          const p = await loadProfile(freshSession.user.id, {
            email: cleanEmail,
            name: freshSession.user.user_metadata?.name || freshSession.user.user_metadata?.full_name || cleanEmail.split('@')[0],
            handle: freshSession.user.user_metadata?.handle || `@${cleanEmail.split('@')[0]}`,
            registration_method: 'manual',
          });
          if (!p) {
            setIsRegistrationPending(false);
            return {
              error: new Error('Your session was created, but your Saylo profile could not be loaded. Please try again.')
            };
          }

          setProfile(p);
          await persistSessionLocally(p, freshSession.user);
        } else {
          setIsRegistrationPending(false);
          return {
            error: new Error('Email verification is unavailable until the authentication service is connected.')
          };
        }

        return { error: null };
      } catch (err: any) {
        setIsRegistrationPending(false);
        return { error: new Error(err?.message || 'Verification failed. Please check the code.') };
      }
    },
    [persistSessionLocally]
  );

  const signInWithOAuth = useCallback(
    async (provider: 'google' | 'apple') => {
      if (!isSupabaseConfigured) {
        return { error: new Error(`Sign in with ${provider} is currently not configured.`) };
      }

      try {
        if (Platform.OS === 'web') {
          const redirectTo = typeof window !== 'undefined' ? window.location.origin : undefined;
          const { error } = await supabase.auth.signInWithOAuth({
            provider,
            options: {
              redirectTo,
            },
          });
          if (error) {
            return { error };
          }
          return { error: null };
        } else {
          // Native iOS & Android flow using WebBrowser
          const redirectUri = Linking.createURL('/auth');
          const { data, error } = await supabase.auth.signInWithOAuth({
            provider,
            options: {
              redirectTo: redirectUri,
              skipBrowserRedirect: true,
            },
          });

          if (error || !data?.url) {
            return { error: error || new Error(`Failed to initiate ${provider} sign-in.`) };
          }

          const res = await WebBrowser.openAuthSessionAsync(data.url, redirectUri);
          if (res.type === 'success' && res.url) {
            // Extract tokens from url query / hash params
            const fragment = res.url.split('#')[1] || '';
            const searchParams = new URLSearchParams(fragment || res.url.split('?')[1] || '');
            const accessToken = searchParams.get('access_token');
            const refreshToken = searchParams.get('refresh_token');

            if (accessToken && refreshToken) {
              const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });

              if (sessionErr) {
                return { error: sessionErr };
              }

              if (sessionData?.user) {
                setUser(sessionData.user);
                setSession(sessionData.session);
                const p = await loadProfile(sessionData.user.id, {
                  name: sessionData.user.user_metadata?.full_name || sessionData.user.user_metadata?.name || `${provider} User`,
                  handle: sessionData.user.user_metadata?.handle,
                  registration_method: provider,
                });
                if (p) {
                  setProfile(p);
                  await persistSessionLocally(p, sessionData.user);
                }
                return { error: null };
              }
            }
          }

          if (res.type === 'cancel' || res.type === 'dismiss') {
            return { error: new Error('Sign in was cancelled.') };
          }

          return { error: new Error(`Could not complete ${provider} authentication.`) };
        }
      } catch (err: any) {
        return { error: new Error(err?.message || `Failed to sign in with ${provider}.`) };
      }
    },
    [persistSessionLocally]
  );

  const signOut = useCallback(async () => {
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut();
      }
    } catch (e) {
      console.warn('Error during supabase signOut:', e);
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    await persistSessionLocally(null, null);
  }, [persistSessionLocally]);

  const updateProfile = useCallback(
    async (updates: Partial<ProfileRow>) => {
      if (isSupabaseConfigured && user) {
        try {
          const { data, error } = await supabase
            .from('profiles')
            .update(updates)
            .eq('id', user.id)
            .select()
            .single();
          if (error) return { error };

          const updatedProfile = (data as ProfileRow) || (profile ? {
            ...profile,
            ...updates,
            updated_at: new Date().toISOString(),
          } : null);
          setProfile(updatedProfile);
          if (updatedProfile) await persistSessionLocally(updatedProfile, user);
          return { error: null };
        } catch (e: any) {
          return { error: e };
        }
      }

      const updatedProfile = profile ? {
        ...profile,
        ...updates,
        updated_at: new Date().toISOString(),
      } : null;
      setProfile(updatedProfile);
      if (updatedProfile) await persistSessionLocally(updatedProfile, user);
      return { error: null };
    },
    [user, profile, persistSessionLocally]
  );

  const completeRegistration = useCallback(
    async (name: string, handle: string, dateOfBirth: string) => {
      if (!user || !session) {
        return { error: new Error('Your Saylo session has expired. Please start registration again.') };
      }

      const cleanName = name.trim();
      const cleanHandle = handle.trim().startsWith('@') ? handle.trim() : `@${handle.trim()}`;
      const cleanDateOfBirth = dateOfBirth.trim();

      if (!cleanName || !/^@[a-zA-Z0-9_]{2,23}$/.test(cleanHandle)) {
        return { error: new Error('Choose a username with 3–24 letters, numbers, or underscores.') };
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDateOfBirth) || Number.isNaN(Date.parse(cleanDateOfBirth))) {
        return { error: new Error('Enter your date of birth in YYYY-MM-DD format.') };
      }

      const updates: Partial<ProfileRow> = {
        email: user.email || null,
        name: cleanName,
        handle: cleanHandle,
        date_of_birth: cleanDateOfBirth,
        registration_method: 'manual',
      };

      const { error } = await supabase.from('profiles').update(updates).eq('id', user.id);
      if (error) return { error };

      setProfile((prev) => (prev ? { ...prev, ...updates, updated_at: new Date().toISOString() } : prev));
      await persistSessionLocally(
        profile ? { ...profile, ...updates, updated_at: new Date().toISOString() } : profile,
        user
      );
      setIsRegistrationPending(false);
      return { error: null };
    },
    [user, session, profile, persistSessionLocally]
  );

  const value = useMemo(
    () => ({
      user,
      session,
      profile,
      isLoading,
      isAuthenticated: Boolean(user && session && profile),
      isConfigured: isSupabaseConfigured,
      signInWithPassword,
      signUpWithPassword,
      sendOtp,
      verifyOtp,
      signInWithOAuth,
      signOut,
      updateProfile,
      completeRegistration,
      isRegistrationPending,
    }),
    [
      user,
      session,
      profile,
      isLoading,
      signInWithPassword,
      signUpWithPassword,
      sendOtp,
      verifyOtp,
      signInWithOAuth,
      signOut,
      updateProfile,
      completeRegistration,
      isRegistrationPending,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
