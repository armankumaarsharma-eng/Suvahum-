import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe,
  RefreshCw,
  RotateCcw,
  Server,
  Shield,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import type {
  DiagnosticsSnapshot,
  PlatformSettings,
  PortfolioSnapshot,
  SelfTestResult,
} from '../../types/trading';
import { formatDateTime, formatTimeShort } from '../../lib/formatters';
import { PWAInstallButton } from '../PWAInstallButton';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface Props {
  diagnostics: DiagnosticsSnapshot | null;
  isOnline: boolean;
  streamStatus: 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED';
  lastTickAt: string | null;
  onRefreshDiagnostics: () => void;
  onReconnect: () => Promise<void>;
  onPortfolioRestored: (portfolio: PortfolioSnapshot) => void;
}

export const SettingsHealthView: React.FC<Props> = ({
  diagnostics,
  isOnline,
  streamStatus,
  lastTickAt,
  onRefreshDiagnostics,
  onReconnect,
  onPortfolioRestored,
}) => {
  const { isInstalled, isAndroidWebView } = usePWAInstall();
  const [testing, setTesting] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [runningRepair, setRunningRepair] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [logFilter, setLogFilter] = useState<'ERRORS' | 'ALL'>('ERRORS');
  const [testResultMsg, setTestResultMsg] = useState('');
  const [selfTestSummary, setSelfTestSummary] = useState<SelfTestResult | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [restoreMsg, setRestoreMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const settings: PlatformSettings = diagnostics?.settings ?? {
    dataModePreference: 'AUTO',
    refreshIntervalSec: 10,
    autoReconnect: true,
    preferredCryptoProvider: 'BINANCE_PUBLIC',
    preferredStocksProvider: 'YAHOO_PUBLIC',
    preferredForexProvider: 'FRANKFURTER_PUBLIC',
  };

  const updateSetting = async (patch: Partial<PlatformSettings>) => {
    setSavingSettings(true);
    try {
      await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      onRefreshDiagnostics();
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestConnections = async () => {
    setTesting(true);
    setTestResultMsg('');
    try {
      const res = await fetch('/api/diagnostics/test-connections', { method: 'POST' });
      const json = await res.json();
      setTestResultMsg(
        `Tested Binance, Delta Exchange, CoinDCX, Forex, Gold, Stocks & Twelve Data in ${json.totalDurationMs}ms at ${formatTimeShort(json.testedAt)}.`,
      );
      onRefreshDiagnostics();
    } catch (err) {
      setTestResultMsg(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleTestGemini = async () => {
    setTestingGemini(true);
    setTestResultMsg('');
    try {
      const res = await fetch('/api/diagnostics/test-gemini', { method: 'POST' });
      const json = await res.json();
      if (json.verified) {
        setTestResultMsg(`Gemini Master AI (${json.model}) verified live in ${json.latencyMs}ms.`);
      } else {
        setTestResultMsg(`Gemini verification failed (${json.status}): ${json.error}`);
      }
      onRefreshDiagnostics();
    } catch (err) {
      setTestResultMsg(err instanceof Error ? err.message : 'Gemini test request failed.');
    } finally {
      setTestingGemini(false);
    }
  };

  const handleReconnectClick = async () => {
    setReconnecting(true);
    setTestResultMsg('');
    try {
      await onReconnect();
      onRefreshDiagnostics();
      setTestResultMsg('Live stream reconnected and market quotes refreshed.');
    } catch (err) {
      setTestResultMsg(err instanceof Error ? err.message : 'Reconnection failed.');
    } finally {
      setReconnecting(false);
    }
  };

  const handleRunSelfTest = async () => {
    setRunningRepair(true);
    setTestResultMsg('');
    try {
      const res = await fetch('/api/diagnostics/self-test', { method: 'POST' });
      const json = (await res.json()) as SelfTestResult;
      setSelfTestSummary(json);
      setTestResultMsg(`System diagnostic completed: ${json.passed} passed, ${json.failed} failed.`);
      onRefreshDiagnostics();
    } catch (err) {
      setTestResultMsg(err instanceof Error ? err.message : 'Self-test request failed.');
    } finally {
      setRunningRepair(false);
    }
  };

  const handleClearAppCache = async () => {
    setRunningRepair(true);
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      await onReconnect();
      setTestResultMsg('Cleared cached offline assets and re-synced live backend data.');
    } catch (err) {
      setTestResultMsg(err instanceof Error ? err.message : 'Failed to clear cache.');
    } finally {
      setRunningRepair(false);
    }
  };

  const handleResetPaperAccount = async () => {
    setRunningRepair(true);
    try {
      const res = await fetch('/api/paper/reset', { method: 'POST' });
      const json = await res.json();
      if (json.portfolio) onPortfolioRestored(json.portfolio);
      setConfirmReset(false);
      setTestResultMsg('Virtual paper trading balance reset to $10,000.00.');
      onRefreshDiagnostics();
    } catch (err) {
      setTestResultMsg(err instanceof Error ? err.message : 'Failed to reset paper balance.');
    } finally {
      setRunningRepair(false);
    }
  };

  const handleClearLogs = async () => {
    await fetch('/api/diagnostics/clear-logs', { method: 'POST' });
    onRefreshDiagnostics();
  };

  const handleBackupDownload = async () => {
    const res = await fetch('/api/backup');
    const json = await res.json();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trading-jarvis-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Restore failed.');
      if (json.portfolio) onPortfolioRestored(json.portfolio);
      onRefreshDiagnostics();
      setRestoreMsg({ type: 'success', text: 'Settings and virtual portfolio restored successfully.' });
    } catch (err) {
      setRestoreMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid backup JSON file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const freshnessSec = lastTickAt ? Math.max(0, Math.floor((Date.now() - new Date(lastTickAt).getTime()) / 1000)) : null;
  const freshnessLabel =
    freshnessSec === null ? 'Awaiting Tick' : freshnessSec < 30 ? 'FRESH' : freshnessSec < 90 ? 'AGING' : 'STALE';

  const connectedMarketProviders = (diagnostics?.providers ?? []).filter(
    (p) => p.category !== 'AI' && p.status === 'CONNECTED',
  ).length;
  const totalMarketProviders = (diagnostics?.providers ?? []).filter((p) => p.category !== 'AI').length;

  const allLogs = diagnostics?.logs ?? [];
  const filteredLogs =
    logFilter === 'ERRORS' ? allLogs.filter((l) => l.level === 'ERROR' || l.level === 'WARN') : allLogs;

  const runtimeLabel = isAndroidWebView
    ? 'Android Native WebView'
    : isInstalled
      ? 'Installed Standalone App'
      : 'Web Browser';

  return (
    <div className="space-y-6">
      {/* Top Connectivity Strip: Internet, Backend API, Market Data, Quick Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">Internet Connection</div>
          <div className="mt-2 flex items-center gap-2 text-base font-semibold">
            {isOnline ? (
              <>
                <Globe className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">Online</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-red-400" />
                <span className="text-red-400">Offline</span>
              </>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500">Runtime: {runtimeLabel}</div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">Backend API &amp; Stream</div>
          <div className="mt-2 flex items-center gap-2 text-base font-semibold">
            {streamStatus === 'CONNECTED' ? (
              <>
                <Wifi className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">Connected</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-amber-400" />
                <span className="text-amber-400">{streamStatus}</span>
              </>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Auto-Reconnect: {settings.autoReconnect ? 'Enabled' : 'Disabled'}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400">Market Data Feeds</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-base font-semibold font-mono ${
                freshnessLabel === 'FRESH'
                  ? 'text-emerald-400'
                  : freshnessLabel === 'AGING'
                    ? 'text-amber-400'
                    : 'text-red-400'
              }`}
            >
              {freshnessLabel}
            </span>
            <span className="text-xs font-mono text-slate-400">
              ({connectedMarketProviders}/{totalMarketProviders || 8} live)
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono">
            Last tick: {formatTimeShort(lastTickAt)}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4 flex flex-col justify-between gap-2">
          <div className="text-xs text-slate-400">Connection Controls</div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleTestConnections}
              disabled={testing}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
              <span>{testing ? 'Testing...' : 'Test API'}</span>
            </button>
            <button
              type="button"
              onClick={handleReconnectClick}
              disabled={reconnecting}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-100 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
              <span>{reconnecting ? 'Syncing...' : 'Reconnect'}</span>
            </button>
            <button
              type="button"
              onClick={handleTestGemini}
              disabled={testingGemini}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <span>{testingGemini ? 'Verifying Gemini...' : 'Verify Gemini Master AI'}</span>
            </button>
          </div>
        </div>
      </div>

      {testResultMsg && (
        <div className="bg-[#0F1622] border border-blue-800/60 rounded-lg px-4 py-3 text-xs text-blue-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{testResultMsg}</span>
        </div>
      )}

      {/* Provider Health Table */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Market Data &amp; AI Provider Health</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Verified server-side connectivity across Crypto, Forex, Gold, US Stocks, Options, and Gemini AI
            </p>
          </div>
          <Server className="w-4 h-4 text-slate-400 shrink-0" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 px-5 font-medium">Adapter</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium">Data Mode</th>
                <th className="py-2.5 px-3 font-medium text-right">Latency</th>
                <th className="py-2.5 px-3 font-medium">Last Success</th>
                <th className="py-2.5 px-5 font-medium">Backend Secret / Diagnostics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(diagnostics?.providers ?? []).map((p) => {
                const statusColor =
                  p.status === 'CONNECTED'
                    ? 'text-emerald-400'
                    : p.status === 'DEMO_FALLBACK' || p.status === 'DEGRADED'
                      ? 'text-amber-400'
                      : 'text-red-400';
                return (
                  <tr key={p.id} className="hover:bg-slate-800/25">
                    <td className="py-3 px-5">
                      <div className="font-semibold text-slate-100">{p.name}</div>
                      <div className="text-[11px] text-slate-500">{p.category}</div>
                    </td>
                    <td className={`py-3 px-3 font-mono font-semibold ${statusColor}`}>{p.status}</td>
                    <td className="py-3 px-3 font-mono text-slate-300">{p.mode}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {p.latencyMs !== null ? `${p.latencyMs}ms` : '—'}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-400">{formatDateTime(p.lastSuccessAt)}</td>
                    <td className="py-3 px-5">
                      <div className="text-slate-300 font-mono text-[11px]">
                        {p.envVarName} · {p.configuredViaEnv ? 'Configured' : 'Public / Unset'}
                      </div>
                      {p.lastError && <div className="text-[11px] text-amber-400 mt-0.5">{p.lastError}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Repair & Troubleshooting + Android Mobile App Packaging */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#0F1622] border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-blue-400" />
                <span>Repair &amp; Troubleshooting</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Recover dropped connections, verify all subsystems, or clear stale cached assets
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleReconnectClick}
              disabled={reconnecting || runningRepair}
              className="flex items-center justify-between px-3.5 py-2.5 text-left text-xs bg-[#090D14] hover:bg-slate-800/80 border border-slate-800 rounded-md transition-colors"
            >
              <div>
                <div className="font-medium text-slate-100">Reconnect Stream &amp; Markets</div>
                <div className="text-[11px] text-slate-400">Restart live SSE &amp; fetch fresh quotes</div>
              </div>
              <RotateCcw className={`w-4 h-4 text-emerald-400 shrink-0 ${reconnecting ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleRunSelfTest}
              disabled={runningRepair}
              className="flex items-center justify-between px-3.5 py-2.5 text-left text-xs bg-[#090D14] hover:bg-slate-800/80 border border-slate-800 rounded-md transition-colors"
            >
              <div>
                <div className="font-medium text-slate-100">Run 7-Check Diagnostic</div>
                <div className="text-[11px] text-slate-400">Verify APIs, 8 agents, Gemini &amp; Paper Engine</div>
              </div>
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleClearAppCache}
              disabled={runningRepair}
              className="flex items-center justify-between px-3.5 py-2.5 text-left text-xs bg-[#090D14] hover:bg-slate-800/80 border border-slate-800 rounded-md transition-colors"
            >
              <div>
                <div className="font-medium text-slate-100">Clear Offline Asset Cache</div>
                <div className="text-[11px] text-slate-400">Purge stale PWA cache without losing trades</div>
              </div>
              <Trash2 className="w-4 h-4 text-amber-400 shrink-0" />
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                disabled={runningRepair}
                className="flex items-center justify-between px-3.5 py-2.5 text-left text-xs bg-[#090D14] hover:bg-slate-800/80 border border-slate-800 rounded-md transition-colors"
              >
                <div>
                  <div className="font-medium text-slate-100">Reset Paper Account ($10,000)</div>
                  <div className="text-[11px] text-slate-400">Restore virtual demo funds &amp; clear positions</div>
                </div>
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs bg-red-950/40 border border-red-800/70 rounded-md">
                <span className="text-red-200 font-medium">Reset to $10,000?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleResetPaperAccount}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-[11px]"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {selfTestSummary && (
            <div className="bg-[#090D14] border border-slate-800 rounded-md p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-200">
                <span>
                  Self-Test Result: {selfTestSummary.passed}/{selfTestSummary.passed + selfTestSummary.failed} Passed
                </span>
                <span className="font-mono text-[11px] text-slate-500">{formatTimeShort(selfTestSummary.ranAt)}</span>
              </div>
              <div className="space-y-1">
                {selfTestSummary.checks.map((c) => (
                  <div key={c.name} className="flex items-start justify-between gap-2 text-[11px]">
                    <span className="text-slate-300">{c.name}</span>
                    <span className={`font-mono font-semibold shrink-0 ${c.status === 'PASS' ? 'text-emerald-400' : 'text-red-400'}`}>
                      {c.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Android App & APK Packaging Panel */}
        <div className="lg:col-span-5 bg-[#0F1622] border border-slate-800 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              <span>Android App &amp; APK Build</span>
            </h3>
            <span className="text-[11px] font-mono text-emerald-400">Android 10+ (API 29+)</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Install Trading Jarvis immediately on Android as a fullscreen standalone app, or compile the included native Kotlin WebView project (<span className="font-mono text-slate-300">android/</span>) with Android Studio or GitHub Actions to generate a signed <span className="font-mono text-slate-300">.apk</span>.
          </p>
          <div className="text-[11px] text-slate-400 bg-[#090D14] border border-slate-800 rounded-md p-3 space-y-1">
            <div><strong className="text-slate-200">Architecture:</strong> Secure HTTPS WebView + Auto-Reconnect NetworkMonitor</div>
            <div><strong className="text-slate-200">Permissions:</strong> INTERNET, ACCESS_NETWORK_STATE (no unnecessary access)</div>
            <div><strong className="text-slate-200">Safety:</strong> Strictly Paper Trading ($10,000 virtual) · Zero API keys inside APK</div>
          </div>
          <div className="pt-1 flex flex-wrap items-center gap-2">
            <PWAInstallButton />
            {isAndroidWebView && (
              <span className="text-xs text-emerald-400 font-medium">Running inside Trading Jarvis Android APK</span>
            )}
            {isInstalled && !isAndroidWebView && (
              <span className="text-xs text-emerald-400 font-medium">Installed in Standalone Mode</span>
            )}
          </div>
        </div>
      </div>

      {/* Error & System Logs inside Settings */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Error &amp; Connectivity Logs</h3>
            <p className="text-xs text-slate-400">Real-time backend API, market feed, and Gemini diagnostics</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLogFilter('ERRORS')}
              className={`px-2.5 py-1 text-xs rounded-md ${
                logFilter === 'ERRORS' ? 'bg-slate-800 text-slate-100 font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Errors &amp; Warnings
            </button>
            <button
              type="button"
              onClick={() => setLogFilter('ALL')}
              className={`px-2.5 py-1 text-xs rounded-md ${
                logFilter === 'ALL' ? 'bg-slate-800 text-slate-100 font-medium' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Events ({allLogs.length})
            </button>
            <button
              type="button"
              onClick={handleClearLogs}
              className="px-2.5 py-1 text-xs text-slate-300 bg-[#090D14] border border-slate-800 hover:bg-slate-800 rounded-md"
            >
              Clear
            </button>
          </div>
        </div>
        <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/70 font-mono text-[11px]">
          {filteredLogs.length === 0 ? (
            <div className="px-5 py-6 text-center text-slate-500">
              No {logFilter === 'ERRORS' ? 'errors or warnings' : 'events'} recorded.
            </div>
          ) : (
            filteredLogs.slice(0, 40).map((entry) => (
              <div key={entry.id} className="px-5 py-2 flex items-start gap-3">
                <span className="text-slate-500 shrink-0">{formatTimeShort(entry.timestamp)}</span>
                <span
                  className={`font-semibold shrink-0 w-12 ${
                    entry.level === 'ERROR'
                      ? 'text-red-400'
                      : entry.level === 'WARN'
                        ? 'text-amber-400'
                        : 'text-blue-400'
                  }`}
                >
                  {entry.level}
                </span>
                <span className="text-slate-400 shrink-0">[{entry.module}]</span>
                <span className="text-slate-200 break-words">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Provider Settings + Backup & Security Architecture */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Market Data Preferences */}
        <div className="lg:col-span-7 bg-[#0F1622] border border-slate-800 rounded-lg p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100">Market Data Feed Preferences</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Control live upstream adapters, refresh intervals, and automatic stream recovery
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Feed Operating Mode</label>
              <select
                value={settings.dataModePreference}
                disabled={savingSettings}
                onChange={(e) =>
                  updateSetting({ dataModePreference: e.target.value as PlatformSettings['dataModePreference'] })
                }
                className="w-full px-3 py-2 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              >
                <option value="AUTO">Auto Live APIs (with labelled Demo fallback)</option>
                <option value="DEMO_ONLY">Force Demo Mode Only (Offline Simulation)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Polling &amp; Stream Refresh Interval</label>
              <select
                value={settings.refreshIntervalSec}
                disabled={savingSettings}
                onChange={(e) => updateSetting({ refreshIntervalSec: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              >
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds (Recommended)</option>
                <option value={15}>15 seconds</option>
                <option value={30}>30 seconds</option>
                <option value={60}>60 seconds</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Crypto Primary Exchange Adapter</label>
              <select
                value={settings.preferredCryptoProvider}
                disabled={savingSettings}
                onChange={(e) =>
                  updateSetting({
                    preferredCryptoProvider: e.target.value as PlatformSettings['preferredCryptoProvider'],
                  })
                }
                className="w-full px-3 py-2 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              >
                <option value="BINANCE_PUBLIC">Binance Public REST</option>
                <option value="DELTA_EXCHANGE">Delta Exchange Public REST</option>
                <option value="COINDCX_PUBLIC">CoinDCX Public REST</option>
                <option value="COINGECKO_PUBLIC">CoinGecko Public REST</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Forex &amp; Gold Primary Adapter</label>
              <select
                value={settings.preferredForexProvider}
                disabled={savingSettings}
                onChange={(e) =>
                  updateSetting({
                    preferredForexProvider: e.target.value as PlatformSettings['preferredForexProvider'],
                  })
                }
                className="w-full px-3 py-2 text-xs bg-[#090D14] border border-slate-800 rounded-md text-slate-100"
              >
                <option value="FRANKFURTER_PUBLIC">Frankfurter ECB FX + COMEX Gold</option>
                <option value="OPEN_ER_PUBLIC">Open Exchange Rates + COMEX Gold</option>
                <option value="TWELVE_DATA_ENV">Twelve Data API (requires TWELVE_DATA_API_KEY)</option>
              </select>
            </div>
          </div>

          <div className="pt-2">
            <label className="inline-flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoReconnect}
                onChange={(e) => updateSetting({ autoReconnect: e.target.checked })}
                className="w-4 h-4 accent-blue-600 rounded"
              />
              <span>Automatically reconnect live SSE stream after network interruptions</span>
            </label>
          </div>
        </div>

        {/* Security Policy & Backup/Restore */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-100">Secure Credential Architecture</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              API credentials are managed strictly in server-side environment variables (<span className="font-mono text-slate-300">.env</span> / Cloud Run Secrets) and are never stored in browser storage, exposed to client bundles, or shipped in Android APK code.
            </p>
            <p className="text-xs text-slate-500">
              Optional institutional feeds: configure <span className="font-mono text-slate-400">POLYGON_API_KEY</span>, <span className="font-mono text-slate-400">FINNHUB_API_KEY</span>, or <span className="font-mono text-slate-400">TWELVE_DATA_API_KEY</span> in backend environment secrets.
            </p>
          </div>

          <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">Backup &amp; Restore</h3>
            <p className="text-xs text-slate-400">
              Export or restore your risk limits, feed preferences, open positions, and closed trade journal as JSON.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleBackupDownload}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Backup JSON</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleRestoreFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#090D14] border border-slate-700 hover:bg-slate-800 rounded-md whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore Backup</span>
              </button>
            </div>
            {restoreMsg && (
              <p className={`text-xs ${restoreMsg.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                {restoreMsg.text}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
