import type {AttachedFile, ImageAttachment} from '../types/chat';

const IGNORED_DIRS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  '.next/',
  '__pycache__/',
  '.venv/',
  'venv/',
  'coverage/',
  '.cache/',
];

const IGNORED_FILES = new Set([
  'package-lock.json',
  'bun.lock',
  'bun.lockb',
  'yarn.lock',
  'pnpm-lock.yaml',
  '.DS_Store',
]);

const CODE_EXTENSIONS = new Set([
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'java', 'c', 'cpp', 'cc', 'h', 'hpp',
  'go', 'rs', 'rb', 'php', 'kt', 'swift', 'cs', 'scala', 'sh', 'bash', 'zsh', 'sql',
  'html', 'htm', 'css', 'scss', 'sass', 'less', 'vue', 'svelte', 'astro', 'json',
  'yaml', 'yml', 'toml', 'xml', 'ini', 'graphql', 'gql', 'proto', 'dockerfile',
]);

const DOC_EXTENSIONS = new Set(['txt', 'md', 'mdx', 'csv', 'tsv', 'log', 'rst', 'tex']);
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const SPECIAL_FILENAMES = new Set([
  'dockerfile',
  'makefile',
  'readme',
  'license',
  '.env.example',
  '.gitignore',
]);

const MAX_SINGLE_TEXT_CHARS = 24000;
const MAX_REPO_FILES = 20;
const MAX_IMAGES_PER_TURN = 4;
const MAX_IMAGE_DIM = 1280;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getRelativePath(file: File): string {
  const rel = (file as File & {webkitRelativePath?: string}).webkitRelativePath;
  return (rel && rel.trim()) || file.name;
}

function isIgnoredPath(path: string, name: string): boolean {
  const normalized = path.replace(/\\/g, '/').toLowerCase();
  if (IGNORED_DIRS.some((dir) => normalized.includes(`/${dir}`) || normalized.startsWith(dir))) {
    return true;
  }
  return IGNORED_FILES.has(name);
}

export function isImageFile(file: File): boolean {
  if (IMAGE_MIMES.has(file.type.toLowerCase())) return true;
  const lower = file.name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot === -1) return false;
  return IMAGE_EXTENSIONS.has(lower.slice(dot + 1));
}

function classifyFile(name: string, file?: File): 'image' | 'code' | 'doc' | 'pdf' | null {
  if (file && isImageFile(file)) return 'image';
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (SPECIAL_FILENAMES.has(lower)) return 'code';
  const dot = lower.lastIndexOf('.');
  if (dot === -1) return null;
  const ext = lower.slice(dot + 1);
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (CODE_EXTENSIONS.has(ext)) return 'code';
  if (DOC_EXTENSIONS.has(ext)) return 'doc';
  return null;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

export async function processImageFile(file: File): Promise<ImageAttachment> {
  const originalDataUrl = await fileToBase64(file);
  const mime = IMAGE_MIMES.has(file.type.toLowerCase())
    ? file.type.toLowerCase()
    : file.name.toLowerCase().endsWith('.png')
      ? 'image/png'
      : file.name.toLowerCase().endsWith('.webp')
        ? 'image/webp'
        : file.name.toLowerCase().endsWith('.gif')
          ? 'image/gif'
          : 'image/jpeg';

  // Resize large photos via canvas so payloads stay snappy & under server limits.
  let finalDataUrl = originalDataUrl;
  let finalMime = mime;
  if (mime !== 'image/gif') {
    try {
      const img = await loadHtmlImage(originalDataUrl);
      const maxEdge = Math.max(img.width, img.height);
      if (maxEdge > MAX_IMAGE_DIM || file.size > 900 * 1024) {
        const scale = Math.min(1, MAX_IMAGE_DIM / maxEdge);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          finalMime = mime === 'image/png' && file.size < 1.5 * 1024 * 1024 ? 'image/png' : 'image/jpeg';
          finalDataUrl = canvas.toDataURL(finalMime, 0.85);
        }
      }
    } catch {
      // Keep original data URL if canvas resize fails.
    }
  }

  return {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: file.name || 'image.png',
    mimeType: finalMime,
    dataUrl: finalDataUrl,
    size: file.size,
  };
}

export interface FileIngestResult {
  files: AttachedFile[];
  images: ImageAttachment[];
  skipped: number;
  errors: string[];
}

export async function ingestFiles(fileList: FileList | File[]): Promise<FileIngestResult> {
  const all = Array.from(fileList);
  const results: AttachedFile[] = [];
  const images: ImageAttachment[] = [];
  const errors: string[] = [];
  let skipped = 0;

  for (const file of all) {
    const path = getRelativePath(file);
    if (isIgnoredPath(path, file.name)) {
      skipped += 1;
      continue;
    }

    const kind = classifyFile(file.name, file);
    if (!kind) {
      skipped += 1;
      continue;
    }

    if (kind === 'image') {
      if (images.length >= MAX_IMAGES_PER_TURN) {
        skipped += 1;
        continue;
      }
      if (file.size > 15 * 1024 * 1024) {
        errors.push(`${file.name} is larger than 15 MB.`);
        continue;
      }
      try {
        const processed = await processImageFile(file);
        images.push(processed);
      } catch {
        errors.push(`Could not read image ${file.name}.`);
      }
      continue;
    }

    if (results.length >= MAX_REPO_FILES) {
      skipped += 1;
      continue;
    }

    if (kind === 'pdf') {
      if (file.size > 6 * 1024 * 1024) {
        errors.push(`${file.name} is larger than 6 MB.`);
        continue;
      }
      try {
        const dataBase64 = await fileToBase64(file);
        const res = await fetch('/api/extract-pdf', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({name: file.name, dataBase64}),
        });
        const data = (await res.json()) as {
          text?: string;
          pages?: number;
          truncated?: boolean;
          error?: string;
        };
        if (!res.ok || !data.text) {
          errors.push(data.error || `Could not read ${file.name}.`);
          continue;
        }
        results.push({
          id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          path,
          content: data.text,
          size: file.size,
          enabled: true,
          kind: 'pdf',
          pages: data.pages,
          truncated: data.truncated,
        });
      } catch {
        errors.push(`Failed to process ${file.name}.`);
      }
      continue;
    }

    // Text / code file
    if (file.size > 1024 * 1024) {
      errors.push(`${file.name} is larger than 1 MB.`);
      continue;
    }
    try {
      const raw = await file.text();
      if (raw.slice(0, 512).includes('\u0000')) {
        skipped += 1;
        continue;
      }
      const truncated = raw.length > MAX_SINGLE_TEXT_CHARS;
      results.push({
        id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        path,
        content: truncated ? raw.slice(0, MAX_SINGLE_TEXT_CHARS) : raw,
        size: file.size,
        enabled: true,
        kind,
        truncated,
      });
    } catch {
      errors.push(`Could not read ${file.name}.`);
    }
  }

  return {files: results, images, skipped, errors};
}
