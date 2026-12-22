import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FestivalConfig } from './types';
import {
  clearDismissedFestival,
  dismissFestival,
  festYmd,
  getActiveFestival,
  isFestDismissed,
  loadFestCfg,
  saveFestCfgLocal,
} from './lib/festivals';
import { fetchPublicFestivals } from './lib/adminApi';
import { initMusicEngine, type MusicEngineBridge } from './app/musicEngine.js';
import { SplashScreen } from './components/SplashScreen';
import { FestivalBanner } from './components/FestivalBanner';
import { AdminPanel } from './components/AdminPanel';

export default function App() {
  const bridgeRef = useRef<MusicEngineBridge | null>(null);
  const adminOpenRef = useRef(false);

  const [adminOpen, setAdminOpen] = useState(false);
  const [festCfg, setFestCfgState] = useState<FestivalConfig>(() => loadFestCfg());
  const [simDate, setSimDate] = useState<Date | null>(null);
  const [homeLang, setHomeLang] = useState(() => {
    try {
      return localStorage.getItem('mm4u_home_lang') || 'tamil';
    } catch {
      return 'tamil';
    }
  });
  const [dayTick, setDayTick] = useState(() => festYmd(new Date()));
  const [dismissTick, setDismissTick] = useState(0);

  const [splashVisible, setSplashVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    const q = new URLSearchParams(window.location.search);
    return !(q.has('code') || q.has('error'));
  });

  useEffect(() => {
    adminOpenRef.current = adminOpen;
    bridgeRef.current?.syncScroll();
  }, [adminOpen]);

  const setFestCfg = useCallback((next: FestivalConfig) => {
    setFestCfgState(next);
    saveFestCfgLocal(next);
  }, []);

  const syncServerFestivals = useCallback(async () => {
    const serverCfg = await fetchPublicFestivals();
    if (serverCfg) {
      setFestCfgState(serverCfg);
      saveFestCfgLocal(serverCfg);
    }
  }, []);

  useEffect(() => {
    const bridge = initMusicEngine({
      onOpenAdmin: () => setAdminOpen(true),
      onCloseAdmin: () => setAdminOpen(false),
      onLangChange: (lang) => setHomeLang(lang),
      isAdminOpen: () => adminOpenRef.current,
    });
    bridgeRef.current = bridge;
    if (bridge) {
      setHomeLang(bridge.getHomeLang());
      if (bridge.hasSpAuthReturn()) setSplashVisible(false);
    }
    void syncServerFestivals();
  }, [syncServerFestivals]);

  // Automatically switch festival greetings at midnight if browser stays open overnight
  useEffect(() => {
    const checkDay = () => {
      const nowDay = festYmd(new Date());
      setDayTick((prev) => (prev === nowDay ? prev : nowDay));
    };
    const id = window.setInterval(checkDay, 60000);
    const onVis = () => {
      if (document.visibilityState === 'visible') checkDay();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const activeFestival = useMemo(
    () => getActiveFestival(festCfg, homeLang, simDate),
    [festCfg, homeLang, simDate, dayTick]
  );

  const bannerDismissed = useMemo(
    () => isFestDismissed(activeFestival, simDate),
    [activeFestival, simDate, dismissTick]
  );

  const handleCloseSplash = useCallback(() => {
    setSplashVisible(false);
  }, []);

  const handleDismissBanner = useCallback(() => {
    if (activeFestival && !simDate) {
      dismissFestival(activeFestival);
      setDismissTick((t) => t + 1);
    }
  }, [activeFestival, simDate]);

  const handleRestoreDismissed = useCallback(() => {
    clearDismissedFestival();
    setDismissTick((t) => t + 1);
    bridgeRef.current?.toast("Today's banner restored");
  }, []);

  const handleToast = useCallback((msg: string) => {
    bridgeRef.current?.toast(msg);
  }, []);

  const handleConfirm = useCallback(async (msg: string) => {
    if (!bridgeRef.current) return false;
    return bridgeRef.current.uiConfirm(msg);
  }, []);

  const handleAlert = useCallback(async (msg: string) => {
    if (!bridgeRef.current) return;
    await bridgeRef.current.uiAlert(msg);
  }, []);

  return (
    <>
      <SplashScreen
        visible={splashVisible}
        festival={activeFestival}
        showFestival={festCfg.splash}
        onClose={handleCloseSplash}
      />

      <header className="fixed-header">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center">
            <div className="flex items-center" style={{ flex: 1, minWidth: 0 }}>
              <button id="menu-btn" aria-label="Menu">
                <i className="fas fa-bars" />
              </button>
              <img
                className="hdr-logo"
                src="https://i.ibb.co/kgqH4rG6/Mukesh-Music4-U.png"
                alt="Mukesh Music 4U"
              />
            </div>
            <div className="lv-box" title="People listening now">
              <span className="lv-dot" />
              <i className="fas fa-eye" />
              <span id="lv-count">1</span>
            </div>
            <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>
              <button id="hdr-tv" className="tv-btn" aria-label="Live TV">
                <i className="fas fa-tv" />
                <span>Live TV</span>
              </button>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                id="saavn-search-box"
                placeholder="Search songs..."
                className="w-full px-4 py-2 rounded-lg search-bar text-sm"
              />
              <button
                id="saavn-search-trigger"
                className="absolute right-2 top-1/2 transform -translate-y-1/2 bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-sm"
              >
                Search
              </button>
            </div>
            <select
              id="saavn-bitrate"
              defaultValue="4"
              style={{
                background: '#334155',
                color: '#fff',
                padding: '7px',
                borderRadius: '7px',
                fontSize: '13px',
              }}
            >
              <option value="4">320kbps</option>
              <option value="3">160kbps</option>
              <option value="2">96kbps</option>
              <option value="1">48kbps</option>
            </select>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4">
        <FestivalBanner
          festival={activeFestival}
          dismissed={bannerDismissed}
          simDate={simDate}
          onDismiss={handleDismissBanner}
        />

        <div id="nr-bar" />

        <section id="offline-head" aria-label="Offline Downloads">
          <div>
            <div className="font-semibold text-sm text-white">
              <i className="fas fa-download text-green-400 mr-2" />
              Offline Downloads
            </div>
            <div className="text-xs text-gray-400" id="off-summary">
              0 songs saved for offline playback
            </div>
          </div>
          <button type="button" className="apl-btn" id="off-clear-all">
            <i className="fas fa-trash" />
            Clear All
          </button>
        </section>

        <section id="apl-bar" aria-label="API Playlists">
          <div className="apl-langs" id="apl-langs" />
          <div className="apl-meta">
            <span className="apl-info" id="apl-info" />
            <div className="apl-actions">
              <button type="button" className="apl-btn" id="apl-back" style={{ display: 'none' }}>
                <i className="fas fa-arrow-left" />
                Back to Playlists
              </button>
              <button
                type="button"
                className="apl-btn primary"
                id="apl-loadall"
                style={{ display: 'none' }}
              >
                <i className="fas fa-layer-group" />
                Load All
              </button>
            </div>
          </div>
        </section>

        <section id="genre-bar" aria-label="Language and Genres">
          <div className="gb-head">
            <label className="gb-lang-wrap" htmlFor="home-lang" title="Select home language">
              <i className="fas fa-globe" aria-hidden="true" />
              <select
                id="home-lang"
                className="gb-lang-select"
                aria-label="Language"
                defaultValue={homeLang}
              >
                <option value="tamil">Tamil</option>
                <option value="malayalam">Malayalam</option>
                <option value="english">English</option>
                <option value="hindi">Hindi</option>
                <option value="telugu">Telugu</option>
                <option value="kannada">Kannada</option>
              </select>
              <i className="fas fa-chevron-down gb-lang-caret" aria-hidden="true" />
            </label>
            <div className="gb-right">
              <span className="gb-title">
                <i className="fas fa-compass" aria-hidden="true" />
                Genres
              </span>
              <div className="gb-controls">
                <button
                  type="button"
                  className="gb-nav"
                  id="gb-prev"
                  aria-label="Scroll genres left"
                >
                  <i className="fas fa-chevron-left" />
                </button>
                <button
                  type="button"
                  className="gb-nav"
                  id="gb-next"
                  aria-label="Scroll genres right"
                >
                  <i className="fas fa-chevron-right" />
                </button>
                <button
                  type="button"
                  className="gb-toggle"
                  id="gb-toggle"
                  aria-expanded="false"
                >
                  <span>More</span>
                  <i className="fas fa-chevron-down" />
                </button>
              </div>
            </div>
          </div>
          <div id="genre-tags" />
        </section>

        <div id="saavn-results" className="song-grid">
          <div className="text-center col-span-full">Loading featured songs...</div>
        </div>
        <div className="text-center mt-6 mb-24">
          <button
            id="loadmore"
            className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm"
            style={{ display: 'none' }}
          >
            Load More
          </button>
        </div>
      </main>

      {/* PLAYLISTS PANEL */}
      <div id="pl-panel">
        <div className="pl-top">
          <button className="cbtn" id="pl-back" aria-label="Back">
            <i className="fas fa-times" />
          </button>
          <span id="pl-title" className="font-semibold">
            My Playlists
          </span>
          <span style={{ width: '38px' }} />
        </div>
        <div className="pl-wrap">
          <div className="pl-create" id="pl-create">
            <input
              className="pl-in"
              id="pl-name"
              type="text"
              maxLength={40}
              placeholder="New playlist name"
            />
            <select className="pl-in" id="pl-cat" aria-label="Category" />
            <button className="pl-btn" id="pl-make">
              <i className="fas fa-plus" /> Create
            </button>
          </div>
          <div id="pl-body" />
        </div>
      </div>

      {/* LIVE TV PANEL */}
      <div id="tv-panel">
        <div className="pl-top">
          <button className="cbtn" id="tv-back" aria-label="Close">
            <i className="fas fa-times" />
          </button>
          <img id="tv-logo" src="/image/dreamly5tv.png" alt="Dreamly5 Live TV" className="tv-logo" />
          <div className="lv-box" title="People listening now">
            <span className="lv-dot" />
            <i className="fas fa-eye" />
            <span id="lv-count-tv">1</span>
          </div>
        </div>
        <iframe
          id="tv-frame"
          title="Live TV"
          allowFullScreen
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture; screen-wake-lock"
        />
      </div>

      {/* SPOTIFY IMPORT PANEL */}
      <section id="spotify-panel" aria-label="Spotify Import">
        <div className="sp-top">
          <button className="cbtn" id="spotify-back" aria-label="Back">
            <i className="fas fa-times" />
          </button>
          <strong>
            <i className="fab fa-spotify" style={{ color: '#1db954' }} /> Spotify Import
          </strong>
          <span style={{ width: '38px' }} />
        </div>
        <div className="sp-wrap">
          <p className="sp-muted mb-3">
            Paste a Spotify song, album, playlist or artist link, save it, and play it here.
          </p>
          <input
            id="spotify-url"
            className="sp-input"
            type="url"
            placeholder="https://open.spotify.com/track/..."
            autoComplete="off"
          />
          <div className="sp-actions">
            <button className="sp-btn" id="spotify-import">
              <i className="fas fa-download" /> Import
            </button>
            <button className="sp-btn sec" id="spotify-connect">
              Connect Spotify
            </button>
            <button className="sp-btn sec" id="spotify-disconnect" style={{ display: 'none' }}>
              Disconnect
            </button>
          </div>
          <p id="spotify-status" className="sp-muted mt-3" role="status" aria-live="polite">
            Import any Spotify link to open &amp; play here, or connect Spotify to load full
            playlists.
          </p>
          <div id="sp-mobile-note" role="note">
            <strong>Mobile browser tip:</strong> Websites cannot turn on Desktop mode automatically.
            For in-page Spotify playback, enable <strong>Menu (⋮) → Desktop site</strong> (then
            connect again), or open the song directly in the Spotify app.
            <div>
              <a
                id="sp-open-app"
                className="sp-note-act hidden"
                href="https://open.spotify.com"
                target="_blank"
                rel="noopener noreferrer"
              >
                <i className="fab fa-spotify" /> Open in Spotify
              </a>
            </div>
          </div>
          <div id="sp-player">
            <div className="sp-np">
              <img id="sp-img" src="https://i.ibb.co/FbWXTx0t/Mukesh-Music4-U.jpg" alt="" />
              <div className="min-w-0 flex-1">
                <div id="sp-title" className="text-sm font-semibold truncate" />
                <div id="sp-artist" className="sp-muted truncate" />
              </div>
            </div>
            <input
              type="range"
              id="sp-seek"
              min="0"
              max="100"
              step="0.1"
              defaultValue="0"
              aria-label="Seek"
            />
            <div className="sp-tl sp-muted">
              <span id="sp-cur">0:00</span>
              <span id="sp-dur">0:00</span>
            </div>
            <div className="sp-ctl">
              <button className="cbtn" id="sp-prev" aria-label="Previous">
                <i className="fas fa-step-backward" />
              </button>
              <button className="cbtn fp-big" id="sp-play" aria-label="Play/Pause">
                <i className="fas fa-play" />
              </button>
              <button className="cbtn" id="sp-next" aria-label="Next">
                <i className="fas fa-step-forward" />
              </button>
            </div>
          </div>
          <div id="sp-list-view">
            <div id="spotify-saved" />
          </div>
          <div id="sp-detail" aria-label="Spotify Songs">
            <div className="sp-dhead">
              <img id="sp-d-img" src="/image/MukeshB.png" alt="" />
              <div className="sp-dmeta">
                <div id="sp-d-title" className="sp-dtitle" />
                <div id="sp-d-sub" className="sp-muted" />
                <div id="sp-d-count" className="sp-muted" style={{ marginTop: '.2rem' }} />
              </div>
            </div>
            <div className="sp-dacts">
              <button type="button" className="sp-btn sec" id="sp-d-back">
                <i className="fas fa-arrow-left" /> Back
              </button>
              <button type="button" className="sp-btn" id="sp-d-play">
                <i className="fas fa-play" /> Play All
              </button>
              <a
                id="sp-d-open"
                className="sp-btn sec"
                href="https://open.spotify.com"
                target="_blank"
                rel="noopener noreferrer"
              >
                <i className="fab fa-spotify" style={{ color: '#1db954' }} /> Open in Spotify
              </a>
              <button type="button" className="sp-btn sec" id="sp-d-connect" style={{ display: 'none' }}>
                Connect Spotify
              </button>
            </div>
            <input
              id="sp-d-filter"
              className="sp-dfilter"
              type="search"
              placeholder="Filter songs or artists…"
              autoComplete="off"
            />
            <div id="sp-d-list" className="sp-tracks" />
          </div>
        </div>
      </section>

      {/* ADMIN PANEL (React Component) */}
      <AdminPanel
        open={adminOpen}
        onClose={() => setAdminOpen(false)}
        festCfg={festCfg}
        setFestCfg={setFestCfg}
        simDate={simDate}
        setSimDate={setSimDate}
        homeLang={homeLang}
        onSyncServer={syncServerFestivals}
        onRestoreDismissed={handleRestoreDismissed}
        onToast={handleToast}
        onConfirm={handleConfirm}
        onAlert={handleAlert}
      />

      {/* OFFLINE NOTICE BAR */}
      <div id="offline-bar" role="status" aria-live="polite">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.45rem' }}>
          <svg
            className="off-ico"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="1" y1="1" x2="23" y2="23" />
            <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
            <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
            <path d="M10.71 5.05A16 16 0 0 1 22.58 9" />
            <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
            <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
            <line x1="12" y1="20" x2="12.01" y2="20" />
          </svg>
          No internet connection — Offline Mode
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', flex: 'none' }}>
          <button type="button" className="off-act" id="off-bar-retry">
            Retry
          </button>
          <button type="button" className="off-act" id="off-bar-btn">
            Offline Songs
          </button>
        </span>
      </div>

      {/* MINI PLAYER */}
      <div id="mini-player">
        <div id="mini-progress">
          <div />
        </div>
        <div className="container mx-auto px-4 py-2 flex items-center gap-3">
          <div id="mini-open" className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer">
            <img
              id="mp-img"
              src="https://i.ibb.co/FbWXTx0t/Mukesh-Music4-U.jpg"
              className="w-11 h-11 rounded-lg object-cover"
              alt=""
            />
            <div className="min-w-0">
              <h3 id="mp-name" className="font-medium text-sm truncate">
                Hi everyone
              </h3>
              <p id="mp-artist" className="text-xs text-gray-400 truncate">
                Select a song to play
              </p>
            </div>
          </div>
          <button className="cbtn" id="mp-prev" aria-label="Previous">
            <i className="fas fa-step-backward" />
          </button>
          <button className="cbtn" id="mp-play" aria-label="Play/Pause">
            <i className="fas fa-play" />
          </button>
          <button className="cbtn" id="mp-next" aria-label="Next">
            <i className="fas fa-step-forward" />
          </button>
          <button className="cbtn" id="mp-expand" aria-label="Open player">
            <i className="fas fa-chevron-up" />
          </button>
        </div>
      </div>

      {/* FULL PLAYER */}
      <div id="full-player">
        <div id="fp-bg" />
        <div className="max-w-lg mx-auto px-5 pb-10">
          <div className="flex items-center justify-between py-4">
            <button className="cbtn" id="fp-close" aria-label="Close">
              <i className="fas fa-chevron-down" />
            </button>
            <span className="text-xs text-gray-400 tracking-widest">NOW PLAYING</span>
            <span style={{ width: '38px' }} />
          </div>
          <div className="flex justify-center my-2" id="cover-wrap">
            <img id="fp-art" src="https://i.ibb.co/FbWXTx0t/Mukesh-Music4-U.jpg" alt="" />
          </div>
          <div className="flex justify-center gap-2 mt-2">
            <button className="genre-tag on" id="tab-cover">
              Cover
            </button>
            <button className="genre-tag" id="tab-lyrics">
              Lyrics
            </button>
          </div>
          <div id="lyrics-wrap" style={{ display: 'none' }}>
            <div id="lyrics-box" />
          </div>
          <div className="mt-5 text-center">
            <h2 id="fp-name" className="text-xl font-semibold">
              Hi everyone
            </h2>
            <p id="fp-artist" className="text-sm text-gray-400 mt-1" />
            <p id="fp-meta" className="text-xs text-gray-500 mt-1" />
          </div>
          <div className="mt-5">
            <input type="range" id="fp-seek" min="0" max="100" step="0.1" defaultValue="0" />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span id="fp-cur">0:00</span>
              <span id="fp-dur">0:00</span>
            </div>
          </div>
          <div className="flex items-center justify-between mt-4 px-2">
            <button className="cbtn" id="fp-shuffle" aria-label="Shuffle" title="Shuffle off">
              <i className="fas fa-random" />
            </button>
            <button className="cbtn" id="fp-prev" aria-label="Previous">
              <i className="fas fa-step-backward" />
            </button>
            <button className="cbtn fp-big" id="fp-play" aria-label="Play/Pause">
              <i className="fas fa-play" />
            </button>
            <button className="cbtn" id="fp-next" aria-label="Next">
              <i className="fas fa-step-forward" />
            </button>
            <button
              className="cbtn"
              id="fp-repeat"
              aria-label="Repeat"
              title="Repeat off"
              style={{ position: 'relative' }}
            >
              <i className="fas fa-redo" />
              <span id="rep-one">1</span>
            </button>
          </div>
          <div className="hidden sm:flex items-center justify-center gap-2 mt-4">
            <i className="fas fa-volume-up text-gray-400" />
            <input
              type="range"
              id="fp-vol"
              min="0"
              max="100"
              defaultValue="100"
              style={{ width: '140px' }}
              aria-label="Volume"
            />
          </div>
          <div className="abar">
            <button id="ac-like">
              <i className="fas fa-heart" />
              <span>Like</span>
            </button>
            <button id="ac-pl">
              <i className="fas fa-folder-plus" />
              <span>Playlist</span>
            </button>
            <button id="ac-download">
              <i className="fas fa-download" />
              <span>Download</span>
            </button>
            <button id="ac-share">
              <i className="fas fa-share-alt" />
              <span>Share</span>
            </button>
          </div>
          <div className="sect">
            Album <span id="album-name" className="text-gray-400 font-normal text-sm" />
          </div>
          <div id="album-list" className="text-sm text-gray-500">
            Open a song to see its album.
          </div>
          <div className="sect">Suggestions</div>
          <div id="sugg-list" className="text-sm text-gray-500">
            Suggestions will appear here.
          </div>
        </div>
      </div>

      {/* ADD TO PLAYLIST SHEET */}
      <div id="ps-ov" />
      <div id="ps">
        <div className="ps-in">
          <div className="flex items-center justify-between">
            <b>Add to playlist</b>
            <button className="cbtn" id="ps-close" aria-label="Close">
              <i className="fas fa-times" />
            </button>
          </div>
          <div id="ps-song" className="text-xs text-gray-400 truncate mt-1" />
          <div className="pl-create" style={{ marginTop: '.8rem' }}>
            <input
              className="pl-in"
              id="ps-name"
              type="text"
              maxLength={40}
              placeholder="New playlist name"
            />
            <select className="pl-in" id="ps-cat" aria-label="Category" />
            <button className="pl-btn" id="ps-make">
              <i className="fas fa-plus" /> Create &amp; add
            </button>
          </div>
          <div id="ps-list" />
        </div>
      </div>

      {/* SLIDING MENU */}
      <div id="drawer-ov" />
      <aside id="drawer">
        <div className="dr-head">
          <img src="https://i.ibb.co/kgqH4rG6/Mukesh-Music4-U.png" alt="Mukesh Music 4U" />
        </div>
        <button className="dr-item" id="dr-home">
          <i className="fas fa-home" />
          Home
        </button>
        <button className="dr-item" id="dr-recent">
          <i className="fas fa-history" />
          Recently Played
        </button>
        <button className="dr-item" id="dr-new">
          <i className="fas fa-compact-disc" />
          New Releases
        </button>
        <button className="dr-item" id="dr-api-playlists">
          <i className="fas fa-list-ul" />
          Playlists
        </button>
        <button className="dr-item" id="dr-offline">
          <i className="fas fa-download" style={{ color: '#22c55e' }} />
          Offline Downloads
          <span
            id="dr-off-count"
            style={{ marginLeft: 'auto', fontSize: '.75rem', color: '#94a3b8' }}
          />
        </button>
        <button className="dr-item" id="dr-liked">
          <i className="fas fa-heart" />
          Liked Songs
        </button>
        <button className="dr-item" id="dr-playlists">
          <i className="fas fa-layer-group" />
          Create Playlists
        </button>
        <button className="dr-item" id="dr-spotify">
          <i className="fab fa-spotify" style={{ color: '#1db954' }} />
          Spotify Import
        </button>
        <button className="dr-item" id="dr-tv">
          <i className="fas fa-tv" />
          Live TV
        </button>
        <button className="dr-item" id="dr-install">
          <i className="fas fa-mobile-alt" style={{ color: '#38bdf8' }} />
          Install App
        </button>
        <button className="dr-item" id="dr-admin">
          <i className="fas fa-lock" style={{ color: '#f59e0b' }} />
          Admin Access
        </button>
        <button className="dr-item" id="dr-dev">
          <i className="fas fa-code" />
          Developer Option
          <i className="fas fa-chevron-down" style={{ marginLeft: 'auto', fontSize: '.7rem' }} />
        </button>
        <div id="dev-sub">
          <img className="dev-img" id="dev-img" src="/image/MukeshB.png" alt="Developer" />
          <div className="dev-name">Mukesh B</div>
          <div className="dev-place">
            <i className="fas fa-map-marker-alt" />
            Kanyakumari District, Tamil Nadu
          </div>
          <a
            className="dev-web"
            href="https://mukeshb.pages.dev"
            target="_blank"
            rel="noopener noreferrer"
          >
            <i className="fas fa-globe" />
            mukeshb.pages.dev
          </a>
          <a href="#" id="dr-clear">
            Clear liked songs
          </a>
          <a href="#" id="dr-clear-recent">
            Clear recently played
          </a>
        </div>
        <div className="dr-social">
          <a
            href="https://www.facebook.com/dreamlynetwork"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Facebook"
          >
            <i className="fab fa-facebook-f" />
          </a>
          <a
            href="https://www.instagram.com/dreamlynetwork"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram"
          >
            <i className="fab fa-instagram" />
          </a>
          <a href="mailto:dreamlynetwork@gmail.com" aria-label="Email">
            <i className="fas fa-envelope" />
          </a>
        </div>
      </aside>

      <div id="mm-modal-ov" role="dialog" aria-modal="true" aria-labelledby="mm-modal-msg">
        <div id="mm-modal">
          <p id="mm-modal-msg" />
          <input id="mm-modal-in" className="pl-in" type="text" maxLength={60} autoComplete="off" />
          <div id="mm-modal-btns">
            <button type="button" className="pl-btn sec" id="mm-modal-cancel">
              Cancel
            </button>
            <button type="button" className="pl-btn" id="mm-modal-ok">
              OK
            </button>
          </div>
        </div>
      </div>

      <div id="toast" />
      <audio id="player" preload="metadata" playsInline />

      <a
        href="https://dreamly7.pages.dev"
        className="avatar"
        id="avatarLink"
        target="_blank"
        rel="noopener noreferrer"
      >
        <img
          src="https://mukeshmusic4u.pages.dev/image/cinema_movies_series_slide.gif"
          alt="Dreamly7"
        />
      </a>
    </>
  );
}
