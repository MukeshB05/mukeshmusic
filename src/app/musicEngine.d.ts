export interface MusicEngineCallbacks {
  onOpenAdmin?: () => void;
  onCloseAdmin?: () => void;
  onLangChange?: (lang: string) => void;
  isAdminOpen?: () => boolean;
}

export interface MusicEngineBridge {
  toast: (msg: string) => void;
  uiAlert: (msg: string) => Promise<void>;
  uiConfirm: (msg: string) => Promise<boolean>;
  syncScroll: () => void;
  getHomeLang: () => string;
  hasSpAuthReturn: () => boolean;
  closeAllPanels: () => void;
}

export function initMusicEngine(cb?: MusicEngineCallbacks): MusicEngineBridge | null;
