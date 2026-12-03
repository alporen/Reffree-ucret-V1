/** Supabase / Postgres hatalarını kullanıcıya güvenli Türkçe mesajlara çevirir.
 *  Bilinmeyen ham veritabanı hataları UI'a sızdırılmaz. */
export function turkceHata(mesaj: string | null | undefined): string {
  if (!mesaj) return 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
  const m = mesaj.toLowerCase();

  // Kimlik doğrulama hataları
  if (m.includes('invalid login credentials')) return 'Bilgiler hatalı (kullanıcı adı/e-posta veya şifre yanlış).';
  if (m.includes('email not confirmed')) return 'E-postanızı henüz doğrulamadınız. Gelen kutunuzdaki onay bağlantısına tıklayın.';
  if (m.includes('user already registered') || m.includes('already been registered')) return 'Bu e-posta ile zaten kayıt var.';
  if (m.includes('password should be') || m.includes('weak_password')) return 'Şifre en az 8 karakter olmalı ve yeterince güçlü olmalıdır.';
  if (m.includes('same_password') || m.includes('different from the old password')) return 'Yeni şifre mevcut şifrenizden farklı olmalıdır.';
  if (m.includes('unable to validate email')) return 'Geçerli bir e-posta adresi yazın.';
  if (m.includes('rate limit') || m.includes('too many requests')) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin.';

  // Veritabanı iş kuralı / tetikleyici mesajları
  if (m.includes('seçilen kategori bu sezona ait değil')) return 'Seçilen kategori bu sezona ait değil.';
  if (m.includes('4. hakem görevi bulunmuyor')) return 'Bu kategoride 4. hakem görevi bulunmuyor.';
  if (m.includes('seçilen yol kademesi bu sezona ait değil')) return 'Seçilen yol kademesi bu sezona ait değil.';
  if (m.includes('duplicate key') || m.includes('profiles_username')) return 'Bu kullanıcı adı veya kayıt zaten mevcut.';
  if (m.includes('foreign key') || m.includes('23503')) return 'Bu kayıt mevcut maçlarla ilişkili olduğu için silinemez.';
  if (m.includes('row-level security') || m.includes('permission denied') || m.includes('42501')) return 'Bu işlem için yetkiniz bulunmuyor.';
  if (m.includes('check constraint') || m.includes('23514')) return 'Girilen değerler geçersiz. Lütfen alanları kontrol edin.';
  if (m.includes('network') || m.includes('failed to fetch')) return 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.';

  if (import.meta.env.DEV) {
    console.error('[Güvenli hata maskeleme] Ham hata:', mesaj);
  }
  return 'İşlem sırasında bir hata oluştu. Lütfen tekrar deneyin.';
}
