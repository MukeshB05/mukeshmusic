import type { ActiveFestival } from '../types';
import { FEST_THEMES, festYmd } from '../lib/festivals';

interface FestivalBannerProps {
  festival: ActiveFestival | null;
  dismissed: boolean;
  simDate: Date | null;
  onDismiss: () => void;
}

export function FestivalBanner({ festival, dismissed, simDate, onDismiss }: FestivalBannerProps) {
  const show = Boolean(festival && !dismissed);
  const theme = festival && FEST_THEMES.has(festival.theme) ? festival.theme : 'royal';
  const subParts: string[] = [];
  if (festival?.sub) subParts.push(festival.sub);
  if (festival) subParts.push(simDate ? `Previewing ${festYmd(simDate)}` : 'From MukeshMusic4U');

  return (
    <div
      id="fest-banner"
      className={show ? `show fest-theme-${theme}` : ''}
      role="region"
      aria-label="Festival Greeting"
    >
      <div className="fb-ico" id="fb-ico">
        <i className={`fas ${festival?.icon || 'fa-star'}`} aria-hidden="true" />
      </div>
      <div className="fb-body">
        <div className="fb-title" id="fb-title">
          {festival?.name || ''}
          {simDate && <span className="adm-preview-tag">Preview</span>}
        </div>
        <div className="fb-msg" id="fb-msg">
          {festival?.msg || ''}
        </div>
        <div className="fb-sub" id="fb-sub">
          {subParts.join(' • ')}
        </div>
      </div>
      <button
        type="button"
        className="fb-x"
        id="fb-close"
        aria-label="Dismiss greeting"
        onClick={onDismiss}
      >
        <i className="fas fa-times" />
      </button>
    </div>
  );
}
