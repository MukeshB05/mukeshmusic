import type {
  ActiveFestival,
  BuiltinFestival,
  FestivalConfig,
  FestivalTheme,
} from '../types';

export const FEST_KEY = 'mm4u_festival_cfg_v1';
export const FEST_DISMISS_KEY = 'mm4u_festival_dismiss_v1';
export const FEST_THEMES = new Set<FestivalTheme>([
  'royal',
  'gold',
  'crimson',
  'emerald',
  'saffron',
  'rose',
]);
export const FEST_DATE_RE = /^(\d{2}-\d{2}|\d{4}-\d{2}-\d{2})$/;

export const festPad = (n: number): string => String(n).padStart(2, '0');
export const festYmd = (d: Date): string =>
  `${d.getFullYear()}-${festPad(d.getMonth() + 1)}-${festPad(d.getDate())}`;

export function festParseYmd(s: string | null | undefined): Date | null {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  const d = new Date(y, mo - 1, da);
  return d.getFullYear() === y && d.getMonth() === mo - 1 && d.getDate() === da ? d : null;
}

export function calcEaster(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

export const FEST_MOVABLE: Record<string, Record<number, string>> = {
  pongal: { 2025: '01-14', 2026: '01-14', 2027: '01-15', 2028: '01-15' },
  holi: { 2025: '03-14', 2026: '03-04', 2027: '03-22', 2028: '03-11' },
  ugadi: { 2025: '03-30', 2026: '03-19', 2027: '04-07', 2028: '03-27' },
  eid_fitr: { 2025: '03-31', 2026: '03-20', 2027: '03-10', 2028: '02-27' },
  eid_adha: { 2025: '06-07', 2026: '05-27', 2027: '05-17', 2028: '05-06' },
  onam: { 2025: '09-05', 2026: '08-26', 2027: '09-12', 2028: '09-01' },
  dussehra: { 2025: '10-02', 2026: '10-20', 2027: '10-09', 2028: '09-27' },
  diwali: { 2025: '10-20', 2026: '11-08', 2027: '10-29', 2028: '10-17' },
};

export const BUILTIN_FESTIVALS: BuiltinFestival[] = [
  { id: 'newyear', name: 'Happy New Year!', icon: 'fa-champagne-glasses', theme: 'royal', md: '01-01', msg: 'Wishing you a joyful year filled with great music.', local: { tamil: 'இனிய புத்தாண்டு நல்வாழ்த்துக்கள்!', malayalam: 'പുതുവത്സരാശംസകൾ!', hindi: 'नव वर्ष की हार्दिक शुभकामनाएँ!', telugu: 'నూతన సంవత్సర శుభాకాంక్షలు!', kannada: 'ಹೊಸ ವರ್ಷದ ಶುಭಾಶಯಗಳು!' } },
  { id: 'pongal', name: 'Happy Pongal & Makar Sankranti!', icon: 'fa-sun', theme: 'saffron', movable: 'pongal', fallback: '01-14', msg: 'May harvest blessings, happiness, and sweet melodies fill your home.', local: { tamil: 'இனிய பொங்கல் நல்வாழ்த்துக்கள்!', malayalam: 'മകരസംക്രാന്തി ആശംസകൾ!', hindi: 'मकर संक्रांति की हार्दिक शुभकामनाएँ!', telugu: 'సంక్రాంతి శుభాకాంక్షలు!', kannada: 'ಮಕರ ಸಂಕ್ರಾಂತಿ ಶುಭಾಶಯಗಳು!' } },
  { id: 'republic', name: 'Happy Republic Day!', icon: 'fa-flag', theme: 'saffron', md: '01-26', msg: 'Celebrating unity, freedom, and the spirit of India.', local: { tamil: 'குடியரசு தின நல்வாழ்த்துக்கள்!', malayalam: 'റിപ്പബ്ലിക് ദിനാശംസകൾ!', hindi: 'गणतंत्र दिवस की हार्दिक शुभकामनाएँ!' } },
  { id: 'valentine', name: "Happy Valentine's Day!", icon: 'fa-heart', theme: 'rose', md: '02-14', msg: 'Share love and timeless romantic songs today.' },
  { id: 'womensday', name: "Happy Women's Day!", icon: 'fa-award', theme: 'rose', md: '03-08', msg: 'Celebrating strength, grace, and inspiration every day.' },
  { id: 'holi', name: 'Happy Holi!', icon: 'fa-palette', theme: 'rose', movable: 'holi', msg: 'Wishing you a bright festival of colors, laughter, and songs.', local: { hindi: 'होली की हार्दिक शुभकामनाएँ!', tamil: 'இனிய ஹோலி நல்வாழ்த்துக்கள்!', telugu: 'హోలీ శుభాకాంక్షలు!', kannada: 'ಹೋಳಿ ಹಬ್ಬದ ಶುಭಾಶಯಗಳು!' } },
  { id: 'ugadi', name: 'Happy Ugadi & Gudi Padwa!', icon: 'fa-seedling', theme: 'emerald', movable: 'ugadi', msg: 'Wishing you peace, prosperity, and fresh beginnings.', local: { telugu: 'ఉగాది శుభాకాంక్షలు!', kannada: 'ಯುಗಾದಿ ಹಬ್ಬದ ಶುಭಾಶಯಗಳು!' } },
  { id: 'eid_fitr', name: 'Eid Mubarak!', icon: 'fa-moon', theme: 'emerald', movable: 'eid_fitr', msg: 'Warm Eid-ul-Fitr wishes of peace, joy, and togetherness. (Date may vary by moon sighting.)', local: { tamil: 'இனிய ரம்ஜான் நல்வாழ்த்துக்கள்!', malayalam: 'ഈദ് മുബാറക്!', hindi: 'ईद मुबारक!' } },
  { id: 'goodfriday', name: 'Good Friday', icon: 'fa-dove', theme: 'royal', easterOffset: -2, msg: 'Wishing you quiet reflection, grace, and peace.' },
  { id: 'easter', name: 'Happy Easter!', icon: 'fa-sun', theme: 'gold', easterOffset: 0, msg: 'Wishing you hope, renewal, and bright blessings today.', local: { tamil: 'இனிய ஈஸ்டர் நல்வாழ்த்துக்கள்!', malayalam: 'ഈസ്റ്റർ ആശംസകൾ!' } },
  { id: 'tamil_newyear', name: 'Happy Tamil New Year (Puthandu)!', icon: 'fa-star', theme: 'gold', md: '04-14', msg: 'Wishing you prosperity, good health, and joyful tunes all year.', local: { tamil: 'இனிய தமிழ் புத்தாண்டு நல்வாழ்த்துக்கள்!' } },
  { id: 'vishu', name: 'Happy Vishu!', icon: 'fa-sun', theme: 'gold', md: '04-15', msg: 'May this Vishu bring golden blessings and happiness.', local: { malayalam: 'വിഷു ആശംസകൾ!' } },
  { id: 'mayday', name: 'Happy May Day!', icon: 'fa-hands-helping', theme: 'crimson', md: '05-01', msg: 'Saluting every worker’s dedication and hard work.', local: { tamil: 'உழைப்பாளர் தின நல்வாழ்த்துக்கள்!', malayalam: 'മെയ് ദിനാശംസകൾ!' } },
  { id: 'eid_adha', name: 'Eid-ul-Adha Mubarak!', icon: 'fa-moon', theme: 'emerald', movable: 'eid_adha', msg: 'Warm Bakrid wishes of kindness, faith, and joy. (Date may vary by moon sighting.)', local: { tamil: 'இனிய பக்ரீத் நல்வாழ்த்துக்கள்!', malayalam: 'ബക്രീദ് ആശംസകൾ!', hindi: 'ईद-उल-अज़हा मुबारक!' } },
  { id: 'musicday', name: 'Happy World Music Day!', icon: 'fa-music', theme: 'royal', md: '06-21', msg: 'Celebrate every beat, melody, and song that moves you.' },
  { id: 'independence', name: 'Happy Independence Day!', icon: 'fa-flag', theme: 'saffron', md: '08-15', msg: 'Proudly celebrating India’s freedom and harmony.', local: { tamil: 'சுதந்திர தின நல்வாழ்த்துக்கள்!', malayalam: 'സ്വാതന്ത്ര്യ ദിനാശംസകൾ!', hindi: 'स्वतंत्रता दिवस की हार्दिक शुभकामनाएँ!' } },
  { id: 'onam', name: 'Happy Onam!', icon: 'fa-spa', theme: 'gold', movable: 'onam', msg: 'Wishing you a joyful Thiruvonam filled with harmony and music.', local: { malayalam: 'ഓണാശംസകൾ!', tamil: 'இனிய ஓணம் நல்வாழ்த்துக்கள்!' } },
  { id: 'teachersday', name: "Happy Teachers' Day!", icon: 'fa-book-open', theme: 'royal', md: '09-05', msg: 'Grateful wishes to every teacher and mentor.' },
  { id: 'gandhi', name: 'Gandhi Jayanti', icon: 'fa-dove', theme: 'emerald', md: '10-02', msg: 'Remembering peace, truth, and harmony.' },
  { id: 'dussehra', name: 'Happy Dussehra & Vijayadashami!', icon: 'fa-star', theme: 'saffron', movable: 'dussehra', msg: 'Celebrating the triumph of light, wisdom, and goodness.', local: { tamil: 'இனிய விஜயதசமி நல்வாழ்த்துக்கள்!', malayalam: 'വിജയദശമി ആശംസകൾ!', hindi: 'दशहरा की हार्दिक शुभकामनाएँ!', telugu: 'దసరా శుభాకాంక్షలు!', kannada: 'ದಸರಾ ಹಬ್ಬದ ಶುಭಾಶಯಗಳು!' } },
  { id: 'diwali', name: 'Happy Diwali (Deepavali)!', icon: 'fa-fire', theme: 'gold', movable: 'diwali', msg: 'May the festival of lights bring joy, peace, and celebration.', local: { tamil: 'இனிய தீபாவளி நல்வாழ்த்துக்கள்!', malayalam: 'ദീപാവലി ആശംസകൾ!', hindi: 'दीपावली की हार्दिक शुभकामनाएँ!', telugu: 'దీపావళి శుభాకాంక్షలు!', kannada: 'ದೀಪಾವಳಿ ಹಬ್ಬದ ಶುಭಾಶಯಗಳು!' } },
  { id: 'childrensday', name: "Happy Children's Day!", icon: 'fa-smile', theme: 'rose', md: '11-14', msg: 'Wishing smiles, laughter, and wonder to every child.' },
  { id: 'xmas_eve', name: 'Warm Christmas Eve Wishes!', icon: 'fa-gift', theme: 'crimson', md: '12-24', msg: 'Cozy tunes and festive cheer as Christmas arrives tomorrow.' },
  { id: 'christmas', name: 'Merry Christmas!', icon: 'fa-gift', theme: 'crimson', md: '12-25', msg: 'Wishing you warmth, love, peace, and joyful carols.', local: { tamil: 'இனிய கிறிஸ்துமஸ் நல்வாழ்த்துக்கள்!', malayalam: 'ക്രിസ്മസ് ആശംസകൾ!', hindi: 'क्रिसमस की हार्दिक शुभकामनाएँ!', telugu: 'క్రిస్మస్ శుభాకాంక్షలు!', kannada: 'ಕ್ರಿಸ್ಮಸ್ ಶುಭಾಶಯಗಳು!' } },
  { id: 'nye', name: "Happy New Year's Eve!", icon: 'fa-music', theme: 'royal', md: '12-31', msg: 'Turn up the music and welcome the new year in style!' },
];

export const defaultFestCfg = (): FestivalConfig => ({
  enabled: true,
  splash: true,
  daily: false,
  local: true,
  disabled: {},
  custom: [],
  override: null,
});

export function sanitizeFestCfg(raw: unknown): FestivalConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const cfg = defaultFestCfg();
  if (typeof r.enabled === 'boolean') cfg.enabled = r.enabled;
  if (typeof r.splash === 'boolean') cfg.splash = r.splash;
  if (typeof r.daily === 'boolean') cfg.daily = r.daily;
  if (typeof r.local === 'boolean') cfg.local = r.local;
  if (r.disabled && typeof r.disabled === 'object' && !Array.isArray(r.disabled)) {
    for (const k of Object.keys(r.disabled as Record<string, unknown>).slice(0, 100)) {
      if ((r.disabled as Record<string, unknown>)[k]) cfg.disabled[String(k).slice(0, 40)] = true;
    }
  }
  if (Array.isArray(r.custom)) {
    cfg.custom = r.custom
      .slice(0, 100)
      .filter(
        (x): x is Record<string, unknown> =>
          Boolean(x && typeof x === 'object' && (x as Record<string, unknown>).id && (x as Record<string, unknown>).name && FEST_DATE_RE.test(String((x as Record<string, unknown>).date || '')))
      )
      .map((x) => {
        const theme = String(x.theme || 'gold') as FestivalTheme;
        return {
          id: String(x.id).slice(0, 40),
          name: String(x.name).trim().slice(0, 60),
          date: String(x.date),
          msg: String(x.msg || 'Warm wishes from MukeshMusic4U').trim().slice(0, 160),
          theme: FEST_THEMES.has(theme) ? theme : 'gold',
          enabled: x.enabled !== false,
        };
      })
      .filter((x) => x.name.length > 0);
  }
  if (r.override && typeof r.override === 'object' && !Array.isArray(r.override)) {
    const ov = r.override as Record<string, unknown>;
    const title = String(ov.title || '').trim().slice(0, 80);
    if (title) {
      const theme = String(ov.theme || 'royal') as FestivalTheme;
      cfg.override = {
        title,
        msg: String(ov.msg || '').trim().slice(0, 160),
        theme: FEST_THEMES.has(theme) ? theme : 'royal',
        until: /^\d{4}-\d{2}-\d{2}$/.test(String(ov.until || '')) ? String(ov.until) : '',
      };
    }
  }
  return cfg;
}

