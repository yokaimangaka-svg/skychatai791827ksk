import {Brain, Loader2, Plus, Trash2, Wand2, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {MemoryItem} from '../types/chat';

interface MemoryModalProps {
  open: boolean;
  memories: MemoryItem[];
  memoryEnabled: boolean;
  canExtract: boolean;
  extracting: boolean;
  onClose: () => void;
  onToggleEnabled: () => void;
  onAddMemory: (text: string) => void;
  onDeleteMemory: (id: string) => void;
  onClearAll: () => void;
  onExtractFromChat: () => void;
}

export function MemoryModal({
  open,
  memories,
  memoryEnabled,
  canExtract,
  extracting,
  onClose,
  onToggleEnabled,
  onAddMemory,
  onDeleteMemory,
  onClearAll,
  onExtractFromChat,
}: MemoryModalProps) {
  const [draft, setDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onAddMemory(cleaned.slice(0, 140));
    setDraft('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Persistent memory"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-sky-200/80 bg-white/96 shadow-2xl dark:border-sky-400/20 dark:bg-slate-900/96 sm:max-w-lg sm:rounded-3xl">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-sky-200/70 px-5 py-3.5 dark:border-sky-400/15">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white">
              <Brain className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Persistent memory
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Preferences SkyBot carries across every chat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-sky-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close memory panel"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="sky-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-safe">
          {/* Enable switch + Extract button */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/60 px-3.5 py-2.5 dark:border-sky-400/20 dark:bg-slate-800/60">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
              <input
                type="checkbox"
                checked={memoryEnabled}
                onChange={onToggleEnabled}
                className="h-4 w-4 accent-sky-600"
              />
              <span>Use memory in replies</span>
            </label>

            <button
              type="button"
              onClick={onExtractFromChat}
              disabled={!canExtract || extracting}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-sky-700 shadow-xs ring-1 ring-sky-200 transition-colors hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-slate-900 dark:text-sky-300 dark:ring-sky-400/25 dark:hover:bg-slate-800"
            >
              {extracting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              <span>{extracting ? 'Scanning…' : 'Scan current chat'}</span>
            </button>
          </div>

          {/* Add manual memory */}
          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              type="text"
              maxLength={140}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g., Prefer short Hinglish answers with React TS"
              aria-label="Add a memory"
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-sky-300/80 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400/30 dark:border-sky-400/25 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3.5 text-sm font-semibold text-white transition-all hover:brightness-105 disabled:opacity-45"
              aria-label="Save memory"
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </form>

          {/* Saved memories list */}
          {memories.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No memories saved yet.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add your language, stack, or study goals above — or scan your current chat.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-sky-200/60 dark:divide-sky-400/15">
              {memories.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug text-slate-800 dark:text-slate-100">
                      {m.text}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">{m.created}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMemory(m.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                    aria-label={`Remove memory: ${m.text}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {memories.length > 0 && (
            <div className="flex justify-end border-t border-sky-200/60 pt-3 dark:border-sky-400/15">
              {confirmClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[38px] rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Confirm clear all
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[38px] rounded-xl px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15"
                >
                  Clear all memories
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
