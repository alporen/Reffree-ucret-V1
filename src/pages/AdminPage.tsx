import { useEffect, useState } from 'react';
import { Plus, Save, Trash2, Users } from 'lucide-react';
import { useAuth, turkceHata } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { readSeasons } from '../lib/matches';
import { notifySeasonsChanged } from '../lib/season';
import { DEFAULT_CATEGORIES, DEFAULT_TRAVEL_BANDS } from '../lib/seasonTemplates';
import type { Season } from '../lib/types';

interface Category {
  id: number;
  key: string;
  label: string;
  referee: number;
  assistant: number;
  fourth: number;
  sort_order: number;
}

interface Band {
  id: number;
  code: string;
  label: string;
  min_km: number | null;
  max_km: number | null;
  fee: number;
}

function safeNonNegative(value: string | number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function slugifyKey(label: string): string {
  const base = label
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${base || 'kategori'}_${Date.now().toString(36)}`;
}

export default function AdminPage() {
  const { profile } = useAuth();
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [bands, setBands] = useState<Band[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [mesaj, setMesaj] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  // Sezon oluşturma & silme
  const [sezonOlusturuluyor, setSezonOlusturuluyor] = useState(false);
  const [yeniSezonAdi, setYeniSezonAdi] = useState('');
  const [kayitAcik, setKayitAcik] = useState(false);
  const [sezonSilOnay, setSezonSilOnay] = useState(false);
  const [sezonSiliniyor, setSezonSiliniyor] = useState(false);

  // Kategori ekleme / silme / şablon
  const [silmeOnayId, setSilmeOnayId] = useState<number | null>(null);
  const [siliniyorId, setSiliniyorId] = useState<number | null>(null);
  const [kategoriEkleAcik, setKategoriEkleAcik] = useState(false);
  const [yeniKategoriAdi, setYeniKategoriAdi] = useState('');
  const [kategoriEkleniyor, setKategoriEkleniyor] = useState(false);
  const [sablonCatYukleniyor, setSablonCatYukleniyor] = useState(false);

  // Yol kademesi ekleme / silme / şablon
  const [bandSilmeOnayId, setBandSilmeOnayId] = useState<number | null>(null);
  const [bandSiliniyorId, setBandSiliniyorId] = useState<number | null>(null);
  const [bandEkleniyor, setBandEkleniyor] = useState(false);
  const [sablonBandYukleniyor, setSablonBandYukleniyor] = useState(false);

  const isAdmin = Boolean(profile?.is_admin);
  const seciliSezon = seasons.find((s) => s.id === seasonId) ?? null;

  useEffect(() => {
    if (!isAdmin) {
      setYukleniyor(false);
      return;
    }
    readSeasons().then(({ data }) => {
      setSeasons(data);
      setSeasonId(data[0]?.id ?? null);
      if (data.length === 0) setYukleniyor(false);
    });
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || seasonId == null) return;
    setYukleniyor(true);
    setSezonSilOnay(false);
    setSilmeOnayId(null);
    setBandSilmeOnayId(null);
    Promise.all([
      supabase.from('fee_categories').select('*').eq('season_id', seasonId).order('sort_order'),
      supabase.from('travel_bands').select('*').eq('season_id', seasonId).order('min_km', { ascending: true, nullsFirst: false }),
    ]).then(([c, b]) => {
      setCats((c.data ?? []) as Category[]);
      setBands((b.data ?? []) as Band[]);
      setYukleniyor(false);
    });
  }, [isAdmin, seasonId]);

  function setCat(id: number, alan: keyof Category, deger: string | number) {
    setCats((prev) =>
      prev.map((c) => (c.id === id ? { ...c, [alan]: alan === 'label' ? String(deger) : safeNonNegative(deger) } : c)),
    );
  }

  function setBand(id: number, alan: keyof Band, deger: string | number) {
    setBands((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        if (alan === 'label' || alan === 'code') return { ...b, [alan]: String(deger) };
        if (alan === 'min_km' || alan === 'max_km') {
          const s = String(deger).trim();
          return { ...b, [alan]: s === '' ? null : safeNonNegative(s) };
        }
        return { ...b, [alan]: safeNonNegative(deger) };
      }),
    );
  }

  async function kategoriSil(id: number) {
    setHata(null);
    setMesaj(null);
    setSiliniyorId(id);
    const { error } = await supabase.from('fee_categories').delete().eq('id', id);
    setSiliniyorId(null);
    setSilmeOnayId(null);
    if (error) {
      setHata(turkceHata(error.message));
      return;
    }
    setCats((p) => p.filter((x) => x.id !== id));
    setMesaj('Kategori silindi.');
  }

  async function kategoriEkle() {
    if (seasonId == null || kategoriEkleniyor) return;
    const label = yeniKategoriAdi.trim();
    if (!label) {
      setHata('Kategori adı gerekli.');
      return;
    }
    setHata(null);
    setMesaj(null);
    setKategoriEkleniyor(true);
    const maxOrder = cats.reduce((m, c) => Math.max(m, c.sort_order), 0);
    const { data, error } = await supabase
      .from('fee_categories')
      .insert({
        season_id: seasonId,
        key: slugifyKey(label),
        label,
        referee: 0,
        assistant: 0,
        fourth: 0,
        sort_order: maxOrder + 10,
      })
      .select()
      .single();
    setKategoriEkleniyor(false);
    if (error) {
      setHata(turkceHata(error.message));
      return;
    }
    setCats((prev) => [...prev, data as Category]);
    setYeniKategoriAdi('');
    setKategoriEkleAcik(false);
    setMesaj(`"${label}" kategorisi 0 TL ücretle eklendi.`);
  }

  async function varsayilanKategorileriYukle() {
    if (seasonId == null || sablonCatYukleniyor) return;
    setHata(null);
    setMesaj(null);
    setSablonCatYukleniyor(true);
    const rows = DEFAULT_CATEGORIES.map((c) => ({
      season_id: seasonId,
      key: c.key,
      label: c.label,
      referee: 0,
      assistant: 0,
      fourth: 0,
      sort_order: c.sort_order,
    }));
    const { data, error } = await supabase.from('fee_categories').insert(rows).select();
    setSablonCatYukleniyor(false);
    if (error) {
      setHata(turkceHata(error.message));
      return;
    }
    setCats(((data ?? []) as Category[]).sort((a, b) => a.sort_order - b.sort_order));
    setMesaj('Varsayılan maç kategorileri 0 TL olarak yüklendi.');
  }

  async function bandSil(id: number) {
    setHata(null);
    setMesaj(null);
    setBandSiliniyorId(id);
    const { error } = await supabase.from('travel_bands').delete().eq('id', id);
    setBandSiliniyorId(null);
    setBandSilmeOnayId(null);
    if (error) {
      setHata(turkceHata(error.message));
      return;
    }
    setBands((p) => p.filter((x) => x.id !== id));
    setMesaj('Yol kademesi silindi.');
  }

  async function bandEkle() {
    if (seasonId == null || bandEkleniyor) return;
    setHata(null);
    setMesaj(null);
    setBandEkleniyor(true);
    const mevcutKodlar = new Set(bands.map((b) => b.code));
    let nextNum = bands.length + 1;
    while (mevcutKodlar.has(String(nextNum))) nextNum += 1;
    const code = String(nextNum);
    const { data, error } = await supabase
      .from('travel_bands')
      .insert({
        season_id: seasonId,
        code,
        label: 'Yeni aralık',
        min_km: null,
        max_km: null,
        fee: 0,
      })
      .select()
      .single();
    setBandEkleniyor(false);
    if (error) {
      setHata(turkceHata(error.message));
      return;
    }
    setBands((prev) => [...prev, data as Band]);
    setMesaj('Yeni yol kademesi eklendi. Aralık ve ücreti düzenleyip kaydedin.');
  }

  async function varsayilanYolKademeleriniYukle() {
    if (seasonId == null || sablonBandYukleniyor) return;
    setHata(null);
    setMesaj(null);
    setSablonBandYukleniyor(true);
    const rows = DEFAULT_TRAVEL_BANDS.map((b) => ({
      season_id: seasonId,
      code: b.code,
      label: b.label,
      min_km: b.min_km,
      max_km: b.max_km,
      fee: 0,
    }));
    const { data, error } = await supabase.from('travel_bands').insert(rows).select();
    setSablonBandYukleniyor(false);
    if (error) {
      setHata(turkceHata(error.message));
      return;
    }
    setBands(((data ?? []) as Band[]).sort((a, b) => (a.min_km ?? Infinity) - (b.min_km ?? Infinity)));
    setMesaj('Varsayılan yol kademeleri (0 TL) yüklendi. Ücretleri girip kaydedebilirsiniz.');
  }

  async function kaydet() {
    setHata(null);
    setMesaj(null);
    setKaydediliyor(true);
    for (const c of cats) {
      const { error } = await supabase
        .from('fee_categories')
        .update({
          label: c.label.trim() || c.label,
          referee: safeNonNegative(c.referee),
          assistant: safeNonNegative(c.assistant),
          fourth: safeNonNegative(c.fourth),
          sort_order: safeNonNegative(c.sort_order),
        })
        .eq('id', c.id);
      if (error) {
        setKaydediliyor(false);
        return setHata(turkceHata(error.message));
      }
    }
    for (const b of bands) {
      const { error } = await supabase
        .from('travel_bands')
        .update({
          code: b.code.trim() || b.code,
          label: b.label.trim() || b.label,
          fee: safeNonNegative(b.fee),
          min_km: b.min_km,
          max_km: b.max_km,
        })
        .eq('id', b.id);
      if (error) {
        setKaydediliyor(false);
        return setHata(turkceHata(error.message));
      }
    }
    setKaydediliyor(false);
    setMesaj('Ücret tablosu kaydedildi.');
  }

  async function yeniSezon() {
    if (sezonOlusturuluyor) return;
    setHata(null);
    setMesaj(null);
    const label = yeniSezonAdi.trim();
    if (!label) return setHata('Sezon adı gerekli (ör. 2027-2028).');
    setSezonOlusturuluyor(true);
    try {
      const { data: season, error: sErr } = await supabase.from('seasons').insert({ label }).select().single();
      if (sErr) {
        setHata(turkceHata(sErr.message));
        return;
      }
      const newId = season.id;

      // Mevcut sezondaki kategori listesini al; boşsa varsayılan şablonu kullan. Tüm ücretler 0 TL.
      let srcCats: { key: string; label: string; sort_order: number }[] = [];
      if (seasonId != null) {
        const { data, error: cErr } = await supabase
          .from('fee_categories')
          .select('key, label, sort_order')
          .eq('season_id', seasonId)
          .order('sort_order');
        if (cErr) {
          setHata(turkceHata(cErr.message));
          return;
        }
        srcCats = data ?? [];
      }
      const catTemplates = srcCats.length > 0 ? srcCats : DEFAULT_CATEGORIES;
      const { error: catInsErr } = await supabase.from('fee_categories').insert(
        catTemplates.map((c) => ({
          season_id: newId,
          key: c.key,
          label: c.label,
          referee: 0,
          assistant: 0,
          fourth: 0,
          sort_order: c.sort_order,
        })),
      );
      if (catInsErr) {
        setHata(turkceHata(catInsErr.message));
        return;
      }

      // Mevcut sezondaki yol kademelerini al; boşsa varsayılan km şablonunu kullan. Tüm ücretler 0 TL.
      let srcBands: { code: string; label: string; min_km: number | null; max_km: number | null }[] = [];
      if (seasonId != null) {
        const { data, error: bErr } = await supabase
          .from('travel_bands')
          .select('code, label, min_km, max_km')
          .eq('season_id', seasonId)
          .order('min_km', { ascending: true, nullsFirst: false });
        if (bErr) {
          setHata(turkceHata(bErr.message));
          return;
        }
        srcBands = data ?? [];
      }
      const bandTemplates = srcBands.length > 0 ? srcBands : DEFAULT_TRAVEL_BANDS;
      const { error: bandInsErr } = await supabase.from('travel_bands').insert(
        bandTemplates.map((b) => ({
          season_id: newId,
          code: b.code,
          label: b.label,
          min_km: b.min_km,
          max_km: b.max_km,
          fee: 0,
        })),
      );
      if (bandInsErr) {
        setHata(turkceHata(bandInsErr.message));
        return;
      }

      setYeniSezonAdi('');
      setKayitAcik(false);
      const { data: all } = await readSeasons();
      setSeasons(all);
      setSeasonId(newId);
      notifySeasonsChanged();
      setMesaj(`"${label}" sezonu oluşturuldu. Tüm maç kategorileri ve yol kademeleri 0 TL olarak eklendi; ücretleri yazıp kaydedebilirsiniz.`);
    } finally {
      setSezonOlusturuluyor(false);
    }
  }

  async function sezonuSil() {
    if (seasonId == null || sezonSiliniyor) return;
    if (seasons.length <= 1) {
      setHata('En az bir sezon kalmalıdır; son sezonu silemezsiniz.');
      setSezonSilOnay(false);
      return;
    }
    const silinenAdi = seciliSezon?.label ?? '';
    setHata(null);
    setMesaj(null);
    setSezonSiliniyor(true);
    const { error } = await supabase.from('seasons').delete().eq('id', seasonId);
    setSezonSiliniyor(false);
    setSezonSilOnay(false);
    if (error) {
      setHata(turkceHata(error.message));
      return;
    }
    const { data: all } = await readSeasons();
    setSeasons(all);
    setSeasonId(all[0]?.id ?? null);
    notifySeasonsChanged();
    setMesaj(`"${silinenAdi}" sezonu silindi.`);
  }

  if (!isAdmin) {
    return (
      <div className="panel mx-auto mt-6 max-w-xl p-8 text-center">
        <Users className="mx-auto text-[var(--muted)]" size={32} />
        <h2 className="mt-3 text-lg font-semibold">Yönetici değilsiniz</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Ücret tablosunu yalnızca yönetici düzenleyebilir.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--green)]">YÖNETİCİ</div>
          <h1 className="mt-1 text-2xl font-bold">Ücret tablosu</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Maç ücretleri ve yol kademelerini düzenleyin.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input w-44"
            aria-label="Sezon seçin"
            value={seasonId ?? ''}
            onChange={(e) => setSeasonId(Number(e.target.value))}
          >
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          {seciliSezon && !sezonSilOnay && (
            <button
              type="button"
              onClick={() => {
                setHata(null);
                setMesaj(null);
                setSezonSilOnay(true);
              }}
              disabled={seasons.length <= 1}
              title={seasons.length <= 1 ? 'En az bir sezon kalmalıdır' : `${seciliSezon.label} sezonunu sil`}
              className="btn-ghost flex items-center gap-1.5 border-[var(--red)]/40 text-xs text-[var(--red)] hover:bg-[color:rgba(255,107,94,0.1)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 size={14} /> Sezonu sil
            </button>
          )}
        </div>
      </div>

      {sezonSilOnay && seciliSezon && (
        <div className="panel mt-4 flex flex-wrap items-center justify-between gap-3 border-[var(--red)] bg-[color:rgba(255,107,94,0.06)] p-4">
          <p className="text-xs text-[var(--text)]">
            <strong>{seciliSezon.label}</strong> sezonunu ve bu sezona ait ücret/yol tablosunu silmek istediğinize emin misiniz?
            <span className="ml-1 text-[var(--muted)]">(Kayıtlı maç bulunan sezonlar silinemez.)</span>
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={sezonSiliniyor}
              onClick={sezonuSil}
              className="rounded-lg border border-[var(--red)] bg-[color:rgba(255,107,94,0.15)] px-3 py-1.5 text-xs font-semibold text-[var(--red)]"
            >
              {sezonSiliniyor ? 'Siliniyor…' : 'Evet, sezonu sil'}
            </button>
            <button
              type="button"
              disabled={sezonSiliniyor}
              onClick={() => setSezonSilOnay(false)}
              className="rounded-lg px-3 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--text)]"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

      {hata && <div className="panel mt-4 border-[var(--red)] p-3 text-xs text-[var(--red)]">{hata}</div>}
      {mesaj && <div className="panel mt-4 border-[var(--green)] p-3 text-xs text-[var(--green)]">{mesaj}</div>}

      <button onClick={() => setKayitAcik((v) => !v)} className="btn-ghost mt-4 flex items-center gap-2 text-xs">
        <Plus size={14} /> Yeni sezon oluştur
      </button>
      {kayitAcik && (
        <div className="panel mt-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              className="input min-w-[180px] flex-1"
              placeholder="2027-2028"
              value={yeniSezonAdi}
              onChange={(e) => setYeniSezonAdi(e.target.value)}
              disabled={sezonOlusturuluyor}
            />
            <button onClick={yeniSezon} disabled={sezonOlusturuluyor} className="btn-primary py-2 text-sm">
              {sezonOlusturuluyor ? 'Oluşturuluyor…' : 'Şablonla oluştur (ücretler 0 TL)'}
            </button>
          </div>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Tüm maç kategorileri ve standart km aralıkları otomatik eklenir; tüm ücretler manuel doldurmanız için 0 TL olarak başlar.
          </p>
        </div>
      )}

      {yukleniyor ? (
        <div className="p-10 text-center text-sm text-[var(--muted)]">Yükleniyor…</div>
      ) : (
        <>
          <section className="panel mt-6 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-5">
              <div>
                <h2 className="font-semibold">Maç kategorileri ve ücretler</h2>
                <p className="text-xs text-[var(--muted)]">Harcırah ücretin %25 (ev sahibi) / %50 (deplasman) olarak hesaplanır.</p>
              </div>
              <button
                type="button"
                onClick={() => setKategoriEkleAcik((v) => !v)}
                className="btn-ghost flex items-center gap-1.5 text-xs"
              >
                <Plus size={14} /> Kategori ekle
              </button>
            </div>

            {kategoriEkleAcik && (
              <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-2,transparent)] px-5 py-3">
                <input
                  className="input min-w-[200px] flex-1"
                  placeholder="Yeni kategori adı (ör. Bölgesel Amatör)"
                  value={yeniKategoriAdi}
                  onChange={(e) => setYeniKategoriAdi(e.target.value)}
                  disabled={kategoriEkleniyor}
                />
                <button
                  type="button"
                  onClick={kategoriEkle}
                  disabled={kategoriEkleniyor}
                  className="btn-primary py-2 text-xs"
                >
                  {kategoriEkleniyor ? 'Ekleniyor…' : 'Ekle (0 TL)'}
                </button>
              </div>
            )}

            {cats.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-[var(--muted)]">Bu sezonda henüz maç kategorisi yok.</p>
                <button
                  type="button"
                  onClick={varsayilanKategorileriYukle}
                  disabled={sablonCatYukleniyor}
                  className="btn-primary mt-3 text-xs"
                >
                  {sablonCatYukleniyor ? 'Yükleniyor…' : 'Varsayılan maç kategorilerini yükle (0 TL)'}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-[10px] uppercase tracking-wide text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3">Hakem</th>
                      <th className="px-4 py-3">Yardımcı</th>
                      <th className="px-4 py-3">4. Hakem</th>
                      <th className="px-4 py-3">Sıra</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {cats.map((c) => (
                      <tr key={c.id} className="border-t border-[var(--border)]">
                        <td className="px-4 py-2">
                          <input className="input" value={c.label} onChange={(e) => setCat(c.id, 'label', e.target.value)} />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            className="input"
                            value={c.referee}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setCat(c.id, 'referee', e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            className="input"
                            value={c.assistant}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setCat(c.id, 'assistant', e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            className="input"
                            value={c.fourth}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setCat(c.id, 'fourth', e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            className="input"
                            value={c.sort_order}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setCat(c.id, 'sort_order', e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-2 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {silmeOnayId === c.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={siliniyorId === c.id}
                                  onClick={() => kategoriSil(c.id)}
                                  className="rounded-lg border border-[var(--red)] bg-[color:rgba(255,107,94,0.12)] px-2 py-1 text-xs font-semibold text-[var(--red)]"
                                >
                                  {siliniyorId === c.id ? 'Siliniyor…' : 'Onayla'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSilmeOnayId(null)}
                                  className="rounded-lg px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--text)]"
                                >
                                  Vazgeç
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                aria-label={`${c.label} kategorisini sil`}
                                className="rounded-lg p-1.5 text-[var(--red)] hover:bg-[color:rgba(255,107,94,0.1)]"
                                onClick={() => setSilmeOnayId(c.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel mt-4 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-5">
              <div>
                <h2 className="font-semibold">Yol ücreti kademeleri</h2>
                <p className="text-xs text-[var(--muted)]">KM aralıkları ve yol ücretlerini düzenleyebilir veya yeni kademe ekleyebilirsiniz.</p>
              </div>
              <button
                type="button"
                onClick={bandEkle}
                disabled={bandEkleniyor}
                className="btn-ghost flex items-center gap-1.5 text-xs"
              >
                <Plus size={14} /> {bandEkleniyor ? 'Ekleniyor…' : 'Kademe ekle'}
              </button>
            </div>

            {bands.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-[var(--muted)]">Bu sezonda henüz yol ücreti kademesi yok.</p>
                <button
                  type="button"
                  onClick={varsayilanYolKademeleriniYukle}
                  disabled={sablonBandYukleniyor}
                  className="btn-primary mt-3 text-xs"
                >
                  {sablonBandYukleniyor ? 'Yükleniyor…' : 'Varsayılan km şablonunu yükle (0 TL)'}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-[10px] uppercase tracking-wide text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-3">Kod</th>
                      <th className="px-4 py-3">Aralık</th>
                      <th className="px-4 py-3">Min km</th>
                      <th className="px-4 py-3">Max km</th>
                      <th className="px-4 py-3">Ücret (TL)</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {bands.map((b) => (
                      <tr key={b.id} className="border-t border-[var(--border)]">
                        <td className="px-4 py-2">
                          <input className="input" value={b.code} onChange={(e) => setBand(b.id, 'code', e.target.value)} />
                        </td>
                        <td className="px-4 py-2">
                          <input className="input" value={b.label} onChange={(e) => setBand(b.id, 'label', e.target.value)} />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            className="input"
                            value={b.min_km ?? ''}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setBand(b.id, 'min_km', e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            className="input"
                            placeholder="Sınırsız"
                            value={b.max_km ?? ''}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setBand(b.id, 'max_km', e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            className="input"
                            value={b.fee}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setBand(b.id, 'fee', e.target.value)}
                          />
                        </td>
                        <td className="px-4 py-2 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {bandSilmeOnayId === b.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={bandSiliniyorId === b.id}
                                  onClick={() => bandSil(b.id)}
                                  className="rounded-lg border border-[var(--red)] bg-[color:rgba(255,107,94,0.12)] px-2 py-1 text-xs font-semibold text-[var(--red)]"
                                >
                                  {bandSiliniyorId === b.id ? 'Siliniyor…' : 'Onayla'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBandSilmeOnayId(null)}
                                  className="rounded-lg px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--text)]"
                                >
                                  Vazgeç
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                aria-label={`${b.label} kademesini sil`}
                                className="rounded-lg p-1.5 text-[var(--red)] hover:bg-[color:rgba(255,107,94,0.1)]"
                                onClick={() => setBandSilmeOnayId(b.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <button onClick={kaydet} disabled={kaydediliyor} className="btn-primary mt-6 flex items-center gap-2">
            <Save size={16} /> {kaydediliyor ? 'Kaydediliyor…' : 'Ücret tablosunu kaydet'}
          </button>
        </>
      )}
    </div>
  );
}
