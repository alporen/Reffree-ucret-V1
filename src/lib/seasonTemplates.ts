/** Yeni sezon oluştururken veya boş tabloyu doldururken kullanılan varsayılan şablonlar. */

export interface CategoryTemplate {
  key: string;
  label: string;
  sort_order: number;
}

export interface TravelBandTemplate {
  code: string;
  label: string;
  min_km: number | null;
  max_km: number | null;
}

export const DEFAULT_CATEGORIES: CategoryTemplate[] = [
  { key: 'paf_u19', label: 'PAF U19', sort_order: 10 },
  { key: 'women_sl', label: 'Kadın SL', sort_order: 20 },
  { key: 'futsal', label: 'Futsal', sort_order: 30 },
  { key: 'beach', label: 'Plaj', sort_order: 40 },
  { key: 'sal', label: 'SAL', sort_order: 50 },
  { key: 'league_1k', label: '1K', sort_order: 60 },
  { key: 'league_2k', label: '2K', sort_order: 70 },
  { key: 'women_1', label: 'Kadınlar 1. Ligi', sort_order: 80 },
  { key: 'women_2', label: 'Kadınlar 2. Ligi', sort_order: 90 },
  { key: 'women_3', label: 'Kadınlar 3. Ligi', sort_order: 100 },
  { key: 'u19', label: 'U19', sort_order: 110 },
  { key: 'u18', label: 'U18', sort_order: 120 },
  { key: 'u17', label: 'U17', sort_order: 130 },
  { key: 'u16', label: 'U16', sort_order: 140 },
  { key: 'u15', label: 'U15', sort_order: 150 },
  { key: 'deaf', label: 'İşitme Engelliler', sort_order: 160 },
  { key: 'u14', label: 'U14', sort_order: 170 },
  { key: 'u13', label: 'U13', sort_order: 180 },
  { key: 'u12', label: 'U12', sort_order: 190 },
  { key: 'u11', label: 'U11', sort_order: 200 },
  { key: 'u10', label: 'U10', sort_order: 210 },
  { key: 'futsal_il', label: 'Futsal İl', sort_order: 220 },
  { key: 'beach_il', label: 'Plaj İl', sort_order: 230 },
  { key: 'indoor', label: 'Halı Saha', sort_order: 240 },
  { key: 'tournament', label: 'Özel Turnuvalar', sort_order: 250 },
];

export const DEFAULT_TRAVEL_BANDS: TravelBandTemplate[] = [
  { code: '1', label: '0–20 km', min_km: 0, max_km: 20 },
  { code: '2', label: '21–50 km', min_km: 21, max_km: 50 },
  { code: '3', label: '51–75 km', min_km: 51, max_km: 75 },
  { code: '4', label: '76–100 km', min_km: 76, max_km: 100 },
  { code: '5', label: '101–199 km', min_km: 101, max_km: 199 },
  { code: '6', label: '200+ km', min_km: 200, max_km: null },
];
