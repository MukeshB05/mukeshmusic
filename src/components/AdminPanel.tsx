import { useEffect, useMemo, useRef, useState } from 'react';
import type { FestivalConfig, FestivalTheme } from '../types';
import { adminRequest, fetchAdminStatus, saveServerFestivals } from '../lib/adminApi';
import {
  BUILTIN_FESTIVALS,
  FEST_DATE_RE,
  FEST_THEMES,
  defaultFestCfg,
  festDateForYear,
  festParseYmd,
  festYmd,
  getActiveFestival,
  sanitizeFestCfg,
} from '../lib/festivals';

interface AdminPanelProps {
  open: boolean;
  onClose: () => void;
  festCfg: FestivalConfig;
  setFestCfg: (next: FestivalConfig) => void;
  simDate: Date | null;
  setSimDate: (d: Date | null) => void;
  homeLang: string;
  onSyncServer: () => Promise<void>;
  onRestoreDismissed: () => void;
  onToast: (msg: string) => void;
  onConfirm: (msg: string) => Promise<boolean>;
  onAlert: (msg: string) => Promise<void>;
}

type GateMode = 'checking' | 'login' | 'setup' | 'missing_kv' | 'static_host' | 'authenticated';

const THEME_OPTIONS: { value: FestivalTheme; label: string }[] = [
  { value: 'royal', label: 'Royal Blue' },
  { value: 'gold', label: 'Festive Gold' },
  { value: 'crimson', label: 'Crimson Red' },
  { value: 'emerald', label: 'Emerald Green' },
  { value: 'saffron', label: 'Saffron Orange' },
  { value: 'rose', label: 'Rose Pink' },
];

const cleanText = (v: string, max: number) => v.replace(/\s+/g, ' ').trim().slice(0, max);

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  minLength,
  required,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  autoComplete?: string;
  minLength?: number;
  required?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="adm-pw-wrap">
      <input
        type={show ? 'text' : 'password'}
        id={id}
        className="adm-in"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength={256}
        required={required}
      />
      <button
        type="button"
        className="adm-pw-eye"
        aria-label={show ? 'Hide password' : 'Show password'}
        onClick={() => setShow((s) => !s)}
      >
        <i className={`fas ${show ? 'fa-eye-slash' : 'fa-eye'}`} />
      </button>
    </div>
  );
}

