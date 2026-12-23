import {
  ArrowDown,
  ArrowUp,
  Brain,
  Cloud,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  GitBranch,
  Loader2,
  Menu,
  Mic,
  MicOff,
  Moon,
  PanelLeft,
  Paperclip,
  Plus,
  SlidersHorizontal,
  Square,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {ChatMessage} from './components/ChatMessage';
import {CodePreviewPanel, type PreviewPayload} from './components/CodePreviewPanel';
import {GitHubImportModal} from './components/GitHubImportModal';
import {MemoryModal} from './components/MemoryModal';
import {Sidebar} from './components/Sidebar';
import {SlashCommandMenu} from './components/SlashCommandMenu';
import {ToolsSheet} from './components/ToolsSheet';
import {useOnlineStatus} from './hooks/usePWAInstall';
import {useReadAloud, useVoiceInput, VOICE_LANG_OPTIONS} from './hooks/useVoice';
import {
  MAX_CONTEXT_FILE_CHARS,
  PERSONAS,
  QUICK_PROMPTS,
  SLASH_COMMANDS,
  type AttachedFile,
  type ChatMessageItem,
  type ChatMode,
  type ChatStore,
  type ImageAttachment,
  type MemoryItem,
  type PersonaName,
  type ReplyVariant,
  type SlashCommand,
  type UserBranch,
} from './types/chat';
import {formatBytes, ingestFiles} from './utils/fileReader';
import {
  buildOutboundMessages,
  createSession,
  exportSessionMarkdown,
  formatTimestamp,
  loadStore,
  saveStore,
} from './utils/storage';

export default function App() {
  const [store, setStore] = useState<ChatStore>(() => loadStore());
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [keyActive, setKeyActive] = useState<boolean | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [githubOpen, setGithubOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [extractingMemory, setExtractingMemory] = useState(false);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [readingFiles, setReadingFiles] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [pendingImages, setPendingImages] = useState<ImageAttachment[]>([]);
  const [expandedRepos, setExpandedRepos] = useState<Record<string, boolean>>({});
  const [slashIndex, setSlashIndex] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const stickToBottomRef = useRef(true);

  const isOnline = useOnlineStatus();
  const activeSession = store.sessions[store.active] ?? store.sessions[store.order[0]];

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const handleVoiceText = useCallback((spoken: string) => {
    setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
    requestAnimationFrame(() => textareaRef.current?.focus());
  }, []);

  const voiceInput = useVoiceInput(handleVoiceText, showToast);
  const readAloud = useReadAloud(showToast);

  // Persist store on change.
  useEffect(() => {
    saveStore(store);
  }, [store]);

  // Sync Tailwind dark class on <html>.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', store.dark);
  }, [store.dark]);

  // Check server API key readiness once on load.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/chat')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {keyActive?: boolean} | null) => {
        if (!cancelled && data && typeof data.keyActive === 'boolean') {
          setKeyActive(data.keyActive);
        }
      })
      .catch(() => {
        // Leave keyActive as null if unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-resize composer textarea.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  // Clean up on unmount.
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({top: el.scrollHeight, behavior});
    stickToBottomRef.current = true;
    setShowScrollBottom(false);
  }, []);

  useEffect(() => {
    stickToBottomRef.current = true;
    scrollToBottom('auto');
  }, [store.active, scrollToBottom]);

  useEffect(() => {
    if (stickToBottomRef.current) {
      scrollToBottom('auto');
    }
  }, [activeSession.msgs, scrollToBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    stickToBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom && activeSession.msgs.length > 0);
  };

  // Document & repo attachment handlers
  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[] | null) => {
      if (!fileList || fileList.length === 0) return;
      setReadingFiles(true);
      try {
        const {files, images, skipped, errors} = await ingestFiles(fileList);
        if (images.length > 0) {
          setPendingImages((prev) => [...prev, ...images].slice(0, 4));
        }
        if (files.length > 0) {
          setStore((prev) => {
            const s = prev.sessions[prev.active];
            if (!s) return prev;
            const existingPaths = new Set(s.files.map((f) => f.path));
            const uniqueNew = files.filter((f) => !existingPaths.has(f.path));
            const merged = [...s.files, ...uniqueNew];
            return {
              ...prev,
              sessions: {
                ...prev.sessions,
                [s.id]: {...s, files: merged},
              },
            };
          });
        }

        const totalAdded = files.length + images.length;
        if (totalAdded > 0) {
          const parts: string[] = [];
          if (images.length > 0) {
            parts.push(`${images.length} ${images.length === 1 ? 'image' : 'images'}`);
          }
          if (files.length > 0) {
            parts.push(`${files.length} ${files.length === 1 ? 'file' : 'files'}`);
          }
          showToast(
            `Added ${parts.join(' & ')}${skipped > 0 ? ` (${skipped} skipped)` : ''}.`,
          );
        } else if (errors.length > 0) {
          showToast(errors[0]);
        } else {
          showToast('No supported images, PDFs, text, or code files found.');
        }
      } finally {
        setReadingFiles(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (folderInputRef.current) folderInputRef.current.value = '';
      }
    },
    [showToast],
  );

  const handleToggleFile = useCallback((fileId: string) => {
    setStore((prev) => {
      const s = prev.sessions[prev.active];
      if (!s) return prev;
      return {
        ...prev,
        sessions: {
          ...prev.sessions,
          [s.id]: {
            ...s,
            files: s.files.map((f) => (f.id === fileId ? {...f, enabled: !f.enabled} : f)),
          },
        },
      };
    });
  }, []);

  const handleRemoveFile = useCallback((fileId: string, sessionId?: string) => {
    setStore((prev) => {
      const targetId = sessionId ?? prev.active;
      const s = prev.sessions[targetId];
      if (!s) return prev;
      return {
        ...prev,
        sessions: {
          ...prev.sessions,
          [targetId]: {
            ...s,
            files: s.files.filter((f) => f.id !== fileId),
          },
        },
      };
    });
  }, []);

  const handleRemoveRepo = useCallback(
    (repoName: string, sessionId?: string) => {
      setStore((prev) => {
        const targetId = sessionId ?? prev.active;
        const s = prev.sessions[targetId];
        if (!s) return prev;
        return {
          ...prev,
          sessions: {
            ...prev.sessions,
            [targetId]: {
              ...s,
              files: s.files.filter((f) => f.repo !== repoName),
            },
          },
        };
      });
      setExpandedRepos((prev) => {
        if (!prev[repoName]) return prev;
        const next = {...prev};
        delete next[repoName];
        return next;
      });
      showToast(`Removed ${repoName} from selected.`);
    },
    [showToast],
  );

  const handleClearAllFiles = useCallback(
    (sessionId?: string) => {
      setStore((prev) => {
        const targetId = sessionId ?? prev.active;
        const s = prev.sessions[targetId];
        if (!s || s.files.length === 0) return prev;
        return {
          ...prev,
          sessions: {
            ...prev.sessions,
            [targetId]: {
              ...s,
              files: [],
            },
          },
        };
      });
      setExpandedRepos({});
      showToast('Cleared selected files.');
    },
    [showToast],
  );

  const handleGitHubImport = useCallback(
    (repoName: string, importedFiles: AttachedFile[], suggestedPrompt?: string) => {
      if (importedFiles.length === 0) return;
      setStore((prev) => {
        const s = prev.sessions[prev.active];
        if (!s) return prev;
        const nextFiles = [...s.files];
        for (const f of importedFiles) {
          const existingIdx = nextFiles.findIndex((item) => item.path === f.path);
          if (existingIdx >= 0) {
            nextFiles[existingIdx] = f;
          } else {
            nextFiles.push(f);
          }
        }
        return {
          ...prev,
          sessions: {
            ...prev.sessions,
            [s.id]: {...s, files: nextFiles},
          },
        };
      });
      if (suggestedPrompt) {
        setInput((prev) => (prev.trim() ? prev : suggestedPrompt));
        requestAnimationFrame(() => textareaRef.current?.focus());
      }
      showToast(
        `Attached ${importedFiles.length} ${importedFiles.length === 1 ? 'file' : 'files'} from ${repoName}.`,
      );
    },
    [showToast],
  );

  // Drag-and-drop listeners
  const handleDragEnter = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDraggingFiles(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDraggingFiles(false);
    if (e.dataTransfer.files?.length) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  // Session actions
  const handleNewSession = useCallback(() => {
    if (busy) abortRef.current?.abort();
    readAloud.stop();
    setStore((prev) => {
      const nextN = prev.n + 1;
      const nextSession = createSession(nextN);
      return {
        ...prev,
        n: nextN,
        active: nextSession.id,
        sessions: {...prev.sessions, [nextSession.id]: nextSession},
        order: [...prev.order, nextSession.id],
      };
    });
    textareaRef.current?.focus();
  }, [busy, readAloud]);

  const handleSelectSession = useCallback(
    (id: string) => {
      if (id === store.active) return;
      if (busy) abortRef.current?.abort();
      readAloud.stop();
      setStore((prev) => (prev.sessions[id] ? {...prev, active: id} : prev));
    },
    [busy, readAloud, store.active],
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      setStore((prev) => {
        if (!prev.sessions[id]) return prev;
        const nextSessions = {...prev.sessions};
        delete nextSessions[id];
        let nextOrder = prev.order.filter((item) => item !== id);
        let nextN = prev.n;
        if (nextOrder.length === 0) {
          nextN += 1;
          const fresh = createSession(nextN);
          nextSessions[fresh.id] = fresh;
          nextOrder = [fresh.id];
        }
        const nextActive = nextSessions[prev.active]
          ? prev.active
          : nextOrder[nextOrder.length - 1];
        return {
          ...prev,
          n: nextN,
          sessions: nextSessions,
          order: nextOrder,
          active: nextActive,
        };
      });
      showToast('Chat deleted.');
    },
    [showToast],
  );

  const handleRenameSession = useCallback(
    (title: string) => {
      const cleaned = title.trim().slice(0, 40);
      if (!cleaned) return;
      setStore((prev) => {
        const s = prev.sessions[prev.active];
        if (!s) return prev;
        return {
          ...prev,
          sessions: {...prev.sessions, [s.id]: {...s, title: cleaned, auto: false}},
        };
      });
      showToast('Chat renamed.');
    },
    [showToast],
  );

  const handleChangePersona = useCallback((persona: PersonaName) => {
    setStore((prev) => {
      const s = prev.sessions[prev.active];
      if (!s) return prev;
      const system = persona === 'Custom' ? s.custom || s.system : PERSONAS[persona];
      return {
        ...prev,
        sessions: {...prev.sessions, [s.id]: {...s, persona, system}},
      };
    });
  }, []);

  const handleChangeSystem = useCallback((system: string) => {
    setStore((prev) => {
      const s = prev.sessions[prev.active];
      if (!s) return prev;
      return {
        ...prev,
        sessions: {...prev.sessions, [s.id]: {...s, system, custom: system, persona: 'Custom'}},
      };
    });
  }, []);

  const handleClearMessages = useCallback(() => {
    if (busy) abortRef.current?.abort();
    readAloud.stop();
    setStore((prev) => {
      const s = prev.sessions[prev.active];
      if (!s) return prev;
      return {
        ...prev,
        sessions: {...prev.sessions, [s.id]: {...s, msgs: []}},
      };
    });
    showToast('Conversation cleared.');
  }, [busy, readAloud, showToast]);

  const handleExport = useCallback(() => {
    const exported = exportSessionMarkdown(activeSession);
    showToast(exported ? 'Exported as Markdown.' : 'Nothing to export yet.');
  }, [activeSession, showToast]);

  const handleToggleTheme = useCallback(() => {
    setStore((prev) => ({...prev, dark: !prev.dark}));
  }, []);

  const handleModeChange = useCallback((mode: ChatMode) => {
    setStore((prev) => ({...prev, mode}));
  }, []);

  // Persistent Memory actions
  const handleToggleMemoryEnabled = useCallback(() => {
    setStore((prev) => ({...prev, memoryEnabled: !prev.memoryEnabled}));
  }, []);

  const handleAddMemory = useCallback(
    (text: string) => {
      const item: MemoryItem = {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        created: formatTimestamp(),
      };
      setStore((prev) => ({...prev, memories: [item, ...prev.memories]}));
      showToast('Memory saved.');
    },
    [showToast],
  );

  const handleDeleteMemory = useCallback((id: string) => {
    setStore((prev) => ({
      ...prev,
      memories: prev.memories.filter((m) => m.id !== id),
    }));
  }, []);

  const handleClearAllMemories = useCallback(() => {
    setStore((prev) => ({...prev, memories: []}));
    showToast('All memories cleared.');
  }, [showToast]);

  const handleExtractMemory = useCallback(async () => {
    if (extractingMemory || activeSession.msgs.length === 0) return;
    setExtractingMemory(true);
    try {
      const res = await fetch('/api/memory/extract', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          messages: activeSession.msgs
            .filter((m) => !m.err && m.content)
            .map((m) => ({role: m.role, content: m.content})),
          existingMemories: store.memories.map((m) => m.text),
        }),
      });
      const data = (await res.json()) as {memories?: string[]; error?: string};
      if (!res.ok) {
        showToast(data.error || 'Could not scan memories.');
        return;
      }
      const found = Array.isArray(data.memories) ? data.memories : [];
      if (found.length === 0) {
        showToast('No new durable preferences found.');
        return;
      }
      const now = formatTimestamp();
      const items: MemoryItem[] = found.map((text, idx) => ({
        id: `m-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        created: now,
      }));
      setStore((prev) => ({...prev, memories: [...items, ...prev.memories]}));
      showToast(`Saved ${items.length} new ${items.length === 1 ? 'memory' : 'memories'}.`);
    } catch {
      showToast('Connection error while scanning memories.');
    } finally {
      setExtractingMemory(false);
    }
  }, [activeSession.msgs, extractingMemory, showToast, store.memories]);

  const applyQuickPrompt = useCallback((prefix: string) => {
    setInput((prev) => (prev.startsWith(prefix.trim()) ? prev : prefix + prev));
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }, []);

  const updateAssistantMessage = useCallback(
    (sessionId: string, messageIndex: number, updater: (msg: ChatMessageItem) => ChatMessageItem) => {
      setStore((prev) => {
        const s = prev.sessions[sessionId];
        if (!s || !s.msgs[messageIndex]) return prev;
        const nextMsgs = s.msgs.slice();
        nextMsgs[messageIndex] = updater(nextMsgs[messageIndex]);
        return {
          ...prev,
          sessions: {
            ...prev.sessions,
            [sessionId]: {...s, msgs: nextMsgs},
          },
        };
      });
    },
    [],
  );

  // Shared streaming helper used for both Send and Regenerate!
  const streamReply = useCallback(
    async (
      sessionId: string,
      assistantIndex: number,
      outbound: ReturnType<typeof buildOutboundMessages>,
      mode: ChatMode,
      priorVariants: ReplyVariant[] = [],
    ) => {
      setBusy(true);
      stickToBottomRef.current = true;
      const controller = new AbortController();
      abortRef.current = controller;

      let accContent = '';
      let accReasoning = '';
      let isErr = false;
      let replyModel = '';
      let replyFallback = false;
      let rafId = 0;

      const buildUpdatedMsg = (msg: ChatMessageItem, pending: boolean): ChatMessageItem => {
        const currentVariant: ReplyVariant = {
          content: accContent,
          reasoning: accReasoning || undefined,
          t: formatTimestamp(),
          err: isErr,
          model: replyModel || msg.model,
          fallback: replyFallback,
          mode,
        };
        const variants = pending ? priorVariants : [...priorVariants, currentVariant];
        return {
          ...msg,
          content: accContent,
          reasoning: accReasoning || undefined,
          think: accReasoning.length,
          err: isErr,
          pending,
          t: formatTimestamp(),
          model: replyModel || msg.model,
          fallback: replyFallback,
          mode,
          variants: variants.length > 0 ? variants : undefined,
          variantIndex: variants.length > 0 ? variants.length - 1 : undefined,
        };
      };

      const flushToState = () => {
        rafId = 0;
        updateAssistantMessage(sessionId, assistantIndex, (msg) => buildUpdatedMsg(msg, true));
      };

      const scheduleFlush = () => {
        if (!rafId) {
          rafId = requestAnimationFrame(flushToState);
        }
      };

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({messages: outbound, mode}),
          signal: controller.signal,
        });

        if (!res.ok) {
          let errMessage = `Server error (HTTP ${res.status}). Press Send to retry.`;
          try {
            const rawText = await res.text();
            if (rawText) {
              try {
                const data = JSON.parse(rawText) as {error?: string};
                if (data.error) {
                  errMessage = data.error;
                }
              } catch {
                const clean = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                if (res.status === 404 || res.status === 405) {
                  errMessage = `API route unavailable (HTTP ${res.status}). Redeploy the latest Vercel build and try again.`;
                } else if (res.status === 504) {
                  errMessage = 'The server timed out waiting for a reply. Try Fast mode or a shorter prompt.';
                } else if (clean && clean.length <= 180) {
                  errMessage = `Server error (HTTP ${res.status}): ${clean}`;
                } else {
                  errMessage = `Server error (HTTP ${res.status}). Check Vercel Function logs and make sure NVIDIA_API_KEY is set.`;
                }
              }
            }
          } catch {
            // Keep HTTP status fallback.
          }
          accContent = errMessage;
          isErr = true;
        } else if (res.body) {
          replyModel = res.headers.get('x-skybot-model') || '';
          replyFallback = res.headers.get('x-skybot-fallback') === 'true';

          if (replyModel) {
            setStore((prev) => ({...prev, last: replyModel, fb: replyFallback}));
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, {stream: true});
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              if (!line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;
              try {
                const parsed = JSON.parse(payload) as {
                  choices?: Array<{
                    delta?: {
                      content?: string;
                      reasoning_content?: string;
                      reasoning?: string;
                    };
                  }>;
                };
                const delta = parsed.choices?.[0]?.delta;
                if (!delta) continue;
                const reasoning = delta.reasoning_content || delta.reasoning || '';
                if (reasoning) accReasoning += reasoning;
                if (delta.content) accContent += delta.content;
              } catch {
                // Ignore malformed SSE lines.
              }
            }
            scheduleFlush();
          }

          if (!accContent) {
            accContent = 'Empty reply. Press Send to retry.';
            isErr = true;
          }
        }
      } catch (err) {
        const error = err as Error;
        if (error.name === 'AbortError') {
          if (!accContent) {
            accContent = 'Stopped.';
            isErr = true;
          }
        } else if (accContent) {
          accContent += '\n\n*Reply cut short. Press Send to continue.*';
        } else {
          accContent = 'Connection problem. Check your internet and press Send.';
          isErr = true;
        }
      } finally {
        if (rafId) cancelAnimationFrame(rafId);
        updateAssistantMessage(sessionId, assistantIndex, (msg) => buildUpdatedMsg(msg, false));
        abortRef.current = null;
        setBusy(false);
      }
    },
    [updateAssistantMessage],
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    const imagesToSend = pendingImages;
    const filesToSend = (activeSession.files || []).filter((f) => f.enabled);
    if ((!text && imagesToSend.length === 0 && filesToSend.length === 0) || busy) return;
    if (voiceInput.listening) voiceInput.stop();

    const effectiveText =
      text ||
      (imagesToSend.length > 0
        ? 'What is in this image?'
        : 'Analyze the attached files and summarize the key points.');
    const sessionId = activeSession.id;
    const outbound = buildOutboundMessages(
      activeSession,
      effectiveText,
      store.memories,
      store.memoryEnabled,
      undefined,
      imagesToSend,
      filesToSend,
    );
    const shouldAutoTitle = activeSession.auto && activeSession.msgs.length === 0;
    const firstRepo = filesToSend.find((f) => f.repo)?.repo;
    const autoTitleSource =
      text || imagesToSend[0]?.name || firstRepo || filesToSend[0]?.name || 'New chat';
    const autoTitle = autoTitleSource.slice(0, 36) + (autoTitleSource.length > 36 ? '…' : '');
    const userMessage: ChatMessageItem = {
      role: 'user',
      content: text,
      images: imagesToSend.length > 0 ? imagesToSend : undefined,
      attachments: filesToSend.length > 0 ? filesToSend : undefined,
      t: formatTimestamp(),
    };
    const assistantIndex = activeSession.msgs.length + 1;
    const pendingAssistant: ChatMessageItem = {
      role: 'assistant',
      content: '',
      reasoning: '',
      t: formatTimestamp(),
      pending: true,
      think: 0,
      mode: store.mode,
    };

    const sentFileIds = new Set(filesToSend.map((f) => f.id));
    setInput('');
    setPendingImages([]);
    setExpandedRepos({});
    setStore((prev) => {
      const s = prev.sessions[sessionId];
      if (!s) return prev;
      return {
        ...prev,
        sessions: {
          ...prev.sessions,
          [sessionId]: {
            ...s,
            title: shouldAutoTitle ? autoTitle : s.title,
            // Remove selected/sent files from the composer bar immediately after sending.
            files: sentFileIds.size > 0 ? s.files.filter((f) => !sentFileIds.has(f.id)) : s.files,
            msgs: [...s.msgs, userMessage, pendingAssistant],
          },
        },
      };
    });

    await streamReply(sessionId, assistantIndex, outbound, store.mode, []);
  }, [
    activeSession,
    busy,
    input,
    pendingImages,
    store.memories,
    store.memoryEnabled,
    store.mode,
    streamReply,
    voiceInput,
  ]);

  const handleRegenerate = useCallback(
    async (assistantIndex: number, modeOverride?: ChatMode) => {
      if (busy) return;
      const target = activeSession.msgs[assistantIndex];
      if (!target || target.role !== 'assistant') return;

      const mode = modeOverride ?? store.mode;
      const priorMessages = activeSession.msgs.slice(0, assistantIndex);
      const outbound = buildOutboundMessages(
        activeSession,
        null,
        store.memories,
        store.memoryEnabled,
        priorMessages,
      );

      const existingVariants: ReplyVariant[] =
        target.variants && target.variants.length > 0
          ? target.variants
          : [
              {
                content: target.content,
                reasoning: target.reasoning,
                t: target.t,
                err: target.err,
                model: target.model,
                fallback: target.fallback,
                mode: target.mode,
              },
            ];

      updateAssistantMessage(activeSession.id, assistantIndex, (msg) => ({
        ...msg,
        content: '',
        reasoning: '',
        think: 0,
        err: false,
        pending: true,
        mode,
        variants: existingVariants,
      }));

      await streamReply(activeSession.id, assistantIndex, outbound, mode, existingVariants);
    },
    [
      activeSession,
      busy,
      store.memories,
      store.memoryEnabled,
      store.mode,
      streamReply,
      updateAssistantMessage,
    ],
  );

  const handleSelectVariant = useCallback(
    (messageIndex: number, variantIndex: number) => {
      updateAssistantMessage(activeSession.id, messageIndex, (msg) => {
        if (!msg.variants || !msg.variants[variantIndex]) return msg;
        const v = msg.variants[variantIndex];
        return {
          ...msg,
          content: v.content,
          reasoning: v.reasoning,
          t: v.t,
          err: v.err,
          model: v.model,
          fallback: v.fallback,
          mode: v.mode,
          variantIndex,
        };
      });
    },
    [activeSession.id, updateAssistantMessage],
  );

  const handleEditUser = useCallback(
    async (userIndex: number, newContent: string) => {
      const trimmed = newContent.trim();
      if (busy || !trimmed) return;
      const target = activeSession.msgs[userIndex];
      if (!target || target.role !== 'user') return;

      readAloud.stop();
      const sessionId = activeSession.id;
      const currentTail = activeSession.msgs.slice(userIndex + 1);
      const existingBranches: UserBranch[] =
        target.branches && target.branches.length > 0
          ? target.branches.slice()
          : [
              {
                content: target.content,
                images: target.images,
                attachments: target.attachments,
                t: target.t,
                tail: currentTail,
              },
            ];
      const currentBranchIdx =
        typeof target.branchIndex === 'number' &&
        target.branchIndex >= 0 &&
        target.branchIndex < existingBranches.length
          ? target.branchIndex
          : existingBranches.length - 1;

      // Save the currently visible branch tail before creating the new branch.
      existingBranches[currentBranchIdx] = {
        content: target.content,
        images: target.images,
        attachments: target.attachments,
        t: target.t,
        tail: currentTail,
      };

      const newBranch: UserBranch = {
        content: trimmed,
        images: target.images,
        attachments: target.attachments,
        t: formatTimestamp(),
        tail: [],
      };
      const nextBranches = [...existingBranches, newBranch];
      const nextBranchIdx = nextBranches.length - 1;

      const updatedUserMsg: ChatMessageItem = {
        ...target,
        content: trimmed,
        t: newBranch.t,
        branches: nextBranches,
        branchIndex: nextBranchIdx,
      };
      const pendingAssistant: ChatMessageItem = {
        role: 'assistant',
        content: '',
        reasoning: '',
        t: formatTimestamp(),
        pending: true,
        think: 0,
        mode: store.mode,
      };

      const prefixWithUpdated = [...activeSession.msgs.slice(0, userIndex), updatedUserMsg];
      const outbound = buildOutboundMessages(
        activeSession,
        null,
        store.memories,
        store.memoryEnabled,
        prefixWithUpdated,
      );

      setStore((prev) => {
        const s = prev.sessions[sessionId];
        if (!s) return prev;
        return {
          ...prev,
          sessions: {
            ...prev.sessions,
            [sessionId]: {
              ...s,
              msgs: [...prefixWithUpdated, pendingAssistant],
            },
          },
        };
      });

      await streamReply(sessionId, userIndex + 1, outbound, store.mode, []);
    },
    [
      activeSession,
      busy,
      readAloud,
      store.memories,
      store.memoryEnabled,
      store.mode,
      streamReply,
    ],
  );

  const handleSelectBranch = useCallback(
    (userIndex: number, nextBranchIndex: number) => {
      if (busy) return;
      readAloud.stop();
      setStore((prev) => {
        const s = prev.sessions[prev.active];
        if (!s) return prev;
        const target = s.msgs[userIndex];
        if (!target || target.role !== 'user' || !target.branches?.length) return prev;
        if (nextBranchIndex < 0 || nextBranchIndex >= target.branches.length) return prev;

        const currentTail = s.msgs.slice(userIndex + 1);
        const currentBranchIdx =
          typeof target.branchIndex === 'number' &&
          target.branchIndex >= 0 &&
          target.branchIndex < target.branches.length
            ? target.branchIndex
            : target.branches.length - 1;
        if (currentBranchIdx === nextBranchIndex) return prev;

        const updatedBranches = target.branches.slice();
        updatedBranches[currentBranchIdx] = {
          content: target.content,
          images: target.images,
          attachments: target.attachments,
          t: target.t,
          tail: currentTail,
        };

        const chosen = updatedBranches[nextBranchIndex];
        const nextUserMsg: ChatMessageItem = {
          ...target,
          content: chosen.content,
          images: chosen.images,
          attachments: chosen.attachments,
          t: chosen.t,
          branches: updatedBranches,
          branchIndex: nextBranchIndex,
        };

        return {
          ...prev,
          sessions: {
            ...prev.sessions,
            [s.id]: {
              ...s,
              msgs: [...s.msgs.slice(0, userIndex), nextUserMsg, ...chosen.tail],
            },
          },
        };
      });
    },
    [busy, readAloud],
  );

  const handleTogglePin = useCallback((id: string) => {
    setStore((prev) => {
      const s = prev.sessions[id];
      if (!s) return prev;
      return {
        ...prev,
        sessions: {
          ...prev.sessions,
          [id]: {...s, pinned: !s.pinned},
        },
      };
    });
  }, []);

  const slashQuery =
    input.startsWith('/') && !input.includes(' ') && !input.includes('\n')
      ? input.slice(1).toLowerCase()
      : null;
  const matchingSlashCommands =
    slashQuery !== null
      ? SLASH_COMMANDS.filter(
          (c) =>
            c.command.slice(1).includes(slashQuery) || c.label.toLowerCase().includes(slashQuery),
        )
      : [];

  const applySlashCommand = useCallback((cmd: SlashCommand) => {
    setInput(cmd.prefix);
    setSlashIndex(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }, []);

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (matchingSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((idx) => (idx + 1) % matchingSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex(
          (idx) => (idx - 1 + matchingSlashCommands.length) % matchingSlashCommands.length,
        );
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault();
        const chosen = matchingSlashCommands[slashIndex] ?? matchingSlashCommands[0];
        if (chosen) applySlashCommand(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setInput('');
        return;
      }
    }

    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: fine)').matches
    ) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles = Array.from(e.clipboardData.files || []);
    if (pastedFiles.length > 0) {
      const hasImg = pastedFiles.some((f) => f.type.startsWith('image/'));
      if (hasImg) {
        e.preventDefault();
        void handleFilesSelected(pastedFiles);
      }
    }
  };

  const sessionFiles: AttachedFile[] = activeSession.files || [];
  const enabledFiles: AttachedFile[] = sessionFiles.filter((f) => f.enabled);
  const totalContextChars = enabledFiles.reduce((sum, f) => sum + f.content.length, 0);
  const repoFileGroups = new Map<string, AttachedFile[]>();
  const standalonePendingFiles: AttachedFile[] = [];
  for (const f of sessionFiles) {
    if (f.repo) {
      const list = repoFileGroups.get(f.repo) ?? [];
      list.push(f);
      repoFileGroups.set(f.repo, list);
    } else {
      standalonePendingFiles.push(f);
    }
  }

  return (
    <div
      className="flex h-dvh w-full overflow-hidden text-slate-900 dark:text-slate-100"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden file & folder pickers for document and repo reading */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.md,.mdx,.csv,.json,.js,.mjs,.ts,.tsx,.jsx,.py,.html,.css,.scss,.sql,.yaml,.yml,.xml,.sh,.java,.c,.cpp,.go,.rs,.rb,.php,.kt,.swift,.toml"
        className="hidden"
        onChange={(e) => void handleFilesSelected(e.target.files)}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => void handleFilesSelected(e.target.files)}
      />

      {/* Sidebar */}
      <Sidebar
        sessions={store.sessions}
        order={store.order}
        activeId={activeSession.id}
        dark={store.dark}
        keyActive={keyActive}
        lastModel={store.last}
        lastFallback={store.fb}
        memoryCount={store.memories.length}
        mobileOpen={mobileSidebarOpen}
        desktopOpen={desktopSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        onTogglePin={handleTogglePin}
        onToggleTheme={handleToggleTheme}
        onOpenTools={() => setToolsOpen(true)}
        onOpenMemory={() => setMemoryOpen(true)}
      />

      {/* Main chat column */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Top header (<= 56px mobile) */}
        <header className="pt-safe z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-sky-200/70 bg-white/75 px-3 backdrop-blur-xl dark:border-sky-400/15 dark:bg-slate-900/72 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-sky-100/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open conversations"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((open) => !open)}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-sky-100/80 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-300 dark:hover:bg-slate-800 lg:flex"
              aria-label={desktopSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setToolsOpen(true)}
              className="min-w-0 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-sky-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:hover:bg-slate-800/80"
              title="Edit persona or rename chat"
            >
              <div className="font-display truncate text-[15px] font-bold leading-tight text-slate-900 dark:text-white">
                {activeSession.title}
              </div>
              <div className="truncate text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                {activeSession.persona} · {store.mode === 'deep' ? 'Deep Think' : 'Fast'}
                {enabledFiles.length > 0 ? ` · ${enabledFiles.length} file${enabledFiles.length === 1 ? '' : 's'}` : ''}
              </div>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {activeSession.msgs.length > 0 && (
              <button
                type="button"
                onClick={handleExport}
                className="hidden h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-sky-100/80 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-200 dark:hover:bg-slate-800 sm:inline-flex"
                title="Export chat as Markdown"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span className="hidden whitespace-nowrap md:inline">Export</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMemoryOpen(true)}
              className={`flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-sky-100/80 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-200 dark:hover:bg-slate-800 sm:h-9 sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs sm:font-semibold ${
                desktopSidebarOpen ? 'lg:hidden' : ''
              }`}
              aria-label="Persistent memory"
            >
              <Brain className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span className="hidden whitespace-nowrap tabular-nums sm:inline">
                {store.memories.length > 0 ? `Mem (${store.memories.length})` : 'Memory'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setToolsOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-sky-100/80 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-200 dark:hover:bg-slate-800 sm:h-9 sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs sm:font-semibold"
              aria-label="Persona and chat tools"
            >
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
              <span className="hidden whitespace-nowrap sm:inline">Tools</span>
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              className={`flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-sky-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-200 dark:hover:bg-slate-800 ${
                desktopSidebarOpen ? 'lg:hidden' : ''
              }`}
              aria-label={store.dark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {store.dark ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-600" />
              )}
            </button>

            <button
              type="button"
              onClick={handleNewSession}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm shadow-indigo-500/25 transition-all hover:brightness-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 lg:hidden"
              aria-label="New chat"
            >
              <Plus className="h-5 w-5" strokeWidth={2.4} />
            </button>
          </div>
        </header>

        {/* Offline indicator banner */}
        {!isOnline && (
          <div className="flex items-center justify-center gap-2 border-b border-amber-300/70 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/60 dark:text-amber-200">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline mode — cached chats stay available locally</span>
          </div>
        )}

        {/* Scrollable chat feed */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="sky-scroll relative flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6"
        >
          {activeSession.msgs.length === 0 ? (
            <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-6 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg shadow-indigo-500/25">
                <Cloud className="h-8 w-8" strokeWidth={2} />
              </div>

              <h1 className="font-display text-balance text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                Hi, I&apos;m SkyBot
              </h1>
              <p className="mt-2 max-w-md text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                Ask questions, drop code or PDFs, preview live HTML/JS, or speak hands-free.
              </p>

              <div className="mt-7 grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-2 lg:grid-cols-3">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => applyQuickPrompt(chip.prefix)}
                    className="group flex min-h-[64px] flex-col justify-center rounded-2xl border border-sky-200/85 bg-white/85 px-4 py-3 text-left shadow-sm shadow-sky-900/5 transition-all hover:-translate-y-0.5 hover:border-sky-400 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/20 dark:bg-slate-800/75 dark:hover:border-sky-400/50 dark:hover:bg-slate-800"
                  >
                    <span className="font-display text-sm font-bold text-sky-700 group-hover:text-sky-600 dark:text-sky-300 dark:group-hover:text-sky-200">
                      {chip.label}
                    </span>
                    <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {chip.hint}
                    </span>
                  </button>
                ))}
              </div>

              {keyActive === false && (
                <p className="mt-6 text-xs font-medium text-rose-700 dark:text-rose-300">
                  API key is not set on the server yet. Add NVIDIA_API_KEY in Secrets to enable live
                  replies.
                </p>
              )}
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-4">
              {activeSession.msgs.map((msg, idx) => (
                <ChatMessage
                  key={`${activeSession.id}-${idx}`}
                  message={msg}
                  messageId={`${activeSession.id}-${idx}`}
                  isBusy={busy}
                  isSpeaking={readAloud.speakingId === `${activeSession.id}-${idx}`}
                  speechSupported={readAloud.supported}
                  onToggleSpeak={readAloud.toggleSpeak}
                  onRegenerate={
                    msg.role === 'assistant' ? (mode) => void handleRegenerate(idx, mode) : undefined
                  }
                  onSelectVariant={
                    msg.role === 'assistant' ? (vIdx) => handleSelectVariant(idx, vIdx) : undefined
                  }
                  onEditUser={
                    msg.role === 'user' ? (newText) => void handleEditUser(idx, newText) : undefined
                  }
                  onSelectBranch={
                    msg.role === 'user' ? (bIdx) => handleSelectBranch(idx, bIdx) : undefined
                  }
                  onPreviewCode={(payload) => setPreview(payload)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Scroll-to-bottom button */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="absolute right-4 bottom-[164px] z-20 flex h-10 w-10 items-center justify-center rounded-full border border-sky-200 bg-white/95 text-sky-700 shadow-lg transition-all hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/30 dark:bg-slate-800/95 dark:text-sky-300 sm:right-6"
            aria-label="Scroll to latest message"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}

        {/* Composer dock */}
        <div className="pb-safe shrink-0 px-3 pt-2 sm:px-6 sm:pb-4">
          <div className="mx-auto w-full max-w-3xl">
            {/* Attached files & repo context rail */}
            {(sessionFiles.length > 0 || readingFiles) && (
              <div className="mb-2 space-y-1.5">
                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
                  {readingFiles && (
                    <div className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl border border-sky-300/70 bg-white/90 px-2.5 text-xs font-medium text-sky-700 dark:border-sky-400/25 dark:bg-slate-800 dark:text-sky-300">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Reading files…</span>
                    </div>
                  )}

                  {Array.from(repoFileGroups.entries()).map(([repoName, repoFiles]) => {
                    const isExpanded = Boolean(expandedRepos[repoName]);
                    const activeCount = repoFiles.filter((f) => f.enabled).length;
                    return (
                      <div
                        key={`repo-${repoName}`}
                        className="inline-flex min-h-[34px] shrink-0 items-center rounded-xl border border-sky-300/90 bg-white/95 pl-2.5 pr-1 text-xs text-slate-800 shadow-xs dark:border-sky-400/30 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRepos((prev) => ({...prev, [repoName]: !prev[repoName]}))
                          }
                          className="flex min-w-0 items-center gap-1.5 pr-1 text-left"
                          title="Click to show or hide individual repo files"
                        >
                          <GitBranch className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                          <span className="max-w-[160px] truncate font-semibold">{repoName}</span>
                          <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {activeCount}/{repoFiles.length}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleRemoveRepo(repoName, activeSession.id);
                          }}
                          className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-600 active:bg-rose-200 dark:text-slate-400 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                          aria-label={`Remove all files from ${repoName}`}
                          title={`Remove ${repoName}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        {isExpanded && (
                          <span className="sr-only">Expanded</span>
                        )}
                      </div>
                    );
                  })}

                  {standalonePendingFiles.map((file) => (
                    <div
                      key={file.id}
                      className={`inline-flex min-h-[34px] max-w-[240px] shrink-0 items-center gap-1 rounded-xl border pl-2.5 pr-1 text-xs transition-colors ${
                        file.enabled
                          ? 'border-sky-300/90 bg-white/95 text-slate-800 dark:border-sky-400/30 dark:bg-slate-800 dark:text-slate-100'
                          : 'border-slate-200 bg-slate-100/80 text-slate-400 line-through dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-500'
                      }`}
                      title={`${file.path} · ${formatBytes(file.size)}${file.truncated ? ' (trimmed)' : ''} — click name to toggle`}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleFile(file.id)}
                        className="flex min-w-0 items-center gap-1.5 pr-0.5 text-left"
                      >
                        {file.kind === 'code' ? (
                          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        )}
                        <span className="truncate font-medium">{file.path}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleRemoveFile(file.id, activeSession.id);
                        }}
                        className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-600 active:bg-rose-200 dark:text-slate-400 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                        aria-label={`Remove ${file.name}`}
                        title={`Remove ${file.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}

                  {enabledFiles.length > 0 && (
                    <span className="shrink-0 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {Math.min(totalContextChars, MAX_CONTEXT_FILE_CHARS).toLocaleString()} chars
                      {totalContextChars > MAX_CONTEXT_FILE_CHARS ? ' (capped)' : ''}
                    </span>
                  )}

                  {sessionFiles.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleClearAllFiles(activeSession.id);
                      }}
                      className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {/* Expanded individual files for any toggled GitHub repo chip */}
                {Array.from(repoFileGroups.entries())
                  .filter(([repoName]) => expandedRepos[repoName])
                  .map(([repoName, repoFiles]) => (
                    <div
                      key={`expanded-${repoName}`}
                      className="flex flex-wrap gap-1.5 rounded-xl border border-sky-200/80 bg-white/80 p-2 dark:border-sky-400/20 dark:bg-slate-900/70"
                    >
                      {repoFiles.map((file) => (
                        <div
                          key={file.id}
                          className={`inline-flex min-h-[28px] max-w-full items-center gap-1 rounded-lg border pl-2 pr-0.5 text-[11px] transition-colors ${
                            file.enabled
                              ? 'border-sky-200 bg-sky-50/70 text-slate-800 dark:border-sky-400/25 dark:bg-slate-800 dark:text-slate-100'
                              : 'border-slate-200 bg-slate-100/80 text-slate-400 line-through dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-500'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleFile(file.id)}
                            className="flex min-w-0 items-center gap-1 text-left"
                            title="Click to toggle for this message"
                          >
                            {file.kind === 'code' ? (
                              <FileCode2 className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" />
                            ) : (
                              <FileText className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-400" />
                            )}
                            <span className="max-w-[200px] truncate font-mono">
                              {file.path.includes('/')
                                ? file.path.slice(file.path.indexOf('/') + 1)
                                : file.path}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleRemoveFile(file.id, activeSession.id);
                            }}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-rose-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                            aria-label={`Remove ${file.name}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
              </div>
            )}

            {/* Quick-prompt rail when conversation is active */}
            {activeSession.msgs.length > 0 && (
              <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto pb-0.5">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => applyQuickPrompt(chip.prefix)}
                    className="min-h-[32px] shrink-0 whitespace-nowrap rounded-full border border-sky-300/80 bg-white/85 px-3 text-xs font-semibold text-sky-800 transition-colors hover:border-sky-500 hover:bg-sky-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-sky-400/25 dark:bg-slate-800/85 dark:text-sky-300 dark:hover:border-sky-400 dark:hover:bg-sky-500 dark:hover:text-white"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}

            {/* Slash command popover */}
            {matchingSlashCommands.length > 0 && (
              <SlashCommandMenu
                commands={matchingSlashCommands}
                activeIndex={Math.min(slashIndex, matchingSlashCommands.length - 1)}
                onSelect={applySlashCommand}
              />
            )}

            {/* Composer surface */}
            <div className="rounded-2xl border border-sky-300/80 bg-white/92 p-2 shadow-lg shadow-sky-900/8 backdrop-blur-xl transition-colors focus-within:border-sky-500 focus-within:ring-4 focus-within:ring-sky-400/18 dark:border-sky-400/25 dark:bg-slate-900/92 dark:shadow-black/30 dark:focus-within:border-sky-400">
              {pendingImages.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2 px-1.5 pt-1">
                  {pendingImages.map((img) => (
                    <div
                      key={img.id}
                      className="group relative h-16 w-16 overflow-hidden rounded-xl border border-sky-200 bg-slate-100 dark:border-sky-400/25 dark:bg-slate-800"
                    >
                      <img
                        src={img.dataUrl}
                        alt={img.name}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setPendingImages((prev) => prev.filter((item) => item.id !== img.id));
                        }}
                        className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/80 text-white hover:bg-rose-600"
                        aria-label={`Remove ${img.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {voiceInput.listening && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-1.5">
                  <span className="text-xs font-medium text-sky-700 dark:text-sky-300">
                    Listening… {voiceInput.interim ? `"${voiceInput.interim}"` : 'speak now'}
                  </span>
                  <div className="flex items-center gap-1">
                    {VOICE_LANG_OPTIONS.map((opt) => (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => voiceInput.setLang(opt.code)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          voiceInput.lang === opt.code
                            ? 'bg-sky-600 text-white'
                            : 'bg-sky-100 text-sky-800 hover:bg-sky-200 dark:bg-slate-800 dark:text-sky-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {voiceInput.error && !voiceInput.listening && (
                <div className="mx-1 mb-1.5 flex items-start justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                  <span>{voiceInput.error}</span>
                  <button
                    type="button"
                    onClick={voiceInput.clearError}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-amber-700 hover:bg-amber-200/70 dark:text-amber-300 dark:hover:bg-amber-900/60"
                    aria-label="Dismiss voice message"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                onPaste={handleTextareaPaste}
                placeholder="Message SkyBot, paste/attach pictures, files, or a repo…"
                aria-label="Message SkyBot"
                className="sky-scroll max-h-40 min-h-[44px] w-full resize-none bg-transparent px-2.5 py-2 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
              />

              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1">
                {/* Left toolbar: Fast/Deep toggle + attachment & mic icons */}
                <div className="flex items-center gap-1.5">
                  <div
                    className="inline-flex rounded-xl border border-sky-200/90 bg-sky-50/90 p-0.5 dark:border-sky-400/20 dark:bg-slate-800/90"
                    role="group"
                    aria-label="Reply mode"
                  >
                    <button
                      type="button"
                      onClick={() => handleModeChange('fast')}
                      className={`min-h-[34px] whitespace-nowrap rounded-[10px] px-2.5 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:px-3 ${
                        store.mode === 'fast'
                          ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      Fast
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeChange('deep')}
                      className={`min-h-[34px] whitespace-nowrap rounded-[10px] px-2.5 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:px-3 ${
                        store.mode === 'deep'
                          ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      Deep
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={readingFiles}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-sky-100 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                    title="Attach PDF, doc, or code files"
                    aria-label="Attach files"
                  >
                    <Paperclip className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    disabled={readingFiles}
                    className="hidden h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-sky-100 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-300 sm:flex"
                    title="Attach a repo folder"
                    aria-label="Attach repository folder"
                  >
                    <FolderOpen className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setGithubOpen(true)}
                    disabled={readingFiles}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-sky-100 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                    title="Import public GitHub repo"
                    aria-label="Import GitHub repository"
                  >
                    <GitBranch className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void voiceInput.toggle()}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      voiceInput.listening
                        ? 'bg-rose-500 text-white shadow-sm'
                        : !voiceInput.supported
                          ? 'text-slate-400 hover:bg-sky-100 dark:text-slate-500 dark:hover:bg-slate-800'
                          : 'text-slate-600 hover:bg-sky-100 hover:text-sky-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-300'
                    }`}
                    title={
                      voiceInput.listening
                        ? 'Stop dictation'
                        : voiceInput.supported
                          ? 'Voice input'
                          : 'Voice input unavailable in this browser'
                    }
                    aria-label={voiceInput.listening ? 'Stop voice input' : 'Start voice input'}
                  >
                    {voiceInput.listening ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Primary Send / Stop button */}
                {busy ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex min-h-[40px] min-w-[80px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 px-4 text-sm font-bold text-white shadow-sm transition-all hover:brightness-105 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    aria-label="Stop generating"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span className="whitespace-nowrap">Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={
                      !input.trim() && pendingImages.length === 0 && enabledFiles.length === 0
                    }
                    className="inline-flex min-h-[40px] min-w-[80px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 text-sm font-bold text-white shadow-sm shadow-indigo-500/25 transition-all hover:brightness-105 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    aria-label="Send message"
                  >
                    <span className="whitespace-nowrap">Send</span>
                    <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
                  </button>
                )}
              </div>
            </div>

            <p className="mt-1.5 hidden text-center text-[11px] text-slate-500 dark:text-slate-400 sm:block">
              Fast = SkyBot v1 · Deep = SkyBot v1 Deep with live reasoning · Drop files or HTML/JS
              code to preview
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Code Preview side pane (desktop) / sheet (mobile) */}
      <CodePreviewPanel preview={preview} onClose={() => setPreview(null)} />

      {/* Drag & drop overlay */}
      {draggingFiles && (
        <div className="pointer-events-none fixed inset-0 z-[65] flex items-center justify-center bg-sky-500/15 backdrop-blur-xs">
          <div className="rounded-3xl border-2 border-dashed border-sky-500 bg-white/95 px-8 py-6 text-center shadow-2xl dark:bg-slate-900/95">
            <Paperclip className="mx-auto mb-2 h-8 w-8 text-sky-600 dark:text-sky-400" />
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Drop images, documents, or code files
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Supports PNG, JPG, WEBP, GIF, PDF, Markdown, TXT, CSV, and source code
            </p>
          </div>
        </div>
      )}

      {/* Persona & chat tools sheet */}
      <ToolsSheet
        open={toolsOpen}
        session={activeSession}
        keyActive={keyActive}
        lastModel={store.last}
        lastFallback={store.fb}
        onClose={() => setToolsOpen(false)}
        onChangePersona={handleChangePersona}
        onChangeSystem={handleChangeSystem}
        onRename={handleRenameSession}
        onExport={handleExport}
        onClear={handleClearMessages}
        onDelete={() => handleDeleteSession(activeSession.id)}
      />

      {/* Persistent Memory panel */}
      <MemoryModal
        open={memoryOpen}
        memories={store.memories}
        memoryEnabled={store.memoryEnabled}
        canExtract={activeSession.msgs.length > 0}
        extracting={extractingMemory}
        onClose={() => setMemoryOpen(false)}
        onToggleEnabled={handleToggleMemoryEnabled}
        onAddMemory={handleAddMemory}
        onDeleteMemory={handleDeleteMemory}
        onClearAll={handleClearAllMemories}
        onExtractFromChat={() => void handleExtractMemory()}
      />

      {/* GitHub Repository Importer */}
      <GitHubImportModal
        open={githubOpen}
        onClose={() => setGithubOpen(false)}
        onImport={handleGitHubImport}
      />

      {/* Toast notification */}
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xl transition-all duration-200 dark:bg-sky-500 dark:text-slate-950 ${
          toast ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
        }`}
      >
        {toast}
      </div>
    </div>
  );
}
