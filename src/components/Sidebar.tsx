import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Cloud,
  MessageSquare,
  Moon,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {ChatSession} from '../types/chat';
import {PWAInstallButton} from './PWAInstallButton';

interface SidebarProps {
  sessions: Record<string, ChatSession>;
  order: string[];
  activeId: string;
  dark: boolean;
  keyActive: boolean | null;
  lastModel: string;
  lastFallback: boolean;
  memoryCount: number;
  mobileOpen: boolean;
  desktopOpen: boolean;
  onCloseMobile: () => void;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  onTogglePin: (id: string) => void;
  onToggleTheme: () => void;
  onOpenTools: () => void;
  onOpenMemory: () => void;
}

export function Sidebar({
  sessions,
  order,
  activeId,
  dark,
  keyActive,
  lastModel,
  lastFallback,
  memoryCount,
  mobileOpen,
  desktopOpen,
  onCloseMobile,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onTogglePin,
  onToggleTheme,
  onOpenTools,
  onOpenMemory,
}: SidebarProps) {
  const [query, setQuery] = useState('');

  const {pinnedIds, regularIds} = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const reversed = [...order].reverse();
    const matching = !trimmed
      ? reversed
      : reversed.filter((id) => {
          const s = sessions[id];
          if (!s) return false;
          if (s.title.toLowerCase().includes(trimmed)) return true;
          return s.msgs.some((m) => m.content.toLowerCase().includes(trimmed));
        });
    const pinned: string[] = [];
    const regular: string[] = [];
    for (const id of matching) {
      if (sessions[id]?.pinned) pinned.push(id);
      else regular.push(id);
    }
    return {pinnedIds: pinned, regularIds: regular};
  }, [order, query, sessions]);

  const renderSessionRow = (id: string) => {
    const s = sessions[id];
    if (!s) return null;
    const isActive = id === activeId;
    const msgCount = s.msgs.length;
    const fileCount = s.files?.length || 0;

    return (
      <li key={id} className="group relative">
        <button
          type="button"
          onClick={() => {
            onSelectSession(id);
            onCloseMobile();
          }}
          className={`flex min-h-[52px] w-full items-center gap-2.5 rounded-xl px-3 py-2 pr-[70px] text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
            isActive
              ? 'bg-sky-100/90 text-slate-900 dark:bg-sky-500/18 dark:text-white'
              : 'text-slate-700 hover:bg-sky-50/90 dark:text-slate-300 dark:hover:bg-slate-800/80'
          }`}
        >
          <MessageSquare
            className={`h-4 w-4 shrink-0 ${
              isActive
                ? 'text-sky-600 dark:text-sky-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold">{s.title}</div>
            <div className="truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {s.persona} · {msgCount} {msgCount === 1 ? 'msg' : 'msgs'}
              {fileCount > 0 ? ` · ${fileCount} ${fileCount === 1 ? 'file' : 'files'}` : ''}
            </div>
          </div>
        </button>
        <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(id);
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              s.pinned
                ? 'text-sky-600 hover:bg-sky-100 dark:text-sky-400 dark:hover:bg-slate-700'
                : 'text-slate-400 hover:bg-sky-100 hover:text-sky-700 dark:hover:bg-slate-700 dark:hover:text-sky-300 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
            }`}
            aria-label={s.pinned ? `Unpin ${s.title}` : `Pin ${s.title}`}
            title={s.pinned ? 'Unpin chat' : 'Pin chat'}
          >
            <Pin className={`h-3.5 w-3.5 ${s.pinned ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteSession(id);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-100 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 dark:hover:bg-rose-500/20 dark:hover:text-rose-300 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
            aria-label={`Delete ${s.title}`}
            title="Delete chat"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </li>
    );
  };

  const panelContent = (
    <div className="flex h-full flex-col bg-white/88 backdrop-blur-xl dark:bg-slate-900/90">
      {/* Brand header */}
      <div className="flex items-center justify-between gap-3 border-b border-sky-200/70 px-4 py-4 dark:border-sky-400/15">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md shadow-indigo-500/25">
            <Cloud className="h-5 w-5" strokeWidth={2.2} />
          </div>
          <div className="min-w-0">
            <div className="font-display truncate text-[17px] font-bold tracking-tight text-slate-900 dark:text-white">
              SkyChat AI
            </div>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Ask, learn, create
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-sky-100/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary New Chat button + search */}
      <div className="space-y-2.5 p-3.5">
        <button
          type="button"
          onClick={() => {
            onNewSession();
            onCloseMobile();
          }}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all hover:brightness-105 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2.4} />
          <span className="whitespace-nowrap">New chat</span>
        </button>

        {order.length > 2 && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats…"
              aria-label="Search chats"
              className="min-h-[40px] w-full rounded-xl border border-sky-200/80 bg-sky-50/60 py-2 pr-8 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-400/25 dark:border-sky-400/20 dark:bg-slate-800/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:bg-slate-800"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Session list */}
      <div className="sky-scroll flex-1 overflow-y-auto px-2.5 pb-3">
        {pinnedIds.length === 0 && regularIds.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No matching chats.
          </p>
        ) : (
          <>
            {pinnedIds.length > 0 && (
              <div className="mb-3">
                <div className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-sky-700 dark:text-sky-400">
                  Pinned
                </div>
                <ul className="space-y-1">{pinnedIds.map(renderSessionRow)}</ul>
              </div>
            )}
            {regularIds.length > 0 && (
              <div>
                <div className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
                  Conversations
                </div>
                <ul className="space-y-1">{regularIds.map(renderSessionRow)}</ul>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer actions & quiet connection status */}
      <div className="space-y-2 border-t border-sky-200/70 p-3 pb-safe dark:border-sky-400/15">
        <PWAInstallButton />

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onOpenMemory();
              onCloseMobile();
            }}
            className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-sky-200/80 bg-white/80 px-2 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/20 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
            title="Persistent memory"
          >
            <Brain className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="truncate tabular-nums">
              {memoryCount > 0 ? `Mem (${memoryCount})` : 'Memory'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenTools();
              onCloseMobile();
            }}
            className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-sky-200/80 bg-white/80 px-2 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/20 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap">Tools</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-sky-200/80 bg-white/80 px-2 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/20 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {dark ? (
              <>
                <Sun className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="whitespace-nowrap">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                <span className="whitespace-nowrap">Dark</span>
              </>
            )}
          </button>
        </div>

        {/* Quiet unboxed status metadata */}
        <div className="flex flex-col gap-0.5 px-1.5 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            {keyActive === true ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Server key active</span>
              </>
            ) : keyActive === false ? (
              <>
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>API key missing on server</span>
              </>
            ) : (
              <span>Checking server status…</span>
            )}
          </div>
          <div className="truncate pl-5">
            SkyBot v1 · Deep · auto-fallback
            {lastModel ? ` · Last: ${lastModel}${lastFallback ? ' (fb)' : ''}` : ''}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden shrink-0 border-r border-sky-200/70 transition-[width] duration-200 dark:border-sky-400/15 lg:block ${
          desktopOpen ? 'w-[288px]' : 'w-0 overflow-hidden border-r-0'
        }`}
        aria-label="Conversations sidebar"
      >
        <div className="h-full w-[288px]">{panelContent}</div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Chat history"
        >
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-[min(86vw,320px)] flex-col border-r border-sky-200/70 shadow-2xl dark:border-sky-400/20">
            {panelContent}
          </aside>
        </div>
      )}
    </>
  );
}
