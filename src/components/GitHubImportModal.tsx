import {
  ArrowLeft,
  Check,
  FileCode2,
  FileText,
  GitBranch,
  Loader2,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {MAX_CONTEXT_FILE_CHARS, type AttachedFile} from '../types/chat';

interface GitHubImportModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (repoName: string, files: AttachedFile[], suggestedPrompt?: string) => void;
}

interface TreeFileItem {
  path: string;
  size: number;
  kind: 'code' | 'doc';
  score: number;
  recommended: boolean;
}

interface RepoTreeResponse {
  repo: string;
  owner: string;
  name: string;
  branch: string;
  defaultBranch: string;
  branches: string[];
  description: string;
  stars: number;
  language: string;
  totalBlobs: number;
  truncatedTree: boolean;
  subpath?: string;
  directFile?: string;
  rateRemaining?: number | null;
  cached?: boolean;
  files: TreeFileItem[];
}

type FileFilter = 'all' | 'recommended' | 'code' | 'doc';

const RECENT_KEY = 'skychat:gh-recent';
const MAX_SELECT_FILES = 25;

function loadRecentRepos(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).slice(0, 5);
  } catch {
    return [];
  }
}

function saveRecentRepo(repo: string): string[] {
  const clean = repo.trim();
  if (!clean) return loadRecentRepos();
  const next = [clean, ...loadRecentRepos().filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage failures.
  }
  return next;
}

function removeRecentRepo(repo: string): string[] {
  const next = loadRecentRepos().filter((r) => r !== repo);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage failures.
  }
  return next;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb >= 100 ? `${Math.round(kb)} KB` : `${kb.toFixed(1)} KB`;
}

function formatStars(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
  return String(count);
}

