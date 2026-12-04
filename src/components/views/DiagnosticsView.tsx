import React, { useState } from 'react';
import { CheckCircle2, Play, RefreshCw, Trash2, XCircle } from 'lucide-react';
import type { DiagnosticsSnapshot, SelfTestResult } from '../../types/trading';
import { formatTimeShort, formatUptime } from '../../lib/formatters';

interface Props {
  diagnostics: DiagnosticsSnapshot | null;
  onRefresh: () => void;
}

export const DiagnosticsView: React.FC<Props> = ({ diagnostics, onRefresh }) => {
  const [selfTest, setSelfTest] = useState<SelfTestResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'INFO' | 'WARN' | 'ERROR'>('ALL');

  const handleRunSelfTest = async () => {
    setIsTesting(true);
    try {
      const res = await fetch('/api/diagnostics/self-test', { method: 'POST' });
      const json = (await res.json()) as SelfTestResult;
      setSelfTest(json);
      onRefresh();
    } finally {
      setIsTesting(false);
    }
  };

  const handleClearLogs = async () => {
    await fetch('/api/diagnostics/clear-logs', { method: 'POST' });
    onRefresh();
  };

  const logs = (diagnostics?.logs ?? []).filter((l) => (levelFilter === 'ALL' ? true : l.level === levelFilter));
  const stats = diagnostics?.validationStats;

  return (
    <div className="space-y-6">
      {/* Telemetry KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono tabular-nums">
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Backend Uptime</div>
          <div className="text-xl font-bold text-slate-100 mt-1">
            {diagnostics ? formatUptime(diagnostics.uptimeSec) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">
            Active Stream Clients: {diagnostics?.activeStreamClients ?? 0}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">Quotes Validated</div>
          <div className="text-xl font-bold text-emerald-400 mt-1">
            {stats?.quotesValidated.toLocaleString() ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">
            Rejected: {stats?.quotesRejected ?? 0}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4">
          <div className="text-xs text-slate-400 font-sans">OHLCV Candles Validated</div>
          <div className="text-xl font-bold text-emerald-400 mt-1">
            {stats?.candlesValidated.toLocaleString() ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-1">
            Rejected: {stats?.candlesRejected ?? 0}
          </div>
        </div>

        <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-400 font-sans">Automated Subsystem Verification</div>
          <button
            type="button"
            onClick={handleRunSelfTest}
            disabled={isTesting}
            className="mt-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium font-sans text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isTesting ? 'Running Checks...' : 'Run System Self-Test'}</span>
          </button>
        </div>
      </div>

      {/* Self-Test Verification Report */}
      {selfTest && (
        <div className="bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Automated Diagnostic Verification Report</h2>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                Passed {selfTest.passed}/{selfTest.checks.length} · Ran at {formatTimeShort(selfTest.ranAt)}
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-800/70">
            {selfTest.checks.map((chk) => (
              <div key={chk.name} className="px-5 py-3.5 flex items-start justify-between gap-4 text-xs">
                <div className="flex items-start gap-2.5">
                  {chk.status === 'PASS' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold text-slate-100">
                      {chk.name} <span className="font-normal text-slate-500">· {chk.module}</span>
                    </div>
                    <div className="text-slate-400 mt-0.5">{chk.details}</div>
                  </div>
                </div>
                <div className="font-mono tabular-nums text-slate-400 shrink-0">{chk.durationMs}ms</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* System & Error Logs */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Backend Event &amp; Error Logs</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Real-time server log buffer covering market adapters, validation, paper engine, and AI orchestration
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#090D14] border border-slate-800 rounded-md">
              {(['ALL', 'INFO', 'WARN', 'ERROR'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-2 py-1 text-xs rounded transition-colors ${
                    levelFilter === lvl ? 'bg-slate-800 text-slate-100 font-medium' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
              title="Refresh logs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleClearLogs}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-slate-800 hover:bg-red-600/80 text-slate-200 rounded"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-800/60 font-mono text-xs">
          {logs.map((entry) => {
            const lvlColor =
              entry.level === 'ERROR'
                ? 'text-red-400'
                : entry.level === 'WARN'
                  ? 'text-amber-400'
                  : 'text-slate-400';
            return (
              <div key={entry.id} className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-baseline gap-2">
                <span className="text-slate-500 shrink-0 tabular-nums">{formatTimeShort(entry.timestamp)}</span>
                <span className={`font-semibold w-12 shrink-0 ${lvlColor}`}>{entry.level}</span>
                <span className="text-blue-400 w-32 shrink-0 truncate">{entry.module}</span>
                <span className="text-slate-300 font-sans break-words">{entry.message}</span>
              </div>
            );
          })}
          {logs.length === 0 && (
            <div className="py-8 text-center text-slate-500 font-sans">No log entries matching the selected severity.</div>
          )}
        </div>
      </div>

      {/* Android & Backend REST Contract Reference */}
      <div className="bg-[#0F1622] border border-slate-800 rounded-lg p-5 space-y-2">
        <h3 className="text-sm font-semibold text-slate-100">API-First Architecture &amp; Android Integration Readiness</h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          All market data adapters, technical analysis indicators, eight AI agent modules, Gemini Master AI synthesis, risk validation, and paper trading execution are decoupled behind versionable JSON REST (<span className="font-mono text-slate-300">/api/markets</span>, <span className="font-mono text-slate-300">/api/chart</span>, <span className="font-mono text-slate-300">/api/ai/analyze</span>, <span className="font-mono text-slate-300">/api/paper/orders</span>) and SSE (<span className="font-mono text-slate-300">/api/markets/stream</span>) endpoints, ready for native Android Kotlin/Retrofit clients without embedding credentials on device.
        </p>
      </div>
    </div>
  );
};
