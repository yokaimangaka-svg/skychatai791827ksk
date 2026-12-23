import {Download, Share, X} from 'lucide-react';
import {useState} from 'react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({compact = false}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex items-center justify-center gap-1.5 rounded-xl border border-sky-300/80 bg-sky-50 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25 ${
          compact ? 'min-h-[38px] px-2.5' : 'min-h-[40px] w-full px-3'
        }`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className="whitespace-nowrap">Install app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-1.5 rounded-xl border border-sky-300/80 bg-sky-50 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25 ${
            compact ? 'min-h-[38px] px-2.5' : 'min-h-[40px] w-full px-3'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="whitespace-nowrap">Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Install SkyChat AI on iOS"
          >
            <div className="w-full max-w-sm rounded-3xl border border-sky-200 bg-white p-5 shadow-2xl dark:border-sky-400/20 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-sky-100 dark:hover:bg-slate-800"
                  aria-label="Close instructions"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-2">
                  <span>1. Tap the</span>
                  <Share className="inline h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <strong className="text-slate-900 dark:text-white">Share</strong>
                  <span>button in Safari.</span>
                </li>
                <li>
                  2. Scroll down and tap{' '}
                  <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong>.
                </li>
                <li>3. Tap Add to launch SkyChat AI full-screen.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 min-h-[44px] w-full rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 text-sm font-semibold text-white hover:brightness-105"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
