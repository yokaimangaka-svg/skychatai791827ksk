import {Download, Eraser, Trash2, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {PERSONA_KEYS, type ChatSession, type PersonaName} from '../types/chat';

interface ToolsSheetProps {
  open: boolean;
  session: ChatSession;
  keyActive: boolean | null;
  lastModel: string;
  lastFallback: boolean;
  onClose: () => void;
  onChangePersona: (persona: PersonaName) => void;
  onChangeSystem: (system: string) => void;
  onRename: (title: string) => void;
  onExport: () => void;
  onClear: () => void;
  onDelete: () => void;
}

export function ToolsSheet({
  open,
  session,
  keyActive,
  lastModel,
  lastFallback,
  onClose,
  onChangePersona,
  onChangeSystem,
  onRename,
  onExport,
  onClear,
  onDelete,
}: ToolsSheetProps) {
  const [nameDraft, setNameDraft] = useState(session.title);
  const [confirmAction, setConfirmAction] = useState<'clear' | 'delete' | null>(null);

  useEffect(() => {
    setNameDraft(session.title);
    setConfirmAction(null);
  }, [session.id, session.title, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().slice(0, 40);
    if (cleaned) {
      onRename(cleaned);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Persona and chat tools"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Bottom sheet on mobile, centered panel on tablet/desktop */}
      <div className="relative z-10 flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-sky-200/80 bg-white/96 shadow-2xl dark:border-sky-400/20 dark:bg-slate-900/96 sm:max-w-lg sm:rounded-3xl">
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-sky-200/70 px-5 py-3.5 dark:border-sky-400/15">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Persona & chat tools
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Customize SkyBot for this conversation
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-sky-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close panel"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="sky-scroll flex-1 space-y-5 overflow-y-auto px-5 py-4 pb-safe">
          {/* Persona selection */}
          <div className="space-y-1.5">
            <label
              htmlFor="sky-persona-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Persona
            </label>
            <select
              id="sky-persona-select"
              value={session.persona}
              onChange={(e) => onChangePersona(e.target.value as PersonaName)}
              className="min-h-[44px] w-full rounded-xl border border-sky-300/80 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400/30 dark:border-sky-400/25 dark:bg-slate-800 dark:text-slate-100"
            >
              {PERSONA_KEYS.map((key) => (
                <option key={key} value={key}>
                  {key}
                </option>
              ))}
            </select>
          </div>

          {/* System prompt */}
          <div className="space-y-1.5">
            <label
              htmlFor="sky-system-prompt"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              System prompt
            </label>
            <textarea
              id="sky-system-prompt"
              rows={4}
              value={session.system}
              onChange={(e) => onChangeSystem(e.target.value)}
              placeholder="Write instructions for how SkyBot should respond…"
              className="w-full resize-y rounded-xl border border-sky-300/80 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400/30 dark:border-sky-400/25 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Rename chat */}
          <form onSubmit={handleRenameSubmit} className="space-y-1.5">
            <label
              htmlFor="sky-chat-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Chat name
            </label>
            <div className="flex gap-2">
              <input
                id="sky-chat-name"
                type="text"
                maxLength={40}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-sky-300/80 bg-white px-3.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400/30 dark:border-sky-400/25 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="submit"
                className="min-h-[44px] shrink-0 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                Rename
              </button>
            </div>
          </form>

          {/* Chat actions */}
          <div className="space-y-2.5 border-t border-sky-200/60 pt-4 dark:border-sky-400/15">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Actions
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  onExport();
                }}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 dark:border-indigo-400/25 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">Export</span>
              </button>

              {confirmAction === 'clear' ? (
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setConfirmAction(null);
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 text-sm font-semibold text-white transition-colors hover:bg-amber-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <span>Confirm clear</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('clear')}
                  disabled={session.msgs.length === 0}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
                >
                  <Eraser className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Clear</span>
                </button>
              )}

              {confirmAction === 'delete' ? (
                <button
                  type="button"
                  onClick={() => {
                    onDelete();
                    setConfirmAction(null);
                    onClose();
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 text-sm font-semibold text-white transition-colors hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  <span>Confirm delete</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAction('delete')}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">Delete</span>
                </button>
              )}
            </div>
          </div>

          {/* Quiet status metadata */}
          <div className="border-t border-sky-200/60 pt-3 text-xs text-slate-500 dark:border-sky-400/15 dark:text-slate-400">
            <div>
              Status:{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {keyActive === null
                  ? 'Checking…'
                  : keyActive
                    ? 'Key active'
                    : 'API key missing on server'}
              </span>
            </div>
            <div className="mt-0.5">
              Models: SkyBot v1 · SkyBot v1 Deep · auto-fallback
              {lastModel ? ` · Last reply: ${lastModel}${lastFallback ? ' (fallback)' : ''}` : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