export function AdminPanel({
  open,
  onClose,
  festCfg,
  setFestCfg,
  simDate,
  setSimDate,
  homeLang,
  onSyncServer,
  onRestoreDismissed,
  onToast,
  onConfirm,
  onAlert,
}: AdminPanelProps) {
  const tokenRef = useRef('');
  const [gateMode, setGateMode] = useState<GateMode>('checking');
  const [adminUser, setAdminUser] = useState('');
  const [envManaged, setEnvManaged] = useState(false);
  const [gateError, setGateError] = useState('');
  const [busy, setBusy] = useState(false);

  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [setupUser, setSetupUser] = useState('');
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');

  const [showPwCard, setShowPwCard] = useState(false);
  const [pwCur, setPwCur] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwError, setPwError] = useState('');

  const [simInput, setSimInput] = useState(() => festYmd(new Date()));
  const [simResult, setSimResult] = useState('');

  const [ovTitle, setOvTitle] = useState(festCfg.override?.title || '');
  const [ovMsg, setOvMsg] = useState(festCfg.override?.msg || '');
  const [ovTheme, setOvTheme] = useState<FestivalTheme>(festCfg.override?.theme || 'royal');
  const [ovUntil, setOvUntil] = useState(festCfg.override?.until || '');

  const [newName, setNewName] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newMsg, setNewMsg] = useState('');
  const [newTheme, setNewTheme] = useState<FestivalTheme>('gold');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setOvTitle(festCfg.override?.title || '');
    setOvMsg(festCfg.override?.msg || '');
    setOvTheme(festCfg.override?.theme || 'royal');
    setOvUntil(festCfg.override?.until || '');
  }, [festCfg.override]);

  const lockSession = (msg = '') => {
    tokenRef.current = '';
    setAdminUser('');
    setLoginPass('');
    setSetupPass('');
    setSetupConfirm('');
    setPwCur('');
    setPwNew('');
    setPwConfirm('');
    setPwError('');
    setShowPwCard(false);
    setGateError(msg);
    setGateMode('login');
  };

  const checkAccess = async () => {
    setGateError('');
    if (!tokenRef.current) setGateMode('checking');
    try {
      const r = await fetchAdminStatus(tokenRef.current);
      if (!r.ok) throw new Error('STATUS_FAIL');
      setEnvManaged(Boolean(r.data.envManaged));
      if (r.data.kvBound === false) {
        tokenRef.current = '';
        setAdminUser('');
        setGateMode('missing_kv');
        setGateError(
          'In Cloudflare Pages: Settings → Functions → KV namespace bindings → add binding name ADMIN_KV, then redeploy.'
        );
        return;
      }
      if (r.data.authenticated && tokenRef.current) {
        setAdminUser(r.data.username || adminUser);
        setGateMode('authenticated');
        return;
      }
      tokenRef.current = '';
      setAdminUser('');
      setGateMode(r.data.configured ? 'login' : 'setup');
    } catch {
      tokenRef.current = '';
      setAdminUser('');
      setGateMode('static_host');
    }
  };

  useEffect(() => {
    if (open) {
      void checkAccess();
    }
  }, [open]);

  const persistConfig = async (next: FestivalConfig): Promise<boolean> => {
    setFestCfg(next);
    if (!tokenRef.current) return false;
    try {
      const r = await saveServerFestivals(tokenRef.current, next);
      if (r.status === 401) {
        lockSession('Your session expired. Please sign in again.');
        return false;
      }
      if (!r.ok) {
        onToast(r.data?.error || 'Could not save to server');
        return false;
      }
      return true;
    } catch {
      onToast('Offline: saved locally for now');
      return false;
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    const username = loginUser.trim();
    if (!username || !loginPass) {
      setGateError('Enter both login ID and password.');
      return;
    }
    setBusy(true);
    try {
      const r = await adminRequest<{ token?: string; username?: string; error?: string }>(
        '/api/admin/login',
        '',
        { method: 'POST', body: JSON.stringify({ username, password: loginPass }) }
      );
      if (!r.ok) {
        setGateError(r.data?.error || 'Invalid login ID or password.');
        setLoginPass('');
        return;
      }
      tokenRef.current = r.data.token || '';
      setAdminUser(r.data.username || username);
      setLoginPass('');
      setGateError('');
      await onSyncServer();
      setGateMode('authenticated');
      onToast(`Signed in as ${r.data.username || username}`);
    } catch {
      setGateError('Could not reach the server to verify your login.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    if (setupPass !== setupConfirm) {
      setGateError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const username = setupUser.trim();
      const r = await adminRequest<{ token?: string; username?: string; error?: string }>(
        '/api/admin/setup',
        '',
        { method: 'POST', body: JSON.stringify({ username, password: setupPass }) }
      );
      if (!r.ok) {
        setGateError(r.data?.error || 'Could not create creator account.');
        return;
      }
      tokenRef.current = r.data.token || '';
      setAdminUser(r.data.username || username);
      setSetupPass('');
      setSetupConfirm('');
      setGateError('');
      await onSyncServer();
      setGateMode('authenticated');
      onToast('Creator account created');
    } catch {
      setGateError('Could not reach the server to save creator account.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (tokenRef.current) {
        await adminRequest('/api/admin/logout', tokenRef.current, { method: 'POST' });
      }
    } catch {}
    lockSession('');
    onToast('Signed out');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (pwNew !== pwConfirm) {
      setPwError('New passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const r = await adminRequest<{ token?: string; error?: string }>(
        '/api/admin/change-password',
        tokenRef.current,
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword: pwCur, newPassword: pwNew }),
        }
      );
      if (r.status === 401 && /sign-in/i.test(r.data?.error || '')) {
        lockSession('Session expired. Sign in again.');
        return;
      }
      if (!r.ok) {
        setPwError(r.data?.error || 'Could not update password.');
        return;
      }
      if (r.data.token) tokenRef.current = r.data.token;
      setPwCur('');
      setPwNew('');
      setPwConfirm('');
      setShowPwCard(false);
      onToast('Password updated');
    } catch {
      setPwError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  const today = new Date();
  const todayYmd = festYmd(today);
  const activePreview = getActiveFestival(festCfg, homeLang, simDate || today);

  const festivalRows = useMemo(() => {
    const y = today.getFullYear();
    const todayStart = new Date(y, today.getMonth(), today.getDate()).getTime();
    const rows: {
      id: string;
      name: string;
      theme: FestivalTheme;
      date: string;
      diff: number;
      enabled: boolean;
      isCustom: boolean;
    }[] = [];

    const addRow = (
      item: {
        id: string;
        name: string;
        theme: FestivalTheme;
        md?: string;
        movable?: string;
        fallback?: string;
        easterOffset?: number;
        date?: string;
        enabled?: boolean;
      },
      isCustom: boolean
    ) => {
      let next = festDateForYear({ ...item, custom: isCustom }, y);
      if (!next || next < todayYmd) next = festDateForYear({ ...item, custom: isCustom }, y + 1);
      const nd = next ? festParseYmd(next) : null;
      const diff = nd ? Math.round((nd.getTime() - todayStart) / 86400000) : 9999;
      const enabled = isCustom ? item.enabled !== false : !festCfg.disabled[item.id];
      rows.push({
        id: item.id,
        name: item.name,
        theme: item.theme,
        date: next || (isCustom ? item.date || '—' : '—'),
        diff,
        enabled,
        isCustom,
      });
    };

    BUILTIN_FESTIVALS.forEach((f) => addRow(f, false));
    festCfg.custom.forEach((f) => addRow(f, true));
    rows.sort((a, b) => a.diff - b.diff || a.name.localeCompare(b.name));
    return rows;
  }, [festCfg, todayYmd]);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(festCfg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mm4u-festivals.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    onToast('Exported mm4u-festivals.json');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const cleaned = sanitizeFestCfg(raw);
      if (!cleaned) throw new Error('Invalid format');
      await persistConfig(cleaned);
      onToast('Festival settings imported');
    } catch {
      await onAlert('Invalid JSON file. Please pick a valid exported mm4u-festivals.json file.');
    }
  };

  return (
    <section
      id="admin-panel"
      className={open ? 'open' : undefined}
      aria-label="Admin Panel"
    >
      <div className="sp-top">
        <button type="button" className="cbtn" id="adm-back" aria-label="Back" onClick={onClose}>
          <i className="fas fa-times" />
        </button>
        <strong>
          <i className="fas fa-sliders-h" style={{ color: '#818cf8', marginRight: '.35rem' }} />
          Admin Panel
        </strong>
        <span style={{ width: '38px' }} />
      </div>

      <div className="adm-wrap">
        {gateMode !== 'authenticated' ? (
          <div id="adm-gate" className="adm-gate">
            <div className="adm-gate-ico">
              <i className="fas fa-lock" aria-hidden="true" />
            </div>
            <h2 id="adm-gate-title">
              {gateMode === 'setup'
                ? 'First-Time Creator Setup'
                : gateMode === 'login'
                  ? 'Creator Admin Login'
                  : gateMode === 'missing_kv'
                    ? 'ADMIN_KV Binding Needed'
                    : 'Creator Admin Access'}
            </h2>
            <p id="adm-gate-sub" className="adm-gate-sub">
              {gateMode === 'checking' && 'Checking admin access status...'}
              {gateMode === 'setup' &&
                'Set your private Admin Login ID and Password once. After saving, this setup locks permanently.'}
              {gateMode === 'login' &&
                'Sign in with your creator login ID and password to manage festival wishes.'}
              {gateMode === 'missing_kv' &&
                'The /functions backend is live, but the ADMIN_KV namespace binding is missing.'}
              {gateMode === 'static_host' && 'Server login check is unavailable on this host.'}
            </p>

            {gateMode === 'login' && (
              <form id="adm-login-form" autoComplete="on" onSubmit={handleLogin}>
                <div className="adm-field" style={{ marginBottom: '.65rem' }}>
                  <label htmlFor="adm-login-user">Admin Login ID</label>
                  <input
                    type="text"
                    id="adm-login-user"
                    className="adm-in"
                    maxLength={64}
                    autoComplete="username"
                    required
                    placeholder="Enter admin username"
                    value={loginUser}
                    onChange={(e) => setLoginUser(e.target.value)}
                  />
                </div>
                <div className="adm-field" style={{ marginBottom: '.85rem' }}>
                  <label htmlFor="adm-login-pass">Password</label>
                  <PasswordInput
                    id="adm-login-pass"
                    value={loginPass}
                    onChange={setLoginPass}
                    autoComplete="current-password"
                    required
                    placeholder="Enter password"
                  />
                </div>
                <button
                  type="submit"
                  className="pl-btn"
                  disabled={busy}
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <i className="fas fa-sign-in-alt" /> Sign In
                </button>
              </form>
            )}

            {gateMode === 'setup' && (
              <form id="adm-setup-form" autoComplete="off" onSubmit={handleSetup}>
                <div className="adm-field" style={{ marginBottom: '.65rem' }}>
                  <label htmlFor="adm-setup-user">Create Admin Login ID</label>
                  <input
                    type="text"
                    id="adm-setup-user"
                    className="adm-in"
                    maxLength={40}
                    autoComplete="username"
                    required
                    placeholder="e.g. mukesh_admin"
                    value={setupUser}
                    onChange={(e) => setSetupUser(e.target.value)}
                  />
                </div>
                <div className="adm-field" style={{ marginBottom: '.65rem' }}>
                  <label htmlFor="adm-setup-pass">Create Password (min 8 chars)</label>
                  <PasswordInput
                    id="adm-setup-pass"
                    value={setupPass}
                    onChange={setSetupPass}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    placeholder="Minimum 8 characters"
                  />
                </div>
                <div className="adm-field" style={{ marginBottom: '.85rem' }}>
                  <label htmlFor="adm-setup-confirm">Confirm Password</label>
                  <PasswordInput
                    id="adm-setup-confirm"
                    value={setupConfirm}
                    onChange={setSetupConfirm}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    placeholder="Re-enter password"
                  />
                </div>
                <button
                  type="submit"
                  className="pl-btn"
                  disabled={busy}
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <i className="fas fa-user-shield" /> Create Creator Account
                </button>
              </form>
            )}

            {gateMode === 'static_host' && (
              <div id="adm-static-msg" style={{ textAlign: 'center' }} className="adm-note">
                Admin login is verified on the server — no password is stored inside browser code.
                On Cloudflare Pages, make sure the <code>/functions</code> folder is deployed with
                an <code>ADMIN_KV</code> namespace binding and optional{' '}
                <code>ADMIN_USERNAME</code> / <code>ADMIN_PASSWORD</code> secrets, then redeploy.
                Built-in automatic festival greetings continue working for all visitors.
              </div>
            )}

            {gateError && (
              <div id="adm-gate-err" className="adm-err show" role="alert">
                {gateError}
              </div>
            )}
          </div>
        ) : (
          <div id="adm-body">
            <div className="adm-sess">
              <div className="adm-sess-who">
                <i className="fas fa-user-shield" />
                <span>Signed in as {adminUser || 'Creator'}</span>
              </div>
              <div className="adm-btns" style={{ marginTop: 0 }}>
                {!envManaged && (
                  <button
                    type="button"
                    className="pl-btn sec"
                    onClick={() => {
                      setShowPwCard((v) => !v);
                      setPwError('');
                    }}
                  >
                    <i className="fas fa-key" /> Change Password
                  </button>
                )}
                <button type="button" className="pl-btn danger" onClick={handleLogout}>
                  <i className="fas fa-sign-out-alt" /> Sign Out
                </button>
              </div>
            </div>

            {showPwCard && (
              <form className="adm-card" autoComplete="off" onSubmit={handleChangePassword}>
                <h3>
                  <i className="fas fa-key" />
                  Change Admin Password
                </h3>
                <div className="adm-grid">
                  <div className="adm-field">
                    <label htmlFor="adm-pw-cur">Current Password</label>
                    <PasswordInput
                      id="adm-pw-cur"
                      value={pwCur}
                      onChange={setPwCur}
                      autoComplete="current-password"
                      required
                    />
                  </div>
                  <div className="adm-field">
                    <label htmlFor="adm-pw-new">New Password (min 8 chars)</label>
                    <PasswordInput
                      id="adm-pw-new"
                      value={pwNew}
                      onChange={setPwNew}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </div>
                  <div className="adm-field">
                    <label htmlFor="adm-pw-confirm">Confirm New Password</label>
                    <PasswordInput
                      id="adm-pw-confirm"
                      value={pwConfirm}
                      onChange={setPwConfirm}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </div>
                </div>
                <div className="adm-btns">
                  <button type="submit" className="pl-btn" disabled={busy}>
                    <i className="fas fa-save" /> Update Password
                  </button>
                  <button
                    type="button"
                    className="pl-btn sec"
                    onClick={() => {
                      setShowPwCard(false);
                      setPwError('');
                      setPwCur('');
                      setPwNew('');
                      setPwConfirm('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
                {pwError && (
                  <div className="adm-err show" role="alert">
                    {pwError}
                  </div>
                )}
              </form>
            )}

            <div className="adm-card">
              <h3>
                <i className="fas fa-calendar-day" />
                Automatic Festival Wishes Status
              </h3>
              <div className="sp-muted" style={{ marginBottom: '.65rem' }}>
                Today&apos;s local date: {today.toDateString()} ({todayYmd})
                {simDate ? ` • Home previewing ${festYmd(simDate)}` : ''}
              </div>
              {activePreview ? (
                <div
                  className={`fest-theme-${FEST_THEMES.has(activePreview.theme) ? activePreview.theme : 'royal'}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '.7rem',
                    padding: '.75rem .9rem',
                    borderRadius: '.75rem',
                    border: '1px solid rgba(255,255,255,.16)',
                  }}
                >
                  <div className="fb-ico" style={{ width: '36px', height: '36px', fontSize: '1.05rem' }}>
                    <i className={`fas ${activePreview.icon || 'fa-star'}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="fb-title" style={{ fontSize: '.92rem' }}>
                      {activePreview.name}
                    </div>
                    <div className="fb-msg">{activePreview.msg}</div>
                    {activePreview.sub && <div className="fb-sub">{activePreview.sub}</div>}
                  </div>
                </div>
              ) : (
                <div className="sp-muted">No festival greeting is active for this date.</div>
              )}

              <div className="adm-sw-list" style={{ marginTop: '.75rem' }}>
                {(
                  [
                    ['enabled', 'Auto Festival Wishes'],
                    ['splash', 'Show on Splash Screen'],
                    ['daily', 'Daily Greeting (no festival)'],
                    ['local', 'Regional Language Subtitle'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="adm-sw">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={festCfg[key]}
                      onChange={(e) => {
                        void persistConfig({ ...festCfg, [key]: e.target.checked });
                      }}
                    />
                  </label>
                ))}
              </div>
              <div className="adm-btns">
                <button type="button" className="pl-btn sec" onClick={onRestoreDismissed}>
                  <i className="fas fa-eye" /> Show Today&apos;s Banner Again
                </button>
              </div>
              <p className="adm-note">
                Built-in festival greetings switch automatically every day for all visitors
                (including exact multi-year lunar dates and calculated Easter/Good Friday). Changes
                saved while signed in apply globally through the server.
              </p>
            </div>

            <div className="adm-card">
              <h3>
                <i className="fas fa-flask" />
                Preview Any Date
              </h3>
              <div className="adm-grid">
                <div className="adm-field">
                  <label htmlFor="adm-sim-date">Test Date</label>
                  <input
                    type="date"
                    id="adm-sim-date"
                    className="adm-in"
                    value={simInput}
                    onChange={(e) => setSimInput(e.target.value)}
                  />
                </div>
                <div className="adm-field" style={{ justifyContent: 'flex-end' }}>
                  <div className="adm-btns" style={{ marginTop: 0 }}>
                    <button
                      type="button"
                      className="pl-btn"
                      onClick={() => {
                        const d = festParseYmd(simInput);
                        if (!d) {
                          setSimResult('Pick a valid date to preview.');
                          return;
                        }
                        setSimDate(d);
                        const f = getActiveFestival(festCfg, homeLang, d);
                        setSimResult(
                          f
                            ? `Previewing ${festYmd(d)}: "${f.name}" on Home & Splash.`
                            : `No festival greeting on ${festYmd(d)}.`
                        );
                        onToast('Date preview active');
                      }}
                    >
                      <i className="fas fa-play" /> Preview on Home
                    </button>
                    <button
                      type="button"
                      className="pl-btn sec"
                      onClick={() => {
                        setSimDate(null);
                        setSimInput(festYmd(new Date()));
                        setSimResult('Showing today’s automatic greeting.');
                        onToast('Back to today');
                      }}
                    >
                      Back to Today
                    </button>
                  </div>
                </div>
              </div>
              {simResult && <div className="adm-note">{simResult}</div>}
            </div>

            <div className="adm-card">
              <h3>
                <i className="fas fa-bullhorn" />
                Custom Greeting Override
              </h3>
              <div className="adm-grid">
                <div className="adm-field">
                  <label htmlFor="adm-ov-title">Greeting Title</label>
                  <input
                    type="text"
                    id="adm-ov-title"
                    className="adm-in"
                    maxLength={80}
                    placeholder="e.g. Happy Anniversary!"
                    value={ovTitle}
                    onChange={(e) => setOvTitle(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="adm-ov-msg">Message</label>
                  <input
                    type="text"
                    id="adm-ov-msg"
                    className="adm-in"
                    maxLength={160}
                    placeholder="Warm wishes from MukeshMusic4U"
                    value={ovMsg}
                    onChange={(e) => setOvMsg(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="adm-ov-theme">Theme</label>
                  <select
                    id="adm-ov-theme"
                    className="adm-in"
                    value={ovTheme}
                    onChange={(e) => setOvTheme(e.target.value as FestivalTheme)}
                  >
                    {THEME_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="adm-field">
                  <label htmlFor="adm-ov-until">Show Until (optional)</label>
                  <input
                    type="date"
                    id="adm-ov-until"
                    className="adm-in"
                    value={ovUntil}
                    onChange={(e) => setOvUntil(e.target.value)}
                  />
                </div>
              </div>
              <div className="adm-btns">
                <button
                  type="button"
                  className="pl-btn"
                  onClick={() => {
                    const title = cleanText(ovTitle, 80);
                    if (!title) {
                      onToast('Enter a greeting title');
                      return;
                    }
                    const next: FestivalConfig = {
                      ...festCfg,
                      override: {
                        title,
                        msg: cleanText(ovMsg, 160) || 'Warm wishes from MukeshMusic4U',
                        theme: FEST_THEMES.has(ovTheme) ? ovTheme : 'royal',
                        until: /^\d{4}-\d{2}-\d{2}$/.test(ovUntil) ? ovUntil : '',
                      },
                    };
                    void persistConfig(next);
                    onToast('Override saved');
                  }}
                >
                  <i className="fas fa-save" /> Save Override
                </button>
                <button
                  type="button"
                  className="pl-btn danger"
                  onClick={() => {
                    void persistConfig({ ...festCfg, override: null });
                    onToast('Override cleared');
                  }}
                >
                  <i className="fas fa-times" /> Clear Override
                </button>
              </div>
            </div>

            <div className="adm-card">
              <h3>
                <i className="fas fa-plus-circle" />
                Add Custom Festival
              </h3>
              <div className="adm-grid">
                <div className="adm-field">
                  <label htmlFor="adm-new-name">Festival Name</label>
                  <input
                    type="text"
                    id="adm-new-name"
                    className="adm-in"
                    maxLength={60}
                    placeholder="e.g. Karthigai Deepam"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="adm-new-date">Date (MM-DD annual or YYYY-MM-DD)</label>
                  <input
                    type="text"
                    id="adm-new-date"
                    className="adm-in"
                    maxLength={10}
                    placeholder="12-25 or 2026-11-24"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="adm-new-msg">Greeting Message</label>
                  <input
                    type="text"
                    id="adm-new-msg"
                    className="adm-in"
                    maxLength={160}
                    placeholder="May your day be filled with music & joy!"
                    value={newMsg}
                    onChange={(e) => setNewMsg(e.target.value)}
                  />
                </div>
                <div className="adm-field">
                  <label htmlFor="adm-new-theme">Theme</label>
                  <select
                    id="adm-new-theme"
                    className="adm-in"
                    value={newTheme}
                    onChange={(e) => setNewTheme(e.target.value as FestivalTheme)}
                  >
                    {THEME_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="adm-btns">
                <button
                  type="button"
                  className="pl-btn"
                  onClick={() => {
                    const name = cleanText(newName, 60);
                    const date = newDate.trim();
                    if (!name) {
                      onToast('Enter a festival name');
                      return;
                    }
                    if (!FEST_DATE_RE.test(date)) {
                      onToast('Use MM-DD (annual) or YYYY-MM-DD');
                      return;
                    }
                    const id = `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
                    const next: FestivalConfig = {
                      ...festCfg,
                      custom: [
                        {
                          id,
                          name,
                          date,
                          msg: cleanText(newMsg, 160) || 'Warm wishes from MukeshMusic4U',
                          theme: FEST_THEMES.has(newTheme) ? newTheme : 'gold',
                          enabled: true,
                        },
                        ...festCfg.custom,
                      ],
                    };
                    setNewName('');
                    setNewDate('');
                    setNewMsg('');
                    void persistConfig(next);
                    onToast('Custom festival added');
                  }}
                >
                  <i className="fas fa-plus" /> Add Festival
                </button>
              </div>
            </div>

            <div className="adm-card">
              <h3>
                <i className="fas fa-list" />
                Upcoming &amp; Saved Festivals
              </h3>
              <div className="adm-list">
                {festivalRows.map((r) => {
                  const when =
                    r.diff === 0
                      ? 'Today'
                      : r.diff === 1
                        ? 'Tomorrow'
                        : r.diff > 0 && r.diff < 999
                          ? `In ${r.diff} days`
                          : r.date;
                  return (
                    <div key={`${r.isCustom ? 'c' : 'b'}-${r.id}`} className="adm-row">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-white truncate">{r.name}</div>
                        <div className="sp-muted">
                          {r.date}
                          {r.isCustom ? ' • Custom' : ''}
                        </div>
                      </div>
                      <span
                        className={`adm-badge${r.diff === 0 ? ' today' : r.isCustom ? ' custom' : ''}`}
                      >
                        {when}
                      </span>
                      <button
                        type="button"
                        className="pl-ic"
                        title="Preview date"
                        aria-label="Preview date"
                        onClick={() => {
                          const d = festParseYmd(r.date);
                          if (!d) return;
                          setSimInput(festYmd(d));
                          setSimDate(d);
                          setSimResult(`Previewing ${festYmd(d)} on Home.`);
                          onToast(`Previewing ${festYmd(d)}`);
                        }}
                      >
                        <i className="fas fa-eye" />
                      </button>
                      <button
                        type="button"
                        className="pl-ic"
                        title={r.enabled ? 'Disable' : 'Enable'}
                        aria-label={r.enabled ? 'Disable' : 'Enable'}
                        onClick={() => {
                          if (r.isCustom) {
                            const next: FestivalConfig = {
                              ...festCfg,
                              custom: festCfg.custom.map((f) =>
                                f.id === r.id ? { ...f, enabled: f.enabled === false } : f
                              ),
                            };
                            void persistConfig(next);
                          } else {
                            const disabled = { ...festCfg.disabled };
                            if (disabled[r.id]) delete disabled[r.id];
                            else disabled[r.id] = true;
                            void persistConfig({ ...festCfg, disabled });
                          }
                        }}
                      >
                        <i
                          className={`fas ${r.enabled ? 'fa-toggle-on' : 'fa-toggle-off'}`}
                          style={{ color: r.enabled ? '#22c55e' : '#64748b' }}
                        />
                      </button>
                      {r.isCustom && (
                        <button
                          type="button"
                          className="pl-ic"
                          title="Delete"
                          aria-label="Delete"
                          onClick={async () => {
                            if (!(await onConfirm('Delete this custom festival?'))) return;
                            const next: FestivalConfig = {
                              ...festCfg,
                              custom: festCfg.custom.filter((f) => f.id !== r.id),
                            };
                            await persistConfig(next);
                            onToast('Festival deleted');
                          }}
                        >
                          <i className="fas fa-trash" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="adm-btns">
                <button type="button" className="pl-btn sec" onClick={handleExport}>
                  <i className="fas fa-download" /> Export JSON
                </button>
                <button
                  type="button"
                  className="pl-btn sec"
                  onClick={() => importInputRef.current?.click()}
                >
                  <i className="fas fa-upload" /> Import JSON
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={handleImport}
                />
                <button
                  type="button"
                  className="pl-btn danger"
                  onClick={async () => {
                    if (!(await onConfirm('Reset all festival settings and remove custom festivals?')))
                      return;
                    setSimDate(null);
                    onRestoreDismissed();
                    await persistConfig(defaultFestCfg());
                    onToast('Defaults restored');
                  }}
                >
                  <i className="fas fa-undo" /> Reset Defaults
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
