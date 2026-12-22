export interface FestivalLocalMap {
  tamil?: string;
  malayalam?: string;
  hindi?: string;
  telugu?: string;
  kannada?: string;
  [key: string]: string | undefined;
}

export type FestivalTheme = 'royal' | 'gold' | 'crimson' | 'emerald' | 'saffron' | 'rose';

export interface BuiltinFestival {
  id: string;
  name: string;
  icon: string;
  theme: FestivalTheme;
  md?: string;
  movable?: string;
  fallback?: string;
  easterOffset?: number;
  msg: string;
  local?: FestivalLocalMap;
}

export interface CustomFestival {
  id: string;
  name: string;
  date: string;
  msg: string;
  theme: FestivalTheme;
  enabled: boolean;
}

export interface FestivalOverride {
  title: string;
  msg: string;
  theme: FestivalTheme;
  until: string;
}

export interface FestivalConfig {
  enabled: boolean;
  splash: boolean;
  daily: boolean;
  local: boolean;
  disabled: Record<string, boolean>;
  custom: CustomFestival[];
  override: FestivalOverride | null;
}

export interface ActiveFestival {
  id: string;
  name: string;
  msg: string;
  sub?: string;
  theme: FestivalTheme;
  icon: string;
  ymd: string;
  isOverride?: boolean;
  custom?: boolean;
  daily?: boolean;
}

export interface AdminStatus {
  configured: boolean;
  envManaged: boolean;
  kvBound?: boolean;
  authenticated: boolean;
  username: string | null;
}
