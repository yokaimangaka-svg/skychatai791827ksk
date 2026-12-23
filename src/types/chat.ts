export type ChatRole = 'user' | 'assistant';

export type ChatMode = 'fast' | 'deep';

export type PersonaName =
  | 'Balanced'
  | 'SkyBot Warm & Sharp'
  | 'Coding Mentor'
  | 'Study Buddy'
  | 'Custom';

export interface ReplyVariant {
  content: string;
  reasoning?: string;
  t?: string;
  err?: boolean;
  model?: string;
  fallback?: boolean;
  mode?: ChatMode;
}

export interface ImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  size: number;
}

export interface UserBranch {
  content: string;
  images?: ImageAttachment[];
  attachments?: AttachedFile[];
  t?: string;
  tail: ChatMessageItem[];
}

export interface ChatMessageItem {
  role: ChatRole;
  content: string;
  images?: ImageAttachment[];
  attachments?: AttachedFile[];
  reasoning?: string;
  t?: string;
  pending?: boolean;
  think?: number;
  err?: boolean;
  model?: string;
  fallback?: boolean;
  mode?: ChatMode;
  variants?: ReplyVariant[];
  variantIndex?: number;
  branches?: UserBranch[];
  branchIndex?: number;
}

export interface AttachedFile {
  id: string;
  name: string;
  path: string;
  content: string;
  size: number;
  enabled: boolean;
  kind: 'code' | 'doc' | 'pdf';
  repo?: string;
  pages?: number;
  truncated?: boolean;
}

export interface MemoryItem {
  id: string;
  text: string;
  created: string;
}

export interface ChatSession {
  id: string;
  title: string;
  auto: boolean;
  pinned?: boolean;
  persona: PersonaName;
  system: string;
  custom: string;
  msgs: ChatMessageItem[];
  files: AttachedFile[];
  created: string;
}

export interface ChatStore {
  active: string;
  sessions: Record<string, ChatSession>;
  order: string[];
  n: number;
  dark: boolean;
  mode: ChatMode;
  last: string;
  fb: boolean;
  memories: MemoryItem[];
  memoryEnabled: boolean;
}

export interface QuickPrompt {
  id: string;
  label: string;
  hint: string;
  prefix: string;
}

export const PERSONAS: Record<PersonaName, string> = {
  Balanced: 'You are SkyChat AI, a helpful, precise and friendly assistant. Be clear and concise.',
  'SkyBot Warm & Sharp':
    "You are SkyBot, a warm, witty, sharp companion. Be honest, get to the point, and match the user's language (Hinglish too). Use emoji sparingly.",
  'Coding Mentor':
    'You are a patient senior engineer. Explain the why, show minimal code in fenced blocks, and point out bugs and edge cases.',
  'Study Buddy':
    'You are a cheerful study buddy. Teach in small steps with analogies, then ask one quick question to check understanding.',
  Custom: '',
};

export const PERSONA_KEYS = Object.keys(PERSONAS) as PersonaName[];

export const QUICK_PROMPTS: QuickPrompt[] = [
  {
    id: 'fix-code',
    label: 'Fix code',
    hint: 'Debug & explain a snippet',
    prefix: 'Fix the bug in this code and explain it:\n\n',
  },
  {
    id: 'summarize',
    label: 'Summarize',
    hint: 'Distill into 5 crisp bullets',
    prefix: 'Summarize this in 5 crisp bullets:\n\n',
  },
  {
    id: 'hinglish',
    label: 'Hinglish',
    hint: 'Rewrite naturally in Hinglish',
    prefix: 'Rewrite this in smooth, natural Hinglish:\n\n',
  },
  {
    id: 'eli12',
    label: 'ELI12',
    hint: 'Explain simply with an analogy',
    prefix: "Explain this like I'm 12 with an analogy:\n\n",
  },
  {
    id: 'ideas',
    label: 'Ideas',
    hint: 'Brainstorm 10 fresh directions',
    prefix: 'Give me 10 creative ideas for:\n\n',
  },
];

export interface SlashCommand {
  command: string;
  label: string;
  hint: string;
  prefix: string;
}

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    command: '/review',
    label: 'Code Review',
    hint: 'Find bugs, edge cases, and fixes',
    prefix: 'Review this code for bugs, security issues, edge cases, and improvements:\n\n',
  },
  {
    command: '/fix',
    label: 'Fix Code',
    hint: 'Debug and explain the fix',
    prefix: 'Fix the bug in this code and explain what went wrong:\n\n',
  },
  {
    command: '/summarize',
    label: 'Summarize',
    hint: '5 crisp key takeaways',
    prefix: 'Summarize this in 5 crisp bullet points:\n\n',
  },
  {
    command: '/eli12',
    label: 'Explain Simply',
    hint: 'Analogy + easy steps',
    prefix: "Explain this like I'm 12 using a clear analogy:\n\n",
  },
  {
    command: '/hinglish',
    label: 'Hinglish',
    hint: 'Rewrite naturally in Hinglish',
    prefix: 'Explain or rewrite this in smooth, natural Hinglish:\n\n',
  },
  {
    command: '/diagram',
    label: 'Mermaid Diagram',
    hint: 'Draw a flowchart or architecture',
    prefix: 'Create a clear Mermaid diagram explaining:\n\n',
  },
  {
    command: '/math',
    label: 'Step-by-step Math',
    hint: 'Solve with LaTeX equations',
    prefix: 'Solve this step by step using clear LaTeX equations:\n\n',
  },
  {
    command: '/table',
    label: 'Compare Table',
    hint: 'Structured side-by-side comparison',
    prefix: 'Compare these in a clean Markdown table with pros, cons, and a recommendation:\n\n',
  },
];

export const STORAGE_KEY = 'skychat:v1';
export const MAX_OUTBOUND_MESSAGES = 24;
export const MAX_CONTEXT_FILE_CHARS = 32000;
