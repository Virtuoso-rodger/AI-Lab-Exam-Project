import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { KOTLIN_BLUEPRINT_FILES } from '../data/kotlinBlueprint';

export const AndroidCodeView: React.FC = () => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const activeFile = KOTLIN_BLUEPRINT_FILES[selectedIdx];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    const blob = new Blob([activeFile.code], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.title;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111720]">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Kotlin + Jetpack Compose Blueprint
        </h2>
        <p className="mt-1 max-w-3xl text-xs text-slate-600 dark:text-slate-400">
          Production-structured Android source files implementing the exact same architecture running
          in this web preview: immutable models, strict read-only{' '}
          <span className="font-mono text-slate-800 dark:text-slate-200">InverterDataAdapter</span>,
          5–10s polling with exponential backoff and stale watchdog in{' '}
          <span className="font-mono text-slate-800 dark:text-slate-200">InverterRepository</span>,
          Modbus TCP FC03 reader, and Compose <span className="font-mono text-slate-800 dark:text-slate-200">Canvas</span>{' '}
          power-flow diagram.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[270px_1fr]">
        {/* File Tree */}
        <div className="rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#111720]">
          <div className="px-3 py-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            app/src/main/java/com/helios/local
          </div>
          <nav className="flex flex-col gap-0.5" aria-label="Kotlin source files">
            {KOTLIN_BLUEPRINT_FILES.map((file, idx) => {
              const selected = idx === selectedIdx;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setCopied(false);
                  }}
                  className={`flex items-start gap-2.5 rounded-lg px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'bg-amber-50 text-slate-900 dark:bg-amber-500/12 dark:text-slate-50'
                      : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <FileCode2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      selected ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-medium">{file.title}</div>
                    <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {file.path}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Code Panel */}
        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111720]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {activeFile.path}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{activeFile.summary}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Code'}
              </button>
            </div>
          </div>
          <pre className="thin-scrollbar max-h-[600px] overflow-auto bg-slate-50 p-5 font-mono text-xs leading-relaxed text-slate-800 dark:bg-[#0B0F16] dark:text-slate-200">
            <code>{activeFile.code}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