export function loadFestCfg(): FestivalConfig {
  try {
    return sanitizeFestCfg(JSON.parse(localStorage.getItem(FEST_KEY) || 'null')) || defaultFestCfg();
  } catch {
    return defaultFestCfg();
  }
}

export function saveFestCfgLocal(cfg: FestivalConfig): void {
  try {
    localStorage.setItem(FEST_KEY, JSON.stringify(cfg));
  } catch {}
}

export function festDateForYear(
  f: { md?: string; movable?: string; fallback?: string; easterOffset?: number; custom?: boolean; date?: string },
  year: number
): string | null {
  if (f.custom && f.date) {
    return f.date.length === 10 ? (Number(f.date.slice(0, 4)) === year ? f.date : null) : `${year}-${f.date}`;
  }
  if (f.md) return `${year}-${f.md}`;
  if (f.easterOffset != null) {
    const e = calcEaster(year);
    e.setDate(e.getDate() + f.easterOffset);
    return festYmd(e);
  }
  if (f.movable) {
    const md = FEST_MOVABLE[f.movable]?.[year];
    if (md) return `${year}-${md}`;
    if (f.fallback) return `${year}-${f.fallback}`;
  }
  return null;
}

export function getActiveFestival(
  cfg: FestivalConfig,
  homeLang: string,
  dateObj?: Date | null
): ActiveFestival | null {
  if (!cfg.enabled) return null;
  const d = dateObj || new Date();
  const ymd = festYmd(d);
  const year = d.getFullYear();

  if (cfg.override && cfg.override.title) {
    if (!cfg.override.until || ymd <= cfg.override.until) {
      return {
        id: 'override',
        name: cfg.override.title,
        msg: cfg.override.msg || 'Warm wishes from MukeshMusic4U',
        theme: cfg.override.theme || 'royal',
        icon: 'fa-bullhorn',
        isOverride: true,
        ymd,
      };
    }
  }

  for (const f of cfg.custom) {
    if (f.enabled === false) continue;
    const match = f.date.length === 10 ? f.date : `${year}-${f.date}`;
    if (match === ymd) {
      return { id: f.id, name: f.name, msg: f.msg, theme: f.theme, icon: 'fa-star', custom: true, ymd };
    }
  }

  for (const f of BUILTIN_FESTIVALS) {
    if (cfg.disabled[f.id]) continue;
    if (festDateForYear(f, year) === ymd) {
      const loc = (cfg.local && f.local?.[homeLang]) || '';
      return { id: f.id, name: f.name, msg: f.msg, sub: loc, theme: f.theme, icon: f.icon || 'fa-star', ymd };
    }
  }

  if (cfg.daily) {
    const hr = d.getHours();
    const greet = hr < 12 ? 'Good Morning!' : hr < 17 ? 'Good Afternoon!' : 'Good Evening!';
    return {
      id: `daily_${greet.toLowerCase().replace(/\W+/g, '')}`,
      name: greet,
      msg: 'Enjoy nonstop music on MukeshMusic4U.',
      theme: 'royal',
      icon: hr < 17 ? 'fa-sun' : 'fa-moon',
      daily: true,
      ymd,
    };
  }

  return null;
}

export function festDismissKey(f: ActiveFestival | null): string {
  return f ? `${f.ymd}|${f.id}` : '';
}

export function isFestDismissed(f: ActiveFestival | null, simDate: Date | null): boolean {
  if (!f || simDate) return false;
  try {
    return localStorage.getItem(FEST_DISMISS_KEY) === festDismissKey(f);
  } catch {
    return false;
  }
}

export function dismissFestival(f: ActiveFestival | null): void {
  if (!f) return;
  try {
    localStorage.setItem(FEST_DISMISS_KEY, festDismissKey(f));
  } catch {}
}

export function clearDismissedFestival(): void {
  try {
    localStorage.removeItem(FEST_DISMISS_KEY);
  } catch {}
}
