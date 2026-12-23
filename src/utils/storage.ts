import {
  MAX_CONTEXT_FILE_CHARS,
  MAX_OUTBOUND_MESSAGES,
  PERSONAS,
  STORAGE_KEY,
  type AttachedFile,
  type ChatMessageItem,
  type ChatSession,
  type ChatStore,
  type MemoryItem,
  type PersonaName,
} from '../types/chat';

export function formatTimestamp(): string {
  return new Date().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function createSession(n: number): ChatSession {
  return {
    id: `s${n}`,
    title: `Chat ${n}`,
    auto: true,
    persona: 'Balanced',
    system: PERSONAS.Balanced,
    custom: '',
    msgs: [],
    files: [],
    created: new Date().toLocaleString(),
  };
}

function isPersonaName(value: unknown): value is PersonaName {
  return typeof value === 'string' && value in PERSONAS;
}

export function loadStore(): ChatStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChatStore>;
      if (parsed && parsed.sessions && Array.isArray(parsed.order) && parsed.order.length > 0) {
        const validOrder = parsed.order.filter((id) => Boolean(parsed.sessions?.[id]));
        if (validOrder.length > 0) {
          const sessions: Record<string, ChatSession> = {};
          for (const id of validOrder) {
            const s = parsed.sessions[id];
            const persona: PersonaName = isPersonaName(s.persona) ? s.persona : 'Balanced';
            const msgs: ChatMessageItem[] = Array.isArray(s.msgs)
              ? s.msgs.map((m) => {
                  if (m.pending) {
                    return {
                      ...m,
                      pending: false,
                      content: m.content || 'Reply interrupted.',
                      err: !m.content ? true : m.err,
                    };
                  }
                  return m;
                })
              : [];
            const files: AttachedFile[] = Array.isArray(s.files)
              ? s.files.filter(
                  (f): f is AttachedFile =>
                    Boolean(f && typeof f.id === 'string' && typeof f.content === 'string'),
                )
              : [];

            sessions[id] = {
              id: s.id || id,
              title: typeof s.title === 'string' && s.title.trim() ? s.title : id,
              auto: typeof s.auto === 'boolean' ? s.auto : false,
              pinned: Boolean(s.pinned),
              persona,
              system: typeof s.system === 'string' ? s.system : PERSONAS[persona],
              custom: typeof s.custom === 'string' ? s.custom : '',
              msgs,
              files,
              created: typeof s.created === 'string' ? s.created : new Date().toLocaleString(),
            };
          }

          const active =
            parsed.active && sessions[parsed.active] ? parsed.active : validOrder[validOrder.length - 1];

          const memories: MemoryItem[] = Array.isArray(parsed.memories)
            ? parsed.memories.filter(
                (m): m is MemoryItem =>
                  Boolean(m && typeof m.id === 'string' && typeof m.text === 'string' && m.text.trim()),
              )
            : [];

          return {
            active,
            sessions,
            order: validOrder,
            n: typeof parsed.n === 'number' && parsed.n >= validOrder.length ? parsed.n : validOrder.length,
            dark: Boolean(parsed.dark),
            mode: parsed.mode === 'deep' ? 'deep' : 'fast',
            last: typeof parsed.last === 'string' ? parsed.last : '',
            fb: Boolean(parsed.fb),
            memories,
            memoryEnabled: parsed.memoryEnabled !== false,
          };
        }
      }
    }
  } catch {
    // Fallback to fresh store when storage is unavailable or corrupted.
  }

  const first = createSession(1);
  return {
    active: first.id,
    sessions: {[first.id]: first},
    order: [first.id],
    n: 1,
    dark: false,
    mode: 'fast',
    last: '',
    fb: false,
    memories: [],
    memoryEnabled: true,
  };
}

export function saveStore(store: ChatStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Gracefully skip oversized file caches if quota is reached.
    try {
        const slimSessions: Record<string, ChatSession> = {};
        for (const id of store.order) {
          const s = store.sessions[id];
          if (!s) continue;
          slimSessions[id] = {
            ...s,
            msgs: s.msgs.map((m) => {
              if (s.id === store.active) return m;
              return {
                ...m,
                images: m.images && m.images.length > 0 ? undefined : m.images,
                attachments: m.attachments
                  ? m.attachments.map((f) => ({
                      ...f,
                      content: f.content.slice(0, 4000),
                      truncated: f.truncated || f.content.length > 4000,
                    }))
                  : m.attachments,
              };
            }),
            files: s.files.map((f) => ({
              ...f,
              content: f.content.slice(0, 8000),
              truncated: f.truncated || f.content.length > 8000,
            })),
          };
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify({...store, sessions: slimSessions}));
    } catch {
      // Ignore persistent quota failures.
    }
  }
}

export type OutboundContentPart =
  | {type: 'text'; text: string}
  | {type: 'image_url'; image_url: {url: string}};

export interface OutboundMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | OutboundContentPart[];
}

