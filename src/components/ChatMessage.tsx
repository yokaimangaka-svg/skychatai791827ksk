import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cloud,
  Copy,
  FileCode2,
  FileText,
  GitBranch,
  Loader2,
  Pencil,
  RefreshCw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {useState} from 'react';
import type {ChatMessageItem, ChatMode} from '../types/chat';
import type {PreviewPayload} from './CodePreviewPanel';
import {MarkdownMessage} from './MarkdownMessage';

interface ChatMessageProps {
  message: ChatMessageItem;
  messageId: string;
  isBusy: boolean;
  isSpeaking: boolean;
  speechSupported: boolean;
  onToggleSpeak?: (id: string, text: string) => void;
  onRegenerate?: (mode?: ChatMode) => void;
  onSelectVariant?: (variantIndex: number) => void;
  onEditUser?: (newContent: string) => void;
  onSelectBranch?: (branchIndex: number) => void;
  onPreviewCode?: (payload: PreviewPayload) => void;
}

export function ChatMessage({
  message,
  messageId,
  isBusy,
  isSpeaking,
  speechSupported,
  onToggleSpeak,
  onRegenerate,
  onSelectVariant,
  onEditUser,
  onSelectBranch,
  onPreviewCode,
}: ChatMessageProps) {
  const [copied, setCopied] = useState(false);
  const [reasoningOpen, setReasoningOpen] = useState(false);
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = async () => {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  if (isUser) {
    const hasImages = Boolean(message.images && message.images.length > 0);
    const sentFiles = message.attachments ?? [];
    const hasAttachments = sentFiles.length > 0;
    const branchCount = message.branches?.length || 0;
    const activeBranchIdx = branchCount > 0 ? (message.branchIndex ?? branchCount - 1) : 0;

    // Group GitHub files by repo for clean display.
    const repoGroups = new Map<string, typeof sentFiles>();
    const standaloneFiles: typeof sentFiles = [];
    for (const f of sentFiles) {
      if (f.repo) {
        const list = repoGroups.get(f.repo) ?? [];
        list.push(f);
        repoGroups.set(f.repo, list);
      } else {
        standaloneFiles.push(f);
      }
    }

    const handleSaveEdit = () => {
      const cleaned = editDraft.trim();
      if ((!cleaned && !hasImages && !hasAttachments) || !onEditUser) return;
      setEditing(false);
      onEditUser(cleaned);
    };

    return (
      <div className="group flex flex-col items-end">
        <div
          className={`rounded-[20px] rounded-br-[6px] px-4 py-3 text-[15px] shadow-sm sm:max-w-[78%] ${
            editing
              ? 'w-full max-w-[94%] border border-sky-300 bg-white text-slate-900 dark:border-sky-400/40 dark:bg-slate-800 dark:text-slate-100'
              : 'max-w-[88%] bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-indigo-500/20'
          }`}
        >
          {hasImages && message.images && (
            <div
              className={`mb-2 grid gap-2 ${
                message.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
              }`}
            >
              {message.images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setZoomSrc(img.dataUrl)}
                  className="overflow-hidden rounded-xl border border-white/25 bg-black/10 text-left transition-transform hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  aria-label={`View ${img.name}`}
                >
                  <img
                    src={img.dataUrl}
                    alt={img.name}
                    className="max-h-60 w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {hasAttachments && !editing && (
            <div className="mb-2 space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                {Array.from(repoGroups.entries()).map(([repoName, repoFiles]) => (
                  <button
                    key={repoName}
                    type="button"
                    onClick={() => setAttachmentsOpen((open) => !open)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white/18 px-2 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/28"
                    title="Click to show or hide imported files"
                  >
                    <GitBranch className="h-3 w-3 shrink-0" />
                    <span className="max-w-[180px] truncate">{repoName}</span>
                    <span className="opacity-80">· {repoFiles.length}</span>
                  </button>
                ))}
                {standaloneFiles.map((file) => (
                  <span
                    key={file.id}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/18 px-2 py-1 text-[11px] font-medium text-white"
                    title={file.path}
                  >
                    {file.kind === 'code' ? (
                      <FileCode2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <FileText className="h-3 w-3 shrink-0" />
                    )}
                    <span className="max-w-[160px] truncate">{file.name}</span>
                  </span>
                ))}
              </div>
              {attachmentsOpen && repoGroups.size > 0 && (
                <div className="flex flex-wrap gap-1 rounded-lg bg-black/15 p-1.5">
                  {Array.from(repoGroups.values())
                    .flat()
                    .map((file) => (
                      <span
                        key={file.id}
                        className="inline-flex items-center gap-1 rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white/95"
                        title={file.path}
                      >
                        <span className="max-w-[200px] truncate">
                          {file.path.includes('/') ? file.path.slice(file.path.indexOf('/') + 1) : file.path}
                        </span>
                      </span>
                    ))}
                </div>
              )}
            </div>
          )}

          {editing ? (
            <div className="space-y-2">
              <textarea
                rows={3}
                autoFocus
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditing(false);
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleSaveEdit();
                  }
                }}
                aria-label="Edit message"
                className="w-full resize-y rounded-xl border border-sky-200 bg-sky-50/40 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-sky-400/25 dark:bg-slate-900/60 dark:text-slate-100"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setEditDraft(message.content);
                  }}
                  className="min-h-[34px] rounded-lg px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={!editDraft.trim() && !hasImages && !hasAttachments}
                  className="min-h-[34px] rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 px-3.5 text-xs font-semibold text-white hover:brightness-105 disabled:opacity-45"
                >
                  Save & branch
                </button>
              </div>
            </div>
          ) : (
            message.content && <MarkdownMessage content={message.content} isUser />
          )}
        </div>

        <div className="mt-1.5 flex items-center gap-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">
          {branchCount > 1 && onSelectBranch && (
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-sky-200/80 bg-white/85 px-1 py-0.5 text-slate-700 dark:border-sky-400/20 dark:bg-slate-800 dark:text-slate-200">
              <button
                type="button"
                onClick={() => onSelectBranch(Math.max(0, activeBranchIdx - 1))}
                disabled={activeBranchIdx === 0 || isBusy}
                className="flex h-5 w-5 items-center justify-center rounded hover:bg-sky-100 disabled:opacity-35 dark:hover:bg-slate-700"
                aria-label="Previous branch"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <span className="px-1 font-mono text-[10.5px] font-semibold tabular-nums">
                {activeBranchIdx + 1}/{branchCount}
              </span>
              <button
                type="button"
                onClick={() => onSelectBranch(Math.min(branchCount - 1, activeBranchIdx + 1))}
                disabled={activeBranchIdx === branchCount - 1 || isBusy}
                className="flex h-5 w-5 items-center justify-center rounded hover:bg-sky-100 disabled:opacity-35 dark:hover:bg-slate-700"
                aria-label="Next branch"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          )}

          {onEditUser && !editing && !isBusy && (
            <button
              type="button"
              onClick={() => {
                setEditDraft(message.content);
                setEditing(true);
              }}
              className="inline-flex min-h-[24px] items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-sky-100/80 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-300 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
              aria-label="Edit message"
              title="Edit and create a new branch"
            >
              <Pencil className="h-3 w-3" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          )}

          {message.t && <span className="tabular-nums">{message.t}</span>}
        </div>

        {zoomSrc && (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
            onClick={() => setZoomSrc(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Image preview"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomSrc(null);
              }}
              className="fixed top-4 right-4 z-[85] flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm transition-colors hover:bg-white/25"
              aria-label="Close image preview"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={zoomSrc}
              alt="Enlarged attachment"
              className="max-h-[90vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </div>
    );
  }

  const hasReasoning = Boolean(message.reasoning && message.reasoning.trim().length > 0);
  const reasoningCount = message.reasoning?.length || message.think || 0;
  const variantCount = message.variants?.length || 0;
  const activeVariantIdx =
    variantCount > 0 ? (message.variantIndex ?? variantCount - 1) : 0;

  return (
    <div className="group flex items-start gap-2.5 sm:gap-3">
      <div
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm shadow-sky-500/25"
        aria-hidden="true"
      >
        <Cloud className="h-4 w-4" strokeWidth={2.2} />
      </div>

      <div className="min-w-0 flex-1">
        <div
          className={`max-w-[94%] rounded-[20px] rounded-tl-[6px] border px-4 py-3 sm:max-w-[88%] ${
            message.err
              ? 'border-rose-300/80 bg-rose-50/90 text-rose-900 dark:border-rose-500/35 dark:bg-rose-950/40 dark:text-rose-100'
              : 'border-sky-200/80 bg-white/92 text-slate-900 shadow-sm shadow-sky-900/5 dark:border-sky-400/20 dark:bg-slate-800/90 dark:text-slate-100 dark:shadow-none'
          }`}
        >
          {/* Live Reasoning Viewer (collapsible) */}
          {(hasReasoning || (message.pending && reasoningCount > 0)) && (
            <div className="mb-2.5 overflow-hidden rounded-xl border border-sky-200/80 bg-sky-50/75 dark:border-sky-400/20 dark:bg-slate-900/65">
              <button
                type="button"
                onClick={() => setReasoningOpen((v) => !v)}
                className="flex min-h-[34px] w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-sky-300 dark:hover:bg-slate-800/80"
                aria-expanded={reasoningOpen}
              >
                <span className="flex items-center gap-2">
                  {message.pending && !message.content && (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-600 dark:text-sky-400" />
                  )}
                  <span className="tabular-nums">
                    {message.pending && !message.content
                      ? `Thinking deeply… (${reasoningCount.toLocaleString()} chars)`
                      : `Thought process (${reasoningCount.toLocaleString()} chars)`}
                  </span>
                </span>
                {reasoningOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>
              {reasoningOpen && message.reasoning && (
                <div className="sky-scroll max-h-60 overflow-y-auto border-t border-sky-200/70 px-3 py-2.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-slate-600 dark:border-sky-400/15 dark:text-slate-300">
                  {message.reasoning}
                </div>
              )}
            </div>
          )}

          {message.content ? (
            <MarkdownMessage content={message.content} onPreviewCode={onPreviewCode} />
          ) : message.pending ? (
            reasoningCount === 0 ? (
              <div className="flex items-center gap-2.5 py-0.5 text-sm text-slate-600 dark:text-slate-300">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-500 dark:text-sky-400" />
                <span>SkyBot is replying…</span>
              </div>
            ) : (
              <div className="py-0.5 text-xs text-slate-500 dark:text-slate-400">
                Preparing final answer…
              </div>
            )
          ) : null}
        </div>

        {/* Footer metadata & actions */}
        {!message.pending && (message.content || message.t || message.model) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">
            {/* Version switcher when regenerated variants exist */}
            {variantCount > 1 && onSelectVariant && (
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-sky-200/80 bg-white/85 px-1 py-0.5 text-slate-700 dark:border-sky-400/20 dark:bg-slate-800 dark:text-slate-200">
                <button
                  type="button"
                  onClick={() => onSelectVariant(Math.max(0, activeVariantIdx - 1))}
                  disabled={activeVariantIdx === 0 || isBusy}
                  className="flex h-5 w-5 items-center justify-center rounded hover:bg-sky-100 disabled:opacity-35 dark:hover:bg-slate-700"
                  aria-label="Previous reply version"
                >
                  <ChevronLeft className="h-3 w-3" />
                </button>
                <span className="px-1 font-mono text-[10.5px] font-semibold tabular-nums">
                  {activeVariantIdx + 1}/{variantCount}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectVariant(Math.min(variantCount - 1, activeVariantIdx + 1))}
                  disabled={activeVariantIdx === variantCount - 1 || isBusy}
                  className="flex h-5 w-5 items-center justify-center rounded hover:bg-sky-100 disabled:opacity-35 dark:hover:bg-slate-700"
                  aria-label="Next reply version"
                >
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            )}

            {message.t && <span className="tabular-nums">{message.t}</span>}
            {message.model && (
              <>
                {message.t && <span aria-hidden="true">·</span>}
                <span>
                  {message.model}
                  {message.fallback ? ' (fallback)' : ''}
                </span>
              </>
            )}

            {/* Action buttons */}
            <div className="inline-flex items-center gap-0.5">
              {message.content && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-[26px] items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-sky-100/80 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                  aria-label="Copy reply"
                  title="Copy reply"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span className="hidden sm:inline">Copy</span>
                    </>
                  )}
                </button>
              )}

              {speechSupported && message.content && onToggleSpeak && (
                <button
                  type="button"
                  onClick={() => onToggleSpeak(messageId, message.content)}
                  className={`inline-flex min-h-[26px] items-center gap-1 rounded-md px-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    isSpeaking
                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/25 dark:text-sky-200'
                      : 'text-slate-500 hover:bg-sky-100/80 hover:text-sky-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-300'
                  }`}
                  aria-label={isSpeaking ? 'Stop reading aloud' : 'Read reply aloud'}
                  title={isSpeaking ? 'Stop reading' : 'Read aloud'}
                >
                  {isSpeaking ? (
                    <>
                      <Square className="h-2.5 w-2.5 fill-current" />
                      <span>Stop</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3 w-3" />
                      <span className="hidden sm:inline">Listen</span>
                    </>
                  )}
                </button>
              )}

              {onRegenerate && !isBusy && (
                <button
                  type="button"
                  onClick={() => onRegenerate()}
                  className="inline-flex min-h-[26px] items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-sky-100/80 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                  aria-label="Regenerate reply"
                  title="Regenerate reply"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span className="hidden sm:inline">Regenerate</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
