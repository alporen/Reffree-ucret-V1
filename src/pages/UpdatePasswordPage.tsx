import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import AuthLayout from '../components/AuthLayout';
import PasswordInput from '../components/PasswordInput';
import { supabase } from '../lib/supabase';
import { turkceHata, useAuth } from '../context/AuthContext';

export default function UpdatePasswordPage() {
  const navigate = useNavigate();
  const { session, loading, configError, isPasswordRecovery, clearPasswordRecovery } = useAuth();
  const [sifre, setSifre] = useState('');
  const [sifre2, setSifre2] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setHata(null);
    if (!isPasswordRecovery) return setHata('Geçersiz şifre yenileme oturumu.');
    if (sifre.length < 8) return setHata('Şifre en az 8 karakter olmalı.');
    if (sifre !== sifre2) return setHata('Şifreler eşleşmiyor.');
    setYukleniyor(true);
    const { error } = await supabase.auth.updateUser({ password: sifre });
    setYukleniyor(false);
    if (error) return setHata(turkceHata(error.message));
    clearPasswordRecovery();
    toast.success('Şifreniz güncellendi.');
    navigate('/', { replace: true });
  }

  if (!loading && (!session || !isPasswordRecovery)) {
    return (
      <AuthLayout
        title="Geçersiz veya süresi dolmuş bağlantı"
        subtitle="Şifre yenilemek için e-postanıza gelen bağlantıya tıklamalısınız."
        footer={<Link to="/giris" className="font-semibold text-[var(--green)] hover:underline">Giriş sayfasına dön</Link>}
      >
        <p className="text-sm text-[var(--muted)]">
          Bu sayfa yalnızca şifre sıfırlama e-postasındaki bağlantıyla açılabilir. Yeni bir bağlantı isteyebilirsiniz.
        </p>
        <Link to="/sifre-sifirla" className="btn-primary mt-4 inline-flex w-full justify-center">
          Yeni bağlantı iste
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Yeni şifre belirleyin" subtitle="Bağlantı çalıştı; yeni şifrenizi iki kez yazın.">
      {configError && (
        <div className="mb-4 rounded-lg border border-[var(--gold)] bg-[color:rgba(224,169,67,0.08)] p-3 text-xs text-[var(--gold)]">
          {configError}
        </div>
      )}
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <div>
          <label htmlFor="sifre" className="label">Yeni şifre</label>
          <PasswordInput id="sifre" autoComplete="new-password" placeholder="En az 8 karakter" value={sifre} onChange={(e) => setSifre(e.target.value)} />
        </div>
        <div>
          <label htmlFor="sifre2" className="label">Yeni şifre tekrar</label>
          <PasswordInput id="sifre2" autoComplete="new-password" placeholder="Tekrar yazın" value={sifre2} onChange={(e) => setSifre2(e.target.value)} />
        </div>
        {hata && <div className="rounded-lg border border-[var(--red)] bg-[color:rgba(255,107,94,0.08)] p-3 text-xs text-[var(--red)]">{hata}</div>}
        <button type="submit" className="btn-primary" disabled={yukleniyor}>
          {yukleniyor ? 'Kaydediliyor…' : 'Şifreyi güncelle'}
        </button>
      </form>
    </AuthLayout>
  );
}