export function buildSystemContext(
  session: ChatSession,
  memories: MemoryItem[],
  memoryEnabled: boolean,
  extraFiles: AttachedFile[] = [],
): string {
  const parts: string[] = [(session.system || '').trim() || PERSONAS.Balanced];

  if (memoryEnabled && memories.length > 0) {
    const memLines = memories.slice(0, 30).map((m) => `- ${m.text}`);
    parts.push(
      `Persistent user memory (apply subtly when relevant, do not repeat back verbatim unless asked):\n${memLines.join('\n')}`,
    );
  }

  const seenPaths = new Set<string>();
  const contextFiles: AttachedFile[] = [];
  for (const f of extraFiles) {
    if (!f || !f.content || seenPaths.has(f.path)) continue;
    seenPaths.add(f.path);
    contextFiles.push(f);
  }
  for (const f of session.files) {
    if (!f.enabled || !f.content || seenPaths.has(f.path)) continue;
    seenPaths.add(f.path);
    contextFiles.push(f);
  }

  if (contextFiles.length > 0) {
    let budget = MAX_CONTEXT_FILE_CHARS;
    const blocks: string[] = [];
    for (const file of contextFiles) {
      if (budget <= 200) break;
      const snippet = file.content.slice(0, budget);
      const cut = file.content.length > budget || file.truncated;
      blocks.push(
        `### File: ${file.path}${file.pages ? ` (${file.pages} pages)` : ''}\n\`\`\`\n${snippet}${cut ? '\n... [truncated]' : ''}\n\`\`\``,
      );
      budget -= snippet.length;
    }
    if (blocks.length > 0) {
      parts.push(
        `Attached documents and repository files for reference:\n\n${blocks.join('\n\n')}`,
      );
    }
  }

  return parts.join('\n\n');
}

function toOutboundMessage(
  role: 'user' | 'assistant',
  text: string,
  images?: ChatMessageItem['images'],
  includeImageBytes = true,
): OutboundMessage {
  if (role === 'user' && images && images.length > 0) {
    if (!includeImageBytes) {
      const names = images.map((img) => img.name).join(', ');
      return {
        role,
        content: `${text ? `${text}\n` : ''}[Previously attached image: ${names}]`,
      };
    }
    const parts: OutboundContentPart[] = [
      {type: 'text', text: text || 'What is in this image?'},
      ...images.map((img) => ({
        type: 'image_url' as const,
        image_url: {url: img.dataUrl},
      })),
    ];
    return {role, content: parts};
  }
  return {role, content: text};
}

export function buildOutboundMessages(
  session: ChatSession,
  newText: string | null,
  memories: MemoryItem[],
  memoryEnabled: boolean,
  baseMessages?: ChatMessageItem[],
  newImages?: ChatMessageItem['images'],
  newAttachments?: AttachedFile[],
): OutboundMessage[] {
  const source = baseMessages ?? session.msgs;
  const filtered = source.filter(
    (m) =>
      !m.err &&
      (Boolean(m.content) || Boolean(m.images?.length) || Boolean(m.attachments?.length)),
  );
  const lastUserIdx =
    newText !== null
      ? -1
      : filtered.reduce((acc, m, idx) => (m.role === 'user' ? idx : acc), -1);

  const history: OutboundMessage[] = filtered.map((m, idx) =>
    toOutboundMessage(m.role, m.content, m.images, idx === lastUserIdx),
  );

  const combined =
    newText !== null ? [...history, toOutboundMessage('user', newText, newImages, true)] : history;

  const trimmed = combined.slice(-MAX_OUTBOUND_MESSAGES);
  while (trimmed.length > 0 && trimmed[0].role !== 'user') {
    trimmed.shift();
  }

  // Gather attachments from the current send first, then recent user turns (newest first).
  const collectedAttachments: AttachedFile[] = [...(newAttachments ?? [])];
  for (let i = source.length - 1; i >= 0; i -= 1) {
    const msg = source[i];
    if (msg.role === 'user' && msg.attachments && msg.attachments.length > 0) {
      collectedAttachments.push(...msg.attachments);
    }
  }

  return [
    {
      role: 'system',
      content: buildSystemContext(session, memories, memoryEnabled, collectedAttachments),
    },
    ...trimmed,
  ];
}

export function exportSessionMarkdown(session: ChatSession): boolean {
  if (!session.msgs.length) return false;

  const lines: string[] = [
    `# ${session.title}`,
    '',
    `- **Persona:** ${session.persona}`,
    `- **Created:** ${session.created}`,
    `- **Exported:** ${new Date().toLocaleString()}`,
    '',
    `> **System prompt:** ${session.system}`,
    '',
  ];

  if (session.files.length > 0) {
    lines.push(`- **Attached files:** ${session.files.map((f) => f.path).join(', ')}`, '');
  }

  lines.push('---', '');

  for (const m of session.msgs) {
    const speaker = m.role === 'user' ? 'You' : 'SkyBot';
    const meta = m.t ? ` · ${m.t}` : '';
    lines.push(`### ${speaker}${meta}`, '');
    if (m.reasoning) {
      lines.push('<details><summary>Reasoning</summary>', '', m.reasoning, '', '</details>', '');
    }
    lines.push(m.content, '');
  }

  lines.push('---', '*Open in any Markdown viewer, then Print and Save as PDF.*');

  const blob = new Blob([lines.join('\n')], {type: 'text/markdown;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const slug =
    session.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'chat';

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${slug}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
