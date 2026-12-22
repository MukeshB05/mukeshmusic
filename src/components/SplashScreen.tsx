import { useEffect, useState } from 'react';
import type { ActiveFestival } from '../types';

interface SplashScreenProps {
  visible: boolean;
  festival: ActiveFestival | null;
  showFestival: boolean;
  onClose: () => void;
}

export function SplashScreen({ visible, festival, showFestival, onClose }: SplashScreenProps) {
  const [logoSrc, setLogoSrc] = useState('/image/MukeshMusic4USplash.gif');

  useEffect(() => {
    if (!visible) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(onClose, reduced ? 900 : 8200);
    return () => window.clearTimeout(timer);
  }, [visible, onClose]);

  const showPill = Boolean(festival && showFestival && !festival.daily);

  return (
    <div
      id="splash"
      className={visible ? undefined : 'hide'}
      role="dialog"
      aria-label="Welcome to MukeshMusic4U"
      aria-hidden={!visible}
    >
      <button type="button" className="sp-skip" id="spl-skip" onClick={onClose}>
        Skip
      </button>
      <div className="spl-center">
        <div className="spl-logo-wrap">
          <img
            id="spl-logo"
            className="spl-logo"
            src={logoSrc}
            alt="MukeshMusic4U Logo"
            onError={() => {
              if (logoSrc !== '/image/MukeshMusic4ULogoReveal.gif') {
                setLogoSrc('/image/MukeshMusic4ULogoReveal.gif');
              } else {
                setLogoSrc('/image/icon-512.png');
              }
            }}
          />
        </div>
        <h1 className="spl-title">Welcome to MukeshMusic4U</h1>
        <div id="spl-fest" className={showPill ? 'show' : undefined} role="status">
          {showPill && festival && (
            <>
              <i className={`fas ${festival.icon || 'fa-star'}`} aria-hidden="true" />
              <span>{festival.name}</span>
            </>
          )}
        </div>
        <div className="spl-bar" aria-hidden="true">
          <div className="spl-bar-fill" />
        </div>
      </div>
      <div className="spl-foot">
        <div className="spl-credit">
          Created &amp; Designed By <strong>MUKESH B</strong>
        </div>
        <div className="spl-socials">
          <a
            className="spl-soc fb"
            href="https://www.facebook.com/Mukeshb2305"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Facebook Mukeshb2305"
          >
            <i className="fab fa-facebook-f" aria-hidden="true" />
            <span>Mukeshb2305</span>
          </a>
          <a
            className="spl-soc ig"
            href="https://www.instagram.com/Mukeshb2305"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram Mukeshb2305"
          >
            <i className="fab fa-instagram" aria-hidden="true" />
            <span>Mukeshb2305</span>
          </a>
        </div>
      </div>
    </div>
  );
}
