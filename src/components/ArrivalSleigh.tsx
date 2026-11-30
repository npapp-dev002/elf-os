import { useEffect, useState, type AnimationEvent } from 'react';
import { assetUrl } from '../lib/assetUrl';
import './ArrivalSleigh.css';

const greetedDocuments = new WeakSet<Document>();

export function ArrivalSleigh() {
  const [arrival, setArrival] = useState(() => {
    const ownerDocument = typeof document === 'undefined' ? null : document;
    const ownerWindow = ownerDocument?.defaultView;
    const preference = typeof ownerWindow?.matchMedia === 'function'
      ? ownerWindow.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    const reducedMotion = preference?.matches ?? false;

    return {
      ownerDocument,
      preference,
      reducedMotion,
      finished: !ownerDocument || greetedDocuments.has(ownerDocument) || reducedMotion,
    };
  });
  const { ownerDocument, preference, reducedMotion, finished } = arrival;

  useEffect(() => {
    // Claim only after commit; never release on cleanup or Strict Mode's effect replay.
    if (ownerDocument) greetedDocuments.add(ownerDocument);
    if (!preference) return;

    const handleMotionChange = (event: MediaQueryListEvent) => {
      setArrival((current) => ({
        ...current,
        reducedMotion: event.matches,
        // Turning motion back on cannot restart a completed or interrupted greeting.
        finished: current.finished || event.matches,
      }));
    };

    preference.addEventListener('change', handleMotionChange);
    return () => preference.removeEventListener('change', handleMotionChange);
  }, [ownerDocument, preference]);

  const finishFlight = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.animationName !== 'elfos-sleigh-arrival') return;
    setArrival((current) => ({ ...current, finished: true }));
  };

  if (finished && !reducedMotion) return null;

  return (
    <div className="dash-arrival-root" aria-hidden="true">
      <div className="dash-arrival-track">
        <div
          className={`dash-arrival-carrier ${reducedMotion ? 'dash-arrival-static' : 'dash-arrival-flight'}`}
          data-testid={reducedMotion ? 'hero-sleigh-static' : 'hero-sleigh-flight'}
          onAnimationEnd={reducedMotion ? undefined : finishFlight}
        >
          {!reducedMotion && (
            <svg className="dash-arrival-stardust" data-testid="hero-stardust" viewBox="0 0 70 30" width="70" height="30" focusable="false">
              <path d="M3 19C21 9 40 25 68 14" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeDasharray="2 5" opacity="0.55" />
              <path d="m11 4 1.2 3.2L15.5 8.5l-3.3 1.2L11 13l-1.2-3.3-3.3-1.2 3.3-1.3Z" fill="currentColor" opacity="0.65" />
              <path d="m32 20 .8 2.2 2.2.8-2.2.8L32 26l-.8-2.2L29 23l2.2-.8Z" fill="currentColor" opacity="0.5" />
              <path d="m56 4 1.4 3.6L61 9l-3.6 1.4L56 14l-1.4-3.6L51 9l3.6-1.4Z" fill="currentColor" opacity="0.85" />
            </svg>
          )}
          <svg className="dash-arrival-sleigh" viewBox="82 18 216 108" width="120" height="60" focusable="false">
            <image href={assetUrl('illustrations/sleigh.svg')} width="340" height="140" />
          </svg>
        </div>
      </div>
    </div>
  );
}
