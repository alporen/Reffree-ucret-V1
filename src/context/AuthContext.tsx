import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, supabaseConfigured, supabaseConfigError } from '../lib/supabase';
import { normalizeLogin } from '../lib/format';

export interface Profile {
  id: string;
  username: string;
  is_admin: boolean;
}

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  configError: string | null;
  isPasswordRecovery: boolean;
}

interface AuthContextValue extends AuthState {
  girisYap: (kimlik: string, sifre: string) => Promise<{ error: string | null }>;
  kayitOl: (username: string, email: string, sifre: string) => Promise<{ error: string | null; requiresConfirmation?: boolean }>;
  sifreSifirla: (email: string) => Promise<{ error: string | null }>;
  cikisYap: () => Promise<void>;
  clearPasswordRecovery: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function turkceHata(mesaj: string | null | undefined): string {
  if (!mesaj) return 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
  const m = mesaj.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Bilgiler hatalı (kullanıcı adı/e-posta veya şifre yanlış).';
  if (m.includes('email not confirmed')) return 'E-postanızı henüz doğrulamadınız. Gelen kutunuzdaki onay bağlantısına tıklayın.';
  if (m.includes('user already registered') || m.includes('already been registered')) return 'Bu e-posta ile zaten kayıt var.';
  if (m.includes('password should be')) return 'Şifre en az 8 karakter olmalı.';
  if (m.includes('unable to validate email')) return 'Geçerli bir e-posta adresi yazın.';
  if (m.includes('duplicate key') || m.includes('profiles_username')) return 'Bu kullanıcı adı veya kayıt zaten mevcut.';
  if (m.includes('foreign key') || m.includes('23503')) return 'Bu kayıt mevcut maçlarla ilişkili olduğu için silinemez.';
  if (m.includes('rate limit')) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin.';
  return mesaj;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.hash.includes('type=recovery') ||
      window.location.search.includes('type=recovery')
    );
  });

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const loadProfile = useCallback(async (uid: string) => {
    if (!supabaseConfigured) return null;
    const { data } = await supabase.from('profiles').select('id, username, is_admin').eq('id', uid).maybeSingle();
    return (data as Profile | null) ?? null;
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        const nextProfile = await loadProfile(data.session.user.id);
        if (active) setProfile(nextProfile);
      } else {
        setProfile(null);
      }
      if (active) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
      setSession(next);
      setUser(next?.user ?? null);
      if (next?.user) {
        loadProfile(next.user.id).then((p) => {
          if (active) setProfile(p);
        });
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const girisYap: AuthContextValue['girisYap'] = useCallback(async (kimlik, sifre) => {
    if (!supabaseConfigured) return { error: supabaseConfigError };
    const { value, isEmail } = normalizeLogin(kimlik);
    if (!value || !sifre) return { error: 'Kullanıcı adı/e-posta ve şifre gerekli.' };

    if (isEmail) {
      const { error } = await supabase.auth.signInWithPassword({ email: value, password: sifre });
      return { error: error ? turkceHata(error.message) : null };
    }

    // Kullanıcı adı ile giriş: e-posta istemciye sızdırılmadan sunucu tarafında (Edge Function) doğrulanır
    const { data, error: fnError } = await supabase.functions.invoke('login-with-username', {
      body: { username: value, password: sifre },
    });

    if (fnError) {
      try {
        const ctx = (fnError as { context?: Response }).context;
        if (ctx) {
          const body = await ctx.json();
          if (body?.error) return { error: String(body.error) };
        }
      } catch {
        /* yok say */
      }
      return { error: 'Bilgiler hatalı (kullanıcı adı/e-posta veya şifre yanlış).' };
    }

    if (!data?.access_token || !data?.refresh_token) {
      return { error: String(data?.error ?? 'Bilgiler hatalı (kullanıcı adı/e-posta veya şifre yanlış).') };
    }

    const { error: sessionError } = await supabase.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });
    return { error: sessionError ? turkceHata(sessionError.message) : null };
  }, []);

  const kayitOl: AuthContextValue['kayitOl'] = useCallback(async (username, email, sifre) => {
    if (!supabaseConfigured) return { error: supabaseConfigError };
    const uname = username.trim().toLowerCase();
    const mail = email.trim().toLowerCase();
    if (!/^[a-z0-9_çğıöşü.-]{3,24}$/i.test(uname)) return { error: 'Kullanıcı adı 3–24 karakter olmalı; harf, rakam, "_" ve "." kullanabilirsiniz.' };
    if (sifre.length < 8) return { error: 'Şifre en az 8 karakter olmalı.' };

    const { data, error } = await supabase.auth.signUp({
      email: mail,
      password: sifre,
      options: {
        data: { username: uname },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) return { error: turkceHata(error.message) };
    return { error: null, requiresConfirmation: !data.session };
  }, []);

  const sifreSifirla: AuthContextValue['sifreSifirla'] = useCallback(async (email) => {
    if (!supabaseConfigured) return { error: supabaseConfigError };
    const mail = email.trim().toLowerCase();
    if (!mail.includes('@')) return { error: 'Geçerli bir e-posta adresi yazın.' };
    const { error } = await supabase.auth.resetPasswordForEmail(mail, {
      redirectTo: window.location.origin + '/sifre-yenile',
    });
    return { error: error ? turkceHata(error.message) : null };
  }, []);

  const cikisYap = useCallback(async () => {
    if (supabaseConfigured) await supabase.auth.signOut();
    setProfile(null);
    setIsPasswordRecovery(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile,
      loading,
      configError: supabaseConfigError,
      isPasswordRecovery,
      girisYap,
      kayitOl,
      sifreSifirla,
      cikisYap,
      clearPasswordRecovery,
    }),
    [session, user, profile, loading, isPasswordRecovery, girisYap, kayitOl, sifreSifirla, cikisYap, clearPasswordRecovery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth, AuthProvider içinde kullanılmalıdır');
  return ctx;
}
