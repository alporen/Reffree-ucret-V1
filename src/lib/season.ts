import { useEffect, useState } from 'react';
import { readSeasons } from './matches';
import type { Season } from './types';

export const SEASON_KEY = 'hakem-sezon';

/** Aynı sekmedeki tüm useSeason örneklerini senkronlamak için özel olaylar. */
const SEZON_OLAYI = 'hakem-sezon-degisti';
export const SEASONS_CHANGED_EVENT = 'hakem-sezonlar-degisti';

export function notifySeasonsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SEASONS_CHANGED_EVENT));
  }
}

function okuKayitliSezon(): number | null {
  try {
    const v = localStorage.getItem(SEASON_KEY);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

/** Sezon tercihini localStorage'da saklar; Ayarlar, Profil ve Profil menüsü paylaşır. */
export function useSeason() {
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [sezonId, setSezonId] = useState<number | null>(() => okuKayitliSezon());
  const [yukleniyor, setYukleniyor] = useState(true);

  useEffect(() => {
    const yukle = () => {
      readSeasons().then(({ data }) => {
        setSeasons(data);
        const kayitli = okuKayitliSezon();
        setSezonId((mevcut) => {
          const aday = mevcut ?? kayitli;
          if (aday != null && data.some((s) => s.id === aday)) return aday;
          const ilk = data[0]?.id ?? null;
          try {
            if (ilk != null) localStorage.setItem(SEASON_KEY, String(ilk));
            else localStorage.removeItem(SEASON_KEY);
          } catch {
            /* yok say */
          }
          return ilk;
        });
        setYukleniyor(false);
      });
    };

    yukle();

    // Başka bir bileşen (ör. profil menüsü) sezonu değiştirdiğinde güncelle
    const onOlay = (e: Event) => {
      const detay = (e as CustomEvent<number>).detail;
      if (typeof detay === 'number') setSezonId(detay);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === SEASON_KEY) setSezonId(e.newValue ? Number(e.newValue) : null);
    };
    window.addEventListener(SEZON_OLAYI, onOlay);
    window.addEventListener(SEASONS_CHANGED_EVENT, yukle);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SEZON_OLAYI, onOlay);
      window.removeEventListener(SEASONS_CHANGED_EVENT, yukle);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  function setSezon(id: number) {
    setSezonId(id);
    try {
      localStorage.setItem(SEASON_KEY, String(id));
    } catch {
      /* yok say */
    }
    window.dispatchEvent(new CustomEvent<number>(SEZON_OLAYI, { detail: id }));
  }

  return { seasons, sezonId, setSezon, yukleniyor };
}
