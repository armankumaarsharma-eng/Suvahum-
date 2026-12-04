import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, RefreshCw } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface InstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<InstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isAndroidWebView, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isAndroidWebView) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS || isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#090D14] hover:bg-slate-800 text-slate-200 font-medium transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-blue-400" />
          <span>{isAndroid ? 'Install on Android' : 'Install on iOS'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-lg bg-[#0F1622] border border-slate-800 p-5 shadow-xl space-y-3">
              <h3 className="text-base font-semibold text-slate-100">
                {isAndroid ? 'Install Trading Jarvis on Android' : 'Install on iPhone / iPad'}
              </h3>
              {isAndroid ? (
                <p className="text-xs text-slate-300 leading-relaxed">
                  1. Open this app in <strong>Chrome for Android</strong>.<br />
                  2. Tap the <strong>menu (⋮)</strong> in the top-right corner.<br />
                  3. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> to launch fullscreen like a native Android app.
                </p>
              ) : (
                <p className="text-xs text-slate-300 leading-relaxed">
                  1. Tap the <strong>Share</strong> button in Safari.<br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </p>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full rounded-md bg-slate-800 hover:bg-slate-700 py-2 text-xs font-medium text-slate-100"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

interface OfflineIndicatorProps {
  onReconnect?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ onReconnect }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center justify-between gap-3 rounded-lg bg-amber-950/95 border border-amber-600/70 px-3.5 py-2.5 text-xs font-medium text-amber-100 shadow-lg">
      <div className="flex items-center gap-2">
        <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
        <span>Internet offline — waiting to reconnect live market feeds.</span>
      </div>
      {onReconnect && (
        <button
          type="button"
          onClick={onReconnect}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
};
