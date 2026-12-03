import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, Printer, FileSpreadsheet, Pencil, Trash2, X, CalendarRange } from 'lucide-react';
import { readMatches, deleteMatch, groupMatchesByMonth } from '../lib/matches';
import { useSeason } from '../lib/season';
import { monthName, tl } from '../lib/format';
import { ROLE_LABELS } from '../lib/rates';
import { useAuth } from '../context/AuthContext';
import { modalOverlay, modalPanel } from '../lib/motion';
import type { MatchRow } from '../lib/types';

/** Elektronik tablo uygulamalarında formül enjeksiyonunu (CSV/DDE) önler. */
function sanitizeExcelText(value: string): string {
  return /^[\t\r\n]*[=+\-@]/.test(value) ? `'${value}` : value;
}

export default function MonthlyPage() {
  const navigate = useNavigate();
  const { session, loading: authLoading, configError } = useAuth();
  const { sezonId, yukleniyor: sezonYukleniyor } = useSeason();
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [acikAy, setAcikAy] = useState<string | null>(null);
  const [siliniyorId, setSiliniyorId] = useState<string | null>(null);
  const [silmeOnayId, setSilmeOnayId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || sezonYukleniyor) return;
    if (!session) {
      setMatches([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setHata(null);
    setAcikAy(null);
    readMatches(sezonId ?? undefined).then(({ data, error }) => {
      if (error) setHata(error);
      setMatches(data);
      setLoading(false);
    });
  }, [session, authLoading, sezonId, sezonYukleniyor]);

  const ayliklar = useMemo(() => groupMatchesByMonth(matches), [matches]);
  const genelToplam = useMemo(() => matches.reduce((a, m) => a + m.total, 0), [matches]);

  const secili = acikAy ? ayliklar.find((a) => a.key === acikAy) ?? null : null;
  const modalAcik = Boolean(session && secili);

  // Escape ile kapat + arka plan kaydırmayı kilitle + onay durumunu sıfırla
  useEffect(() => {
    if (!modalAcik) {
      setSilmeOnayId(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAcikAy(null);
    };
    document.addEventListener('keydown', onKey);
    const onceki = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = onceki;
    };
  }, [modalAcik]);

  async function onDelete(id: string) {
    setSiliniyorId(id);
    const { error } = await deleteMatch(id);
    setSiliniyorId(null);
    setSilmeOnayId(null);
    if (error) return setHata(error);
    const { data } = await readMatches(sezonId ?? undefined);
    setMatches(data);
  }

  async function exportExcel() {
    try {
      if (!secili) return;
      setHata(null);
      const { month, year } = secili;
      const matchesNow = secili.matches;
      const totalNow = secili.total;
      const label = `${monthName(month - 1)} ${year}`;
      const { default: writeXlsxFile } = await import('write-excel-file/browser');
      const TL_FORMAT = '#,##0.00" ₺"';

      const headerRow = [
        { value: 'Tarih', fontWeight: 'bold' as const },
        { value: 'Maç türü', fontWeight: 'bold' as const },
        { value: 'Görev', fontWeight: 'bold' as const },
        { value: 'Maç ücreti', fontWeight: 'bold' as const },
        { value: 'Yol', fontWeight: 'bold' as const },
        { value: 'Harcırah', fontWeight: 'bold' as const },
        { value: 'Toplam', fontWeight: 'bold' as const },
        { value: 'Not', fontWeight: 'bold' as const },
      ];

      const dataRows = matchesNow.map((m) => [
        { type: String, value: new Date(m.match_date + 'T00:00:00').toLocaleDateString('tr-TR') },
        { type: String, value: sanitizeExcelText(m.category_label) },
        { type: String, value: sanitizeExcelText(ROLE_LABELS[m.role]) },
        { type: Number, value: m.match_fee, format: TL_FORMAT },
        { type: Number, value: m.travel_fee, format: TL_FORMAT },
        { type: Number, value: m.harcirah, format: TL_FORMAT },
        { type: Number, value: m.total, format: TL_FORMAT },
        { type: String, value: sanitizeExcelText(m.note ?? '') },
      ]);

      const totalRow = [
        { value: '' },
        { value: '' },
        { value: 'AYLIK TOPLAM', fontWeight: 'bold' as const },
        { type: Number, value: matchesNow.reduce((a, m) => a + m.match_fee, 0), format: TL_FORMAT, fontWeight: 'bold' as const },
        { type: Number, value: matchesNow.reduce((a, m) => a + m.travel_fee, 0), format: TL_FORMAT, fontWeight: 'bold' as const },
        { type: Number, value: matchesNow.reduce((a, m) => a + m.harcirah, 0), format: TL_FORMAT, fontWeight: 'bold' as const },
        { type: Number, value: totalNow, format: TL_FORMAT, fontWeight: 'bold' as const },
        { value: '' },
      ];

      await writeXlsxFile([headerRow, ...dataRows, totalRow], {
        sheet: label,
        columns: [
          { width: 14 },
          { width: 24 },
          { width: 18 },
          { width: 14 },
          { width: 14 },
          { width: 14 },
          { width: 16 },
          { width: 28 },
        ],
      }).toFile(`${year}-${String(month).padStart(2, '0')}-aylik-tablo.xlsx`);
    } catch (err) {
      if (import.meta.env.DEV) console.error('Excel oluşturma hatası:', err);
      setHata('Excel dosyası oluşturulamadı. Lütfen tekrar deneyin.');
    }
  }

  function yazdir() {
    window.print();
  }

  return (
    <div className="mx-auto max-w-6xl">
      {/* Yazdırma başlığı (yalnız @media print) */}
      <div className="print-only mb-4 hidden">
        <h1 className="text-xl font-bold">Hakem Ücret Takibi — Aylık Maç Tablosu</h1>
        {secili && <p className="text-sm">{secili.year} {monthName(secili.month - 1)} · {secili.count} maç · Aylık toplam {tl(secili.total)}</p>}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--green)]">MAÇ TABLOLARI</div>
          <h1 className="mt-1 text-2xl font-bold">Aylık Tablo</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Aylara göre maçlarınızı görüntüleyin ve dışa aktarın.</p>
        </div>
        <div className="no-print chip">
          <span>Genel toplam kazanç</span>
          <span className="text-base font-bold text-[var(--green)]">{tl(genelToplam)}</span>
        </div>
      </div>

      {configError && <div className="no-print panel mt-4 border-[var(--gold)] p-4 text-xs text-[var(--gold)]">{configError}</div>}
      {hata && <div className="no-print panel mt-4 border-[var(--red)] p-4 text-xs text-[var(--red)]">{hata}</div>}
      {!session && !authLoading && (
        <div className="panel mt-6 p-8 text-center">
          <h2 className="text-lg font-semibold">Oturum açmanız gerekiyor</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Aylık tablonun canlı verilerini görmek ve dışa aktarmak için Supabase ile giriş yapmalısınız.</p>
          <button onClick={() => navigate('/giris')} className="btn-primary mt-5">Giriş yap</button>
        </div>
      )}

      {/* Ay kartları */}
      {session && (
        <section className="mt-6">
          <h2 className="font-semibold">Aylık Tablo</h2>
          <p className="text-xs text-[var(--muted)]">Ay kartına tıklayarak maç tablosunu açın.</p>
          {loading ? (
            <div className="p-8 text-center text-sm text-[var(--muted)]">Yükleniyor…</div>
          ) : ayliklar.length === 0 ? (
            <div className="panel mt-4 p-10 text-center">
              <p className="text-sm text-[var(--muted)]">Henüz maç eklemediniz.</p>
              <button onClick={() => navigate('/mac-ekle')} className="btn-primary mt-4">İlk maçı ekleyin</button>
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ayliklar.map((a) => (
                <button key={a.key} onClick={() => setAcikAy(a.key)} className="panel group flex flex-col items-start p-5 text-left transition hover:border-[var(--green)]">
                  <div className="flex w-full items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--green-soft)] text-[var(--green)]">
                      <CalendarRange size={20} />
                    </div>
                    <ChevronRight className="text-[var(--muted-2)] transition group-hover:translate-x-1 group-hover:text-[var(--green)]" size={18} />
                  </div>
                  <div className="mt-4 font-bold">{a.year} {monthName(a.month - 1)}</div>
                  <div className="text-xs text-[var(--muted)]">{a.count} maç</div>
                  <div className="mt-2 text-lg font-bold text-[var(--green)]">{tl(a.total)}</div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Seçilen ayın tablosu — ortada modal */}
      <AnimatePresence>
        {modalAcik && secili && (
          <motion.div
            key="aylik-modal-overlay"
            className="modal-overlay fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6 md:p-8"
            initial={modalOverlay.initial}
            animate={modalOverlay.animate}
            exit={modalOverlay.exit}
            transition={modalOverlay.transition}
          >
            {/* Karartma + bulanıklaştırma */}
            <button
              aria-label="Kapat"
              onClick={() => setAcikAy(null)}
              className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-md"
            />
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-label={`${secili.year} ${monthName(secili.month - 1)} maç tablosu`}
              className="modal-panel panel relative z-10 flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden"
              initial={modalPanel.initial}
              animate={modalPanel.animate}
              exit={modalPanel.exit}
              transition={modalPanel.transition}
            >
              {/* Kapat — her boyutta panelin sağ üst köşesinde sabit */}
              <button onClick={() => setAcikAy(null)} aria-label="Kapat" className="no-print absolute right-3 top-3 z-10 rounded-lg border border-[var(--border-2)] bg-[var(--panel)] p-2 hover:border-[var(--muted-2)]"><X size={16} /></button>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-5 pr-14">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--green)]">AYLIK MAÇ TABLOSU</div>
                  <h2 className="mt-1 text-2xl font-bold">{secili.year} {monthName(secili.month - 1)}</h2>
                  <p className="text-xs text-[var(--muted)]">{secili.count} maç · Aylık toplam {tl(secili.total)}</p>
                </div>
                <div className="no-print flex items-center gap-2">
                  <button onClick={yazdir} className="btn-ghost flex items-center gap-2 text-xs"><Printer size={16} /> PDF olarak kaydet</button>
                  <button onClick={exportExcel} className="btn-ghost flex items-center gap-2 text-xs"><FileSpreadsheet size={16} /> Excel indir</button>
                </div>
              </div>

              <div className="overflow-auto">
                {/* Mobil kart görünümü (yazdırmada gizli) */}
                <div className="no-print flex flex-col gap-3 p-4 md:hidden">
                  {secili.matches.map((m) => (
                    <div key={m.id} className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--muted)]">{new Date(m.match_date + 'T00:00:00').toLocaleDateString('tr-TR')}</div>
                          <div className="mt-0.5 font-semibold leading-snug">{m.category_label}</div>
                          {m.note && <div className="mt-1 text-xs text-[var(--muted)]">{m.note}</div>}
                        </div>
                        <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[var(--green)] bg-[var(--green-soft)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--green)]">
                          {ROLE_LABELS[m.role]}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-[var(--panel)] p-2.5 text-xs">
                        <div>
                          <div className="text-[10px] text-[var(--muted)]">Maç</div>
                          <div className="font-medium">{tl(m.match_fee)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--muted)]">Yol</div>
                          <div className="font-medium">{tl(m.travel_fee)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--muted)]">Harcırah</div>
                          <div className="font-medium">{tl(m.harcirah)}</div>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                        <div className="text-sm font-bold text-[var(--green)]">{tl(m.total)}</div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => navigate('/mac-ekle?id=' + m.id)} className="flex items-center gap-1 rounded-lg border border-[var(--border-2)] px-2.5 py-1.5 text-xs text-[var(--blue)] hover:border-[var(--blue)]"><Pencil size={12} /> Düzenle</button>
                          {silmeOnayId === m.id ? (
                            <>
                              <button onClick={() => onDelete(m.id)} disabled={siliniyorId === m.id} className="flex items-center gap-1 rounded-lg border border-[var(--red)] bg-[color:rgba(255,107,94,0.12)] px-2.5 py-1.5 text-xs font-semibold text-[var(--red)]">{siliniyorId === m.id ? 'Siliniyor…' : 'Onayla'}</button>
                              <button onClick={() => setSilmeOnayId(null)} className="rounded-lg px-2 py-1.5 text-xs text-[var(--muted)]">Vazgeç</button>
                            </>
                          ) : (
                            <button onClick={() => setSilmeOnayId(m.id)} className="flex items-center gap-1 rounded-lg border border-[var(--red)] px-2.5 py-1.5 text-xs text-[var(--red)] hover:bg-[color:rgba(255,107,94,0.1)]"><Trash2 size={12} /> Sil</button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {/* Mobil aylık toplam özeti */}
                  <div className="rounded-xl border border-[var(--border-2)] bg-[color:rgba(255,107,94,0.06)] p-3.5 text-xs">
                    <div className="flex items-center justify-between font-bold text-[var(--red)]">
                      <span className="uppercase">Aylık Toplam</span>
                      <span className="text-base">{tl(secili.total)}</span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-[var(--muted)]">
                      <div>Maç: <span className="font-semibold text-[var(--text)]">{tl(secili.matches.reduce((a, m) => a + m.match_fee, 0))}</span></div>
                      <div>Yol: <span className="font-semibold text-[var(--text)]">{tl(secili.matches.reduce((a, m) => a + m.travel_fee, 0))}</span></div>
                      <div>Harcırah: <span className="font-semibold text-[var(--text)]">{tl(secili.matches.reduce((a, m) => a + m.harcirah, 0))}</span></div>
                    </div>
                  </div>
                </div>

                {/* Masaüstü & yazdırma tablo görünümü */}
                <table className="hidden w-full text-sm md:table print:table">
                  <thead className="sticky top-0 z-[1] text-left text-[10px] uppercase tracking-wide text-[var(--muted)]">
                    <tr className="bg-[var(--panel)]"><th className="px-5 py-3">Tarih</th><th className="px-5 py-3">Maç türü</th><th className="px-5 py-3">Görev</th><th className="px-5 py-3">Maç ücreti</th><th className="px-5 py-3">Yol</th><th className="px-5 py-3">Harcırah</th><th className="px-5 py-3">Toplam</th><th className="px-5 py-3 no-print">İşlem</th></tr>
                  </thead>
                  <tbody>
                    {secili.matches.map((m) => (
                      <tr key={m.id} className="border-t border-[var(--border)]">
                        <td className="px-5 py-3 align-middle font-semibold">{new Date(m.match_date + 'T00:00:00').toLocaleDateString('tr-TR')}</td>
                        <td className="px-5 py-3 align-middle">
                          <div>{m.category_label}</div>
                          {m.note && <div className="mt-0.5 text-xs text-[var(--muted)]">{m.note}</div>}
                        </td>
                        <td className="px-5 py-3 align-middle"><span className="inline-flex items-center whitespace-nowrap rounded-full border border-[var(--green)] bg-[var(--green-soft)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--green)]">{ROLE_LABELS[m.role]}</span></td>
                        <td className="px-5 py-3 align-middle">{tl(m.match_fee)}</td>
                        <td className="px-5 py-3 align-middle">{tl(m.travel_fee)}</td>
                        <td className="px-5 py-3 align-middle">{tl(m.harcirah)}</td>
                        <td className="px-5 py-3 align-middle font-semibold">{tl(m.total)}</td>
                        <td className="no-print px-5 py-3 align-middle">
                          <div className="flex gap-2">
                            <button onClick={() => navigate('/mac-ekle?id=' + m.id)} className="flex items-center gap-1 rounded-lg border border-[var(--border-2)] px-2 py-1 text-xs text-[var(--blue)] hover:border-[var(--blue)]"><Pencil size={12} /> Düzenle</button>
                            {silmeOnayId === m.id ? (
                              <button onClick={() => onDelete(m.id)} disabled={siliniyorId === m.id} className="flex items-center gap-1 rounded-lg border border-[var(--red)] bg-[color:rgba(255,107,94,0.12)] px-2 py-1 text-xs text-[var(--red)]">{siliniyorId === m.id ? 'Siliniyor…' : 'Onayla'}</button>
                            ) : (
                              <button onClick={() => setSilmeOnayId(m.id)} className="flex items-center gap-1 rounded-lg border border-[var(--red)] px-2 py-1 text-xs text-[var(--red)] hover:bg-[color:rgba(255,107,94,0.1)]"><Trash2 size={12} /> Sil</button>
                            )}
                            {silmeOnayId === m.id && <button onClick={() => setSilmeOnayId(null)} className="rounded-lg px-2 py-1 text-xs text-[var(--muted)]">Vazgeç</button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[var(--border-2)] bg-[color:rgba(255,107,94,0.05)] font-bold text-[var(--red)]">
                      <td className="px-5 py-3 uppercase text-xs" colSpan={3}>AYLIK TOPLAM</td>
                      <td className="px-5 py-3">{tl(secili.matches.reduce((a, m) => a + m.match_fee, 0))}</td>
                      <td className="px-5 py-3">{tl(secili.matches.reduce((a, m) => a + m.travel_fee, 0))}</td>
                      <td className="px-5 py-3">{tl(secili.matches.reduce((a, m) => a + m.harcirah, 0))}</td>
                      <td className="px-5 py-3">{tl(secili.total)}</td>
                      <td className="no-print px-5 py-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="no-print border-t border-[var(--border)] p-4 text-[11px] text-[var(--muted-2)]">PDF için açılan yazdırma penceresinde “PDF olarak kaydet” seçeneğini kullanın.</p>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