export function GitHubImportModal({open, onClose, onImport}: GitHubImportModalProps) {
  const [url, setUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [loadingTree, setLoadingTree] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [treeData, setTreeData] = useState<RepoTreeResponse | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FileFilter>('all');
  const [recentRepos, setRecentRepos] = useState<string[]>(() => loadRecentRepos());

  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoadingTree(false);
    setImporting(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setLoadingTree(false);
      setImporting(false);
      setError(null);
      return;
    }
    setRecentRepos(loadRecentRepos());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleClose, open]);

  const fetchTree = useCallback(async (targetUrl: string, targetBranch?: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadingTree(true);
    setError(null);

    try {
      const res = await fetch('/api/github/tree', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          url: trimmed,
          branch: targetBranch?.trim() || undefined,
        }),
        signal: controller.signal,
      });
      const data = (await res.json()) as RepoTreeResponse & {error?: string};
      if (!res.ok || !Array.isArray(data.files)) {
        setError(data.error || 'Could not read this repository.');
        return;
      }

      setTreeData(data);
      setBranch(data.branch);
      setSearch('');
      setFilter('all');
      setRecentRepos(saveRecentRepo(data.repo));

      // Auto-select direct file URL if pasted, otherwise pre-pick recommended files (or top 8).
      if (data.directFile && data.files.some((f) => f.path === data.directFile)) {
        setSelected(new Set([data.directFile]));
      } else {
        const rec = data.files.filter((f) => f.recommended).slice(0, 10);
        const initial = rec.length > 0 ? rec : data.files.slice(0, Math.min(8, data.files.length));
        setSelected(new Set(initial.map((f) => f.path)));
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError('Connection problem while reaching GitHub. Please try again.');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoadingTree(false);
      }
    }
  }, []);

  const filteredFiles = useMemo(() => {
    if (!treeData) return [];
    const q = search.trim().toLowerCase();
    return treeData.files.filter((f) => {
      if (filter === 'recommended' && !f.recommended) return false;
      if (filter === 'code' && f.kind !== 'code') return false;
      if (filter === 'doc' && f.kind !== 'doc') return false;
      if (q && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filter, search, treeData]);

  const estimatedChars = useMemo(() => {
    if (!treeData) return 0;
    let total = 0;
    for (const f of treeData.files) {
      if (selected.has(f.path)) {
        total += Math.min(f.size, 16000);
      }
    }
    return total;
  }, [selected, treeData]);

  const budgetPct = Math.min(100, Math.round((estimatedChars / MAX_CONTEXT_FILE_CHARS) * 100));

  const togglePath = (filePath: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(filePath)) {
        next.delete(filePath);
      } else if (next.size < MAX_SELECT_FILES) {
        next.add(filePath);
      }
      return next;
    });
  };

  const selectTopRecommended = () => {
    if (!treeData) return;
    setSelected(new Set(treeData.files.slice(0, 10).map((f) => f.path)));
  };

  const selectVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const f of filteredFiles) {
        if (next.size >= MAX_SELECT_FILES) break;
        next.add(f.path);
      }
      return next;
    });
  };

  const handleImportSelected = async (summarize = false) => {
    if (!treeData || selected.size === 0 || importing) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setImporting(true);
    setError(null);

    try {
      const paths = Array.from(selected);
      const res = await fetch('/api/github/files', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          owner: treeData.owner,
          repo: treeData.name,
          branch: treeData.branch,
          paths,
        }),
        signal: controller.signal,
      });
      const data = (await res.json()) as {
        repo?: string;
        files?: Array<{
          name: string;
          path: string;
          repo?: string;
          content: string;
          size: number;
          kind: 'code' | 'doc';
          truncated?: boolean;
        }>;
        skipped?: string[];
        error?: string;
      };

      if (!res.ok || !data.files || data.files.length === 0) {
        setError(data.error || 'Could not download the selected files.');
        return;
      }

      const attached: AttachedFile[] = data.files.map((f, idx) => ({
        id: `gh-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        path: f.path,
        repo: f.repo || treeData.repo,
        content: f.content,
        size: f.size,
        enabled: true,
        kind: f.kind,
        truncated: f.truncated,
      }));

      const suggestedPrompt = summarize
        ? `Summarize the architecture, key files, and main entry points of ${treeData.repo} (${treeData.branch}).`
        : undefined;

      onImport(data.repo || treeData.repo, attached, suggestedPrompt);
      setTreeData(null);
      setSelected(new Set());
      setUrl('');
      setBranch('');
      onClose();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError('Connection problem while downloading files. Please try again.');
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setImporting(false);
      }
    }
  };

  if (!open) return null;

  const isBusy = loadingTree || importing;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import GitHub repository"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={handleClose}
        aria-hidden="true"
      />

      <div
        className={`relative z-10 flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-sky-200/80 bg-white/98 shadow-2xl dark:border-sky-400/20 dark:bg-slate-900/98 sm:rounded-3xl ${
          treeData ? 'sm:max-w-2xl' : 'sm:max-w-md'
        }`}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-sky-200/70 px-5 py-3.5 dark:border-sky-400/15">
          <div className="flex min-w-0 items-center gap-2.5">
            {treeData && (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setTreeData(null);
                  setError(null);
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-sky-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Back to repository URL"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white">
              <GitBranch className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display truncate text-base font-bold text-slate-900 dark:text-white">
                {treeData ? treeData.repo : 'Import GitHub repo'}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {treeData
                  ? `${treeData.files.length} readable files · pick exactly what to send`
                  : 'Paste a repo, branch folder, or direct file link'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
            aria-label="Close GitHub importer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Step 1: Enter repository URL */}
        {!treeData ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchTree(url, branch);
            }}
            className="space-y-4 overflow-y-auto px-5 py-4 pb-safe"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="gh-repo-url"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                GitHub URL or owner/repo
              </label>
              <input
                ref={inputRef}
                id="gh-repo-url"
                type="text"
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="vercel/swr or https://github.com/owner/repo"
                className="min-h-[44px] w-full rounded-xl border border-sky-300/80 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400/30 dark:border-sky-400/25 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gh-repo-branch"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Branch (optional)
              </label>
              <input
                id="gh-repo-branch"
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="Auto-detects default branch"
                className="min-h-[42px] w-full rounded-xl border border-sky-200/90 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400/30 dark:border-sky-400/20 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {recentRepos.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Recent repositories
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {recentRepos.map((repoName) => (
                    <div
                      key={repoName}
                      className="inline-flex min-h-[32px] items-center rounded-lg border border-sky-200/90 bg-sky-50/70 pl-2.5 pr-1 text-xs text-slate-700 dark:border-sky-400/20 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setUrl(repoName);
                          void fetchTree(repoName);
                        }}
                        className="truncate pr-1 font-medium hover:text-sky-700 dark:hover:text-sky-300"
                      >
                        {repoName}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRecentRepos(removeRecentRepo(repoName));
                        }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                        aria-label={`Remove ${repoName} from recents`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!url.trim() || loadingTree}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {loadingTree ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Scanning repository…</span>
                </>
              ) : (
                <span>Browse files</span>
              )}
            </button>

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Supports repo roots, <code>/tree/branch/folder</code>, and single <code>/blob/...</code>{' '}
              links. Attached files automatically clear from the composer after you send.
            </p>
          </form>
        ) : (
          /* Step 2: Interactive file picker */
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Repo metadata & branch switcher */}
            <div className="shrink-0 space-y-2.5 border-b border-sky-200/60 bg-sky-50/45 px-5 py-3 dark:border-sky-400/15 dark:bg-slate-800/40">
              {treeData.description && (
                <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                  {treeData.description}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {treeData.stars > 0 && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Star className="h-3.5 w-3.5 text-amber-500" />
                      {formatStars(treeData.stars)}
                    </span>
                  )}
                  {treeData.language && <span>{treeData.language}</span>}
                  {treeData.subpath && (
                    <span className="text-sky-700 dark:text-sky-300">/{treeData.subpath}</span>
                  )}
                  {treeData.cached && <span className="text-emerald-600 dark:text-emerald-400">cached</span>}
                </div>

                {treeData.branches.length > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <span className="sr-only">Branch</span>
                    <GitBranch className="h-3.5 w-3.5 text-slate-400" />
                    <select
                      value={treeData.branch}
                      disabled={isBusy}
                      onChange={(e) => void fetchTree(treeData.repo, e.target.value)}
                      className="rounded-lg border border-sky-200/90 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-sky-500 focus:outline-none dark:border-sky-400/20 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {treeData.branches.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {/* Search & filter row */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by file or folder…"
                    className="h-9 w-full rounded-xl border border-sky-200/90 bg-white pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-sky-400/20 dark:bg-slate-900 dark:text-slate-100"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      aria-label="Clear filter"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(['all', 'recommended', 'code', 'doc'] as FileFilter[]).map((key) => {
                    const labels: Record<FileFilter, string> = {
                      all: 'All',
                      recommended: 'Top',
                      code: 'Code',
                      doc: 'Docs',
                    };
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilter(key)}
                        className={`h-8 shrink-0 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                          filter === key
                            ? 'bg-sky-600 text-white'
                            : 'bg-white text-slate-600 hover:bg-sky-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {labels[key]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bulk actions */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectTopRecommended}
                    className="font-semibold text-sky-700 hover:underline dark:text-sky-300"
                  >
                    Top 10
                  </button>
                  <button
                    type="button"
                    onClick={selectVisible}
                    className="font-semibold text-sky-700 hover:underline dark:text-sky-300"
                  >
                    Select shown
                  </button>
                  {selected.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelected(new Set())}
                      className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  {selected.size}/{MAX_SELECT_FILES} selected
                </span>
              </div>
            </div>

            {/* Scrollable file list */}
            <div className="sky-scroll min-h-[160px] flex-1 overflow-y-auto px-3 py-2">
              {loadingTree ? (
                <div className="flex h-40 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                  <span>Loading branch files…</span>
                </div>
              ) : filteredFiles.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No files match that filter.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {filteredFiles.map((file) => {
                    const isChecked = selected.has(file.path);
                    const slashIdx = file.path.lastIndexOf('/');
                    const dir = slashIdx >= 0 ? file.path.slice(0, slashIdx + 1) : '';
                    const base = slashIdx >= 0 ? file.path.slice(slashIdx + 1) : file.path;

                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => togglePath(file.path)}
                        className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors ${
                          isChecked
                            ? 'bg-sky-100/80 text-slate-900 dark:bg-sky-500/15 dark:text-white'
                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span
                          className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            isChecked
                              ? 'border-sky-600 bg-sky-600 text-white'
                              : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                          }`}
                        >
                          {isChecked && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        {file.kind === 'code' ? (
                          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        )}
                        <span className="min-w-0 flex-1 truncate text-xs">
                          {dir && (
                            <span className="text-slate-400 dark:text-slate-500">{dir}</span>
                          )}
                          <span className="font-medium">{base}</span>
                        </span>
                        {file.recommended && (
                          <span className="hidden shrink-0 rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 sm:inline">
                            key
                          </span>
                        )}
                        <span className="shrink-0 text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                          {formatFileSize(file.size)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer budget + import actions */}
            <div className="shrink-0 space-y-2.5 border-t border-sky-200/70 bg-white/95 px-5 py-3.5 pb-safe dark:border-sky-400/15 dark:bg-slate-900/95">
              {error && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                  {error}
                </p>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">
                    Context budget{' '}
                    <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                      ~{estimatedChars.toLocaleString()}
                    </span>{' '}
                    / {MAX_CONTEXT_FILE_CHARS.toLocaleString()} chars
                  </span>
                  {estimatedChars > MAX_CONTEXT_FILE_CHARS && (
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      Auto-trimmed on send
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      estimatedChars > MAX_CONTEXT_FILE_CHARS
                        ? 'bg-amber-500'
                        : 'bg-gradient-to-r from-sky-500 to-indigo-600'
                    }`}
                    style={{width: `${budgetPct}%`}}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleImportSelected(true)}
                  disabled={selected.size === 0 || isBusy}
                  className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-sky-300/90 bg-sky-50 px-3.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-sky-400/25 dark:bg-slate-800 dark:text-sky-200 dark:hover:bg-slate-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="whitespace-nowrap">Summarize</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleImportSelected(false)}
                  disabled={selected.size === 0 || isBusy}
                  className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Fetching {selected.size}…</span>
                    </>
                  ) : (
                    <span>
                      Attach {selected.size} {selected.size === 1 ? 'file' : 'files'}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
