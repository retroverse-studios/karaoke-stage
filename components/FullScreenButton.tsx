/**
 * FullScreenButton Component
 *
 * Fills the screen with the app, or goes back. It isn't shown where the
 * browser can't do that, such as on an iPhone.
 */

import React, { useSyncExternalStore } from 'react';

const isFullScreen = () => document.fullscreenElement !== null;

function subscribe(listener: () => void): () => void {
  document.addEventListener('fullscreenchange', listener);
  return () => document.removeEventListener('fullscreenchange', listener);
}

const FullScreenButton: React.FC<{ className: string }> = ({ className }) => {
  const isFull = useSyncExternalStore(subscribe, isFullScreen);
  if (!document.fullscreenEnabled) return null;

  const toggle = () => {
    // The whole page, so that it stays full from one song to the next
    const change = isFull ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    change.catch(err => console.warn("Couldn't change to or from full screen", err));
  };

  const label = isFull ? 'Leave full screen' : 'Full screen';
  return (
    <button onClick={toggle} aria-label={label} title={label} className={`items-center justify-center ${className}`}>
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d={isFull
          ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'
          : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'} />
      </svg>
    </button>
  );
};

export default FullScreenButton;
