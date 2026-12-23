import express, {type Request, type Response} from 'express';

const BASE_URL = 'https://integrate.api.nvidia.com/v1';
const LIGHT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const ULTRA_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

const MODEL_NAMES: Record<string, string> = {
  [LIGHT_MODEL]: 'SkyBot v1',
  [ULTRA_MODEL]: 'SkyBot v1 Deep',
};

const ALLOWED_ROLES = new Set(['system', 'user', 'assistant']);

interface ModeConfig {
  think: boolean;
  temperature: number;
  topP: number | null;
  maxTokens: number;
  chain: string[];
}

const MODE_CONFIG: Record<'fast' | 'deep', ModeConfig> = {
  fast: {
    think: false,
    temperature: 0.7,
    topP: null,
    maxTokens: 1024,
    chain: [LIGHT_MODEL, ULTRA_MODEL],
  },
  deep: {
    think: true,
    temperature: 0.6,
    topP: 0.95,
    maxTokens: 4096,
    chain: [ULTRA_MODEL, LIGHT_MODEL],
  },
};

function describeStatus(status: number): string {
  if (status === 429) return 'rate limit';
  if (status === 404 || status === 410) return 'model retired';
  if (status === 400) return 'request rejected';
  if (status >= 500) return 'server busy';
  return 'unexpected error';
}

function getApiKey(): string {
  return (process.env.NVIDIA_API_KEY || '').trim();
}

const FALLBACK_VISION_MODELS = [
  'nvidia/nemotron-3.5-super-vl-120b-a12b-nvfp4',
  'nvidia/nemotron-nano-12b-v2-vl',
  'nvidia/llama-3.1-nemotron-nano-vl-8b-v1',
  'meta/llama-3.2-11b-vision-instruct',
  'meta/llama-3.2-90b-vision-instruct',
  'google/gemma-3-27b-it',
  'google/gemma-3-12b-it',
];

const VISION_MODEL_REGEX = /(?:^|\/)(?:.*(?:nemotron.*vl|qwen.*vl|qwen4|vision|pixtral|llava|neva|internvl|kosmos|glm-.*v|kimi-k2\.5|omni|multimodal)|google\/gemma-[34]-|microsoft\/phi-.*vision)/i;
const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

let cachedVisionModels: {models: string[]; fetchedAt: number} | null = null;

function scoreVisionModel(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('embed') || lower.includes('rerank') || lower.includes('guard')) return -100;
  if (lower.includes('nemotron') && lower.includes('vl')) return 100;
  if (lower.includes('qwen') && (lower.includes('vl') || lower.includes('qwen4'))) return 92;
  if (lower.includes('gemma-4')) return 90;
  if (lower.includes('gemma-3-27b')) return 85;
  if (lower.includes('llama-3.2-90b-vision')) return 82;
  if (lower.includes('llama-3.2-11b-vision')) return 80;
  if (lower.includes('pixtral')) return 75;
  if (lower.includes('gemma-3-12b')) return 70;
  if (lower.includes('kimi-k2.5') || lower.includes('glm-') || lower.includes('omni')) return 68;
  if (lower.includes('phi-') && lower.includes('vision')) return 65;
  if (lower.includes('vision') || lower.includes('-vl')) return 50;
  return 10;
}

function getModelLabel(id: string): string {
  if (MODEL_NAMES[id]) return MODEL_NAMES[id];
  const short = id.split('/').pop() || id;
  if (/vl|vision|gemma-[34]|pixtral|omni|qwen4/i.test(short)) {
    return `SkyBot Vision (${short})`;
  }
  return short;
}

const RETIRED_VISION_IDS = new Set([
  'google/gemma-3-12b-it',
  'google/gemma-3-4b-it',
  'meta/llama-3.2-11b-vision-instruct',
]);

async function getVisionModels(key: string): Promise<string[]> {
  if (cachedVisionModels && Date.now() - cachedVisionModels.fetchedAt < 30 * 60 * 1000) {
    return cachedVisionModels.models;
  }
  try {
    const r = await fetch(`${BASE_URL}/models`, {
      headers: {Authorization: `Bearer ${key}`},
    });
    if (r.ok) {
      const data = (await r.json()) as {data?: Array<{id?: string}>};
      const discovered = (data.data || [])
        .map((m) => String(m.id || ''))
        .filter((id) => id && VISION_MODEL_REGEX.test(id) && !RETIRED_VISION_IDS.has(id))
        .map((id) => ({id, score: scoreVisionModel(id)}))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.id)
        .slice(0, 2);
      if (discovered.length > 0) {
        cachedVisionModels = {models: discovered, fetchedAt: Date.now()};
        return discovered;
      }
    }
  } catch {
    // Fallback below if /models query fails.
  }
  return FALLBACK_VISION_MODELS.filter((id) => !RETIRED_VISION_IDS.has(id)).slice(0, 2);
}


export function createApiApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use((req, _res, next) => {
    const rawUrl = req.originalUrl || req.url || '';
    const qIdx = rawUrl.indexOf('?');
    const pathOnly = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
    const queryStr = qIdx >= 0 ? rawUrl.slice(qIdx + 1) : '';
    const params = new URLSearchParams(queryStr);
    const rewrittenPath = params.get('__path');
    if (rewrittenPath && (pathOnly === '/api/index' || pathOnly === '/api/index.ts' || pathOnly === '/')) {
      const safeSub = rewrittenPath.replace(/^\/+/, '').replace(/\.\./g, '');
      params.delete('__path');
      const restQuery = params.toString();
      req.url = `/api/${safeSub}${restQuery ? `?${restQuery}` : ''}`;
    } else if (rawUrl && !req.url.startsWith('/api/')) {
      req.url = rawUrl;
    }
    next();
  });
  app.use((req, res, next) => {
    // Handle Vercel runtimes that pre-parse JSON bodies before passing req to Express.
    if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      next();
      return;
    }
    const reqPath = (req.originalUrl || req.url || req.path).split('?')[0];
    if (reqPath === '/api/chat' || reqPath === '/api/extract-pdf') {
      express.json({limit: '12mb'})(req, res, next);
      return;
    }
    express.json({limit: '512kb'})(req, res, next);
  });

  // Health/key readiness endpoint — never exposes the secret value.
  app.get('/api/chat', (_req: Request, res: Response) => {
    res.status(200).json({keyActive: Boolean(getApiKey())});
  });

  // Returns discovered vision model IDs available on the configured key.
  app.get('/api/models/vision', async (_req: Request, res: Response) => {
    const key = getApiKey();
    if (!key) {
      res.status(200).json({models: []});
      return;
    }
    const models = await getVisionModels(key);
    res.status(200).json({models});
  });

  // Public GitHub repository explorer & importer — strictly allows github.com / api.github.com / raw.githubusercontent.com.
  const GH_IGNORE_DIR_RE =
    /(?:^|\/)(?:node_modules|\.git|dist|build|\.next|__pycache__|\.venv|venv|coverage|\.cache|vendor|target|\.turbo|\.svelte-kit|\.nuxt|out)\//i;
  const GH_IGNORE_FILES = new Set([
    'package-lock.json',
    'bun.lock',
    'bun.lockb',
    'yarn.lock',
    'pnpm-lock.yaml',
    'composer.lock',
    'cargo.lock',
    'poetry.lock',
    'pipfile.lock',
    '.DS_Store',
    'thumbs.db',
  ]);
  const GH_ALLOWED_EXT =
    /\.(?:md|mdx|txt|json|js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|c|cpp|h|hpp|cs|rb|php|kt|swift|sql|html|htm|css|scss|sass|less|yaml|yml|toml|ini|env\.example|sh|bash|zsh|vue|svelte|astro|graphql|gql|prisma|proto|dockerfile)$/i;
  const GH_SPECIAL_FILE = /^(?:dockerfile|makefile|readme|license|\.env\.example|\.gitignore)$/i;
  const GH_SAFE_SEG = /^[A-Za-z0-9_.-]+$/;
  const GH_SAFE_BRANCH = /^[A-Za-z0-9_.\-\/]+$/;
  const GH_CACHE_TTL_MS = 5 * 60 * 1000;
  const GH_MAX_CACHE_ENTRIES = 40;

  interface GhTreeFileEntry {
    path: string;
    size: number;
    kind: 'code' | 'doc';
    score: number;
    recommended: boolean;
  }

  interface GhTreeCacheValue {
    fetchedAt: number;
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
    files: GhTreeFileEntry[];
  }

  const ghTreeCache = new Map<string, GhTreeCacheValue>();

  function getGitHubHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'SkyChat-AI-Importer',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const token = (process.env.GITHUB_TOKEN || '').trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  function isSafeGitHubPath(p: string): boolean {
    if (!p || p.length > 512) return false;
    if (p.startsWith('/') || p.includes('\\') || p.includes('\u0000')) return false;
    const segments = p.split('/');
    return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
  }

  function parseGitHubTarget(
    rawUrl: string,
    branchOverride = '',
  ):
    | {
        ok: true;
        owner: string;
        repo: string;
        branchHint: string;
        subpath: string;
        directFile: string;
      }
    | {ok: false; error: string} {
    let owner = '';
    let repo = '';
    let branchHint = branchOverride.trim();
    let subpath = '';
    let directFile = '';

    const shortMatch = rawUrl.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
    if (shortMatch) {
      owner = shortMatch[1];
      repo = shortMatch[2].replace(/\.git$/i, '');
    } else {
      let parsed: URL;
      try {
        parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
      } catch {
        return {ok: false, error: 'Invalid GitHub URL. Example: https://github.com/owner/repo'};
      }
      const host = parsed.hostname.toLowerCase();
      if (host !== 'github.com' && host !== 'www.github.com') {
        return {ok: false, error: 'Only public github.com URLs are supported.'};
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length < 2) {
        return {ok: false, error: 'URL must include both owner and repository name.'};
      }
      owner = parts[0];
      repo = parts[1].replace(/\.git$/i, '');

      if ((parts[2] === 'tree' || parts[2] === 'blob') && parts[3]) {
        const rest = parts.slice(3).map((seg) => {
          try {
            return decodeURIComponent(seg);
          } catch {
            return seg;
          }
        });
        if (!branchHint) {
          branchHint = rest[0];
        }
        const inner = rest.slice(1).join('/');
        if (inner && isSafeGitHubPath(inner)) {
          if (parts[2] === 'blob') {
            directFile = inner;
          } else {
            subpath = inner;
          }
        }
      }
    }

    if (!GH_SAFE_SEG.test(owner) || !GH_SAFE_SEG.test(repo) || owner === '.' || owner === '..' || repo === '.' || repo === '..') {
      return {ok: false, error: 'Invalid repository owner or name.'};
    }
    if (branchHint && (!GH_SAFE_BRANCH.test(branchHint) || branchHint.includes('..') || branchHint.startsWith('/'))) {
      return {ok: false, error: 'Invalid branch name.'};
    }

    return {ok: true, owner, repo, branchHint, subpath, directFile};
  }

  function scoreGitHubPath(p: string, subpath = ''): number {
    const lower = p.toLowerCase();
    const base = lower.split('/').pop() || lower;
    const depth = lower.split('/').length;
    let score = 0;

    if (subpath && lower.startsWith(`${subpath.toLowerCase()}/`)) {
      score += 45;
    }
    if (base === 'readme.md' || base === 'readme.mdx') score += 125;
    else if (base === 'package.json' || base === 'pyproject.toml' || base === 'cargo.toml' || base === 'go.mod' || base === 'pom.xml') score += 110;
    else if (base === 'index.html' || base === 'server.ts' || base === 'server.js' || base === 'main.py' || base === 'app.py' || base === 'main.go' || base === 'main.rs') score += 100;
    else if (/(?:^|\/)(?:src|app|pages|routes|components|lib|api|server)\//.test(lower)) {
      score += /index\.|app\.|main\.|route\./.test(base) ? 92 : Math.max(55, 80 - depth * 2);
    } else if (!lower.includes('/')) {
      score += 65;
    } else {
      score += Math.max(15, 42 - depth * 3);
    }

    if (/\.test\.|\.spec\.|__tests__|\/tests?\//i.test(lower)) score -= 22;
    if (/\.min\.(?:js|css)$/i.test(lower)) score -= 80;
    if (base === 'license' || base === 'license.md' || base === 'changelog.md') score -= 35;

    return score;
  }

  function getGitHubRateLimitError(ghRes: globalThis.Response): string {
    const resetHeader = ghRes.headers.get('x-ratelimit-reset');
    if (resetHeader) {
      const resetMs = Number(resetHeader) * 1000;
      const minsLeft = Math.max(1, Math.ceil((resetMs - Date.now()) / 60000));
      return `GitHub rate limit reached. Try again in about ${minsLeft} min${minsLeft === 1 ? '' : 's'}.`;
    }
    return 'GitHub rate limit reached. Wait a minute and try again.';
  }

  async function loadGitHubTreeData(
    owner: string,
    repo: string,
    branchHint: string,
    subpath: string,
  ): Promise<{ok: true; data: GhTreeCacheValue; rateRemaining: number | null; cached: boolean} | {ok: false; status: number; error: string}> {
    const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}::${branchHint || '__default__'}`;
    const cached = ghTreeCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < GH_CACHE_TTL_MS) {
      // Refresh ordering by subpath when returning cached data.
      const files = subpath
        ? [...cached.files]
            .map((f) => ({...f, score: scoreGitHubPath(f.path, subpath)}))
            .sort((a, b) => b.score - a.score || a.size - b.size)
        : cached.files;
      return {ok: true, data: {...cached, files}, rateRemaining: null, cached: true};
    }

    const headers = getGitHubHeaders();
    const metaRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      {headers, signal: AbortSignal.timeout(10000)},
    );
    const remainingRaw = metaRes.headers.get('x-ratelimit-remaining');
    const rateRemaining = remainingRaw !== null ? Number(remainingRaw) : null;

    if (metaRes.status === 404) {
      return {ok: false, status: 404, error: 'Repository not found (make sure it is public).'};
    }
    if (metaRes.status === 403 || metaRes.status === 429) {
      return {ok: false, status: 429, error: getGitHubRateLimitError(metaRes)};
    }
    if (!metaRes.ok) {
      return {ok: false, status: 502, error: 'Could not reach GitHub right now.'};
    }

    const meta = (await metaRes.json()) as {
      full_name?: string;
      name?: string;
      default_branch?: string;
      description?: string | null;
      stargazers_count?: number;
      language?: string | null;
    };

    const defaultBranch = meta.default_branch || 'main';
    const branch = branchHint || defaultBranch;

    const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');
    const [treeRes, branchesRes] = await Promise.all([
      fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodedBranch}?recursive=1`,
        {headers, signal: AbortSignal.timeout(12000)},
      ),
      fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=20`,
        {headers, signal: AbortSignal.timeout(6000)},
      ).catch(() => null),
    ]);

    if (treeRes.status === 403 || treeRes.status === 429) {
      return {ok: false, status: 429, error: getGitHubRateLimitError(treeRes)};
    }
    if (!treeRes.ok) {
      return {ok: false, status: 404, error: `Could not read files from branch "${branch}".`};
    }

    const treeData = (await treeRes.json()) as {
      truncated?: boolean;
      tree?: Array<{path?: string; type?: string; size?: number}>;
    };

    let branches: string[] = [defaultBranch];
    if (branchesRes && branchesRes.ok) {
      const rawBranches = (await branchesRes.json()) as Array<{name?: string}>;
      if (Array.isArray(rawBranches)) {
        const names = rawBranches.map((b) => String(b?.name || '').trim()).filter(Boolean);
        if (names.length > 0) {
          branches = Array.from(new Set([defaultBranch, branch, ...names])).slice(0, 20);
        }
      }
    } else if (branch !== defaultBranch) {
      branches = [defaultBranch, branch];
    }

    const rawEntries = Array.isArray(treeData.tree) ? treeData.tree : [];
    const totalBlobs = rawEntries.filter((e) => e.type === 'blob').length;

    const files: GhTreeFileEntry[] = rawEntries
      .filter((entry) => {
        if (entry.type !== 'blob' || !entry.path || !isSafeGitHubPath(entry.path)) return false;
        if ((entry.size ?? 0) > 220 * 1024) return false;
        const p = entry.path;
        const base = p.split('/').pop() || p;
        if (GH_IGNORE_DIR_RE.test(p) || GH_IGNORE_FILES.has(base.toLowerCase())) return false;
        if (/\.min\.(?:js|css)$/i.test(base)) return false;
        return GH_ALLOWED_EXT.test(base) || GH_SPECIAL_FILE.test(base);
      })
      .map((entry) => {
        const p = entry.path!;
        const base = p.split('/').pop() || p;
        const isDoc = /\.(?:md|mdx|txt)$/i.test(base);
        return {
          path: p,
          size: entry.size ?? 0,
          kind: isDoc ? ('doc' as const) : ('code' as const),
          score: scoreGitHubPath(p, ''),
          recommended: false,
        };
      })
      .sort((a, b) => b.score - a.score || a.size - b.size)
      .slice(0, 250)
      .map((entry, idx) => ({
        ...entry,
        recommended: idx < 10 && entry.score >= 55,
      }));

    if (files.length === 0) {
      return {
        ok: false,
        status: 422,
        error: 'No readable source or Markdown files found in this repo.',
      };
    }

    const value: GhTreeCacheValue = {
      fetchedAt: Date.now(),
      repo: meta.full_name || `${owner}/${repo}`,
      owner,
      name: meta.name || repo,
      branch,
      defaultBranch,
      branches,
      description: meta.description || '',
      stars: typeof meta.stargazers_count === 'number' ? meta.stargazers_count : 0,
      language: meta.language || '',
      totalBlobs,
      truncatedTree: Boolean(treeData.truncated),
      files,
    };

    if (ghTreeCache.size >= GH_MAX_CACHE_ENTRIES) {
      const oldestKey = ghTreeCache.keys().next().value;
      if (oldestKey) ghTreeCache.delete(oldestKey);
    }
    ghTreeCache.set(cacheKey, value);
    if (!branchHint) {
      ghTreeCache.set(`${owner.toLowerCase()}/${repo.toLowerCase()}::${branch}`, value);
    }

    const orderedFiles = subpath
      ? [...files]
          .map((f) => ({...f, score: scoreGitHubPath(f.path, subpath)}))
          .sort((a, b) => b.score - a.score || a.size - b.size)
      : files;

    return {
      ok: true,
      data: {...value, files: orderedFiles},
      rateRemaining: Number.isFinite(rateRemaining) ? rateRemaining : null,
      cached: false,
    };
  }

  async function fetchGitHubFilesBatch(
    owner: string,
    repo: string,
    branch: string,
    paths: string[],
    maxFiles = 25,
    maxCharsPerFile = 16000,
  ) {
    const cleanPaths = Array.from(new Set(paths.map((p) => p.trim()).filter(isSafeGitHubPath))).slice(
      0,
      maxFiles,
    );
    const encodedBranch = branch.split('/').map(encodeURIComponent).join('/');
    const results: Array<{
      name: string;
      path: string;
      repo: string;
      content: string;
      size: number;
      kind: 'code' | 'doc';
      truncated: boolean;
    }> = [];
    const skipped: string[] = [];

    const concurrency = 6;
    let cursor = 0;
    const workers = Array.from({length: Math.min(concurrency, cleanPaths.length)}, async () => {
      while (cursor < cleanPaths.length) {
        const current = cursor;
        cursor += 1;
        const itemPath = cleanPaths[current];
        try {
          const encodedPath = itemPath.split('/').map(encodeURIComponent).join('/');
          const fileUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodedBranch}/${encodedPath}`;
          const fr = await fetch(fileUrl, {signal: AbortSignal.timeout(9000)});
          if (!fr.ok) {
            skipped.push(itemPath);
            continue;
          }
          const rawText = await fr.text();
          if (rawText.slice(0, 512).includes('\u0000')) {
            skipped.push(itemPath);
            continue;
          }
          const truncated = rawText.length > maxCharsPerFile;
          const baseName = itemPath.split('/').pop() || itemPath;
          const isDoc = /\.(?:md|mdx|txt)$/i.test(baseName);
          results.push({
            name: baseName,
            path: `${repo}/${itemPath}`,
            repo: `${owner}/${repo}`,
            content: truncated ? rawText.slice(0, maxCharsPerFile) : rawText,
            size: rawText.length,
            kind: isDoc ? 'doc' : 'code',
            truncated,
          });
        } catch {
          skipped.push(itemPath);
        }
      }
    });
    await Promise.all(workers);

    // Restore original selection order.
    const orderMap = new Map(cleanPaths.map((p, idx) => [`${repo}/${p}`, idx]));
    results.sort((a, b) => (orderMap.get(a.path) ?? 999) - (orderMap.get(b.path) ?? 999));

    return {files: results, skipped};
  }

  // Step 1: Browse repo tree & branches before importing.
  app.post('/api/github/tree', async (req: Request, res: Response) => {
    const body = req.body as {url?: unknown; branch?: unknown} | undefined;
    const rawUrl = String(body?.url ?? '').trim();
    if (!rawUrl) {
      res.status(400).json({error: 'Enter a public GitHub repository URL or owner/repo.'});
      return;
    }

    const parsed = parseGitHubTarget(rawUrl, typeof body?.branch === 'string' ? body.branch : '');
    if (!parsed.ok) {
      res.status(400).json({error: parsed.error});
      return;
    }

    try {
      const result = await loadGitHubTreeData(
        parsed.owner,
        parsed.repo,
        parsed.branchHint,
        parsed.subpath,
      );
      if (!result.ok) {
        res.status(result.status).json({error: result.error});
        return;
      }

      res.status(200).json({
        ...result.data,
        subpath: parsed.subpath,
        directFile: parsed.directFile,
        rateRemaining: result.rateRemaining,
        cached: result.cached,
      });
    } catch {
      res.status(502).json({error: 'Failed to read GitHub repository. Please try again.'});
    }
  });

  // Step 2: Fetch only the exact files selected by the user.
  app.post('/api/github/files', async (req: Request, res: Response) => {
    const body = req.body as
      | {owner?: unknown; repo?: unknown; branch?: unknown; paths?: unknown}
      | undefined;
    const owner = String(body?.owner ?? '').trim();
    const repo = String(body?.repo ?? '').trim();
    const branch = String(body?.branch ?? '').trim();
    const rawPaths = Array.isArray(body?.paths)
      ? body.paths.map((p) => String(p ?? '').trim()).filter(Boolean)
      : [];

    if (!GH_SAFE_SEG.test(owner) || !GH_SAFE_SEG.test(repo) || owner === '.' || owner === '..' || repo === '.' || repo === '..') {
      res.status(400).json({error: 'Invalid repository owner or name.'});
      return;
    }
    if (!branch || !GH_SAFE_BRANCH.test(branch) || branch.includes('..') || branch.startsWith('/')) {
      res.status(400).json({error: 'Invalid branch name.'});
      return;
    }
    if (rawPaths.length === 0) {
      res.status(400).json({error: 'Select at least one file to import.'});
      return;
    }

    try {
      const {files, skipped} = await fetchGitHubFilesBatch(owner, repo, branch, rawPaths, 25, 16000);
      if (files.length === 0) {
        res.status(502).json({error: 'Could not download the selected files from GitHub.'});
        return;
      }
      res.status(200).json({
        repo: `${owner}/${repo}`,
        branch,
        files,
        skipped,
      });
    } catch {
      res.status(502).json({error: 'Failed to download files from GitHub.'});
    }
  });

  // Backwards-compatible one-shot import endpoint.
  app.post('/api/github/import', async (req: Request, res: Response) => {
    const body = req.body as {url?: unknown; branch?: unknown} | undefined;
    const rawUrl = String(body?.url ?? '').trim();
    if (!rawUrl) {
      res.status(400).json({error: 'Enter a public GitHub repository URL or owner/repo.'});
      return;
    }

    const parsed = parseGitHubTarget(rawUrl, typeof body?.branch === 'string' ? body.branch : '');
    if (!parsed.ok) {
      res.status(400).json({error: parsed.error});
      return;
    }

    try {
      const tree = await loadGitHubTreeData(
        parsed.owner,
        parsed.repo,
        parsed.branchHint,
        parsed.subpath,
      );
      if (!tree.ok) {
        res.status(tree.status).json({error: tree.error});
        return;
      }

      const targetPaths = parsed.directFile
        ? [parsed.directFile]
        : tree.data.files.slice(0, 14).map((f) => f.path);

      const {files, skipped} = await fetchGitHubFilesBatch(
        parsed.owner,
        parsed.repo,
        tree.data.branch,
        targetPaths,
        14,
        14000,
      );

      if (files.length === 0) {
        res.status(502).json({error: 'Could not download files from this repository.'});
        return;
      }

      res.status(200).json({
        repo: tree.data.repo,
        branch: tree.data.branch,
        description: tree.data.description,
        totalFound: tree.data.totalBlobs,
        files,
        skipped,
      });
    } catch {
      res.status(502).json({error: 'Failed to import GitHub repository. Please try again.'});
    }
  });

  // PDF text extraction endpoint (accepts base64 PDF up to ~6MB decoded).
  app.post('/api/extract-pdf', async (req: Request, res: Response) => {
      try {
        const body = req.body as {name?: unknown; dataBase64?: unknown} | undefined;
        if (!body || typeof body.dataBase64 !== 'string' || !body.dataBase64.trim()) {
          res.status(400).json({error: 'No PDF data received.'});
          return;
        }
        const cleaned = body.dataBase64.includes(',')
          ? body.dataBase64.split(',').pop() || ''
          : body.dataBase64;
        const buf = Buffer.from(cleaned, 'base64');
        if (buf.length === 0 || buf.length > 6 * 1024 * 1024) {
          res.status(400).json({error: 'PDF must be smaller than 6 MB.'});
          return;
        }
        const {extractText, getDocumentProxy} = await import('unpdf');
        const pdf = await getDocumentProxy(new Uint8Array(buf));
        const {totalPages, text} = await extractText(pdf, {mergePages: true});
        const normalized = String(text || '').trim().slice(0, 40000);
        res.status(200).json({
          text: normalized,
          pages: totalPages,
          truncated: String(text || '').length > 40000,
        });
      } catch {
        res.status(422).json({error: 'Could not extract readable text from this PDF.'});
      }
    });

  // Extract concise, durable user facts/preferences for Persistent Memory.
  app.post('/api/memory/extract', async (req: Request, res: Response) => {
    const key = getApiKey();
    if (!key) {
      res.status(500).json({error: 'NVIDIA_API_KEY is not set on the server.'});
      return;
    }
    const body = req.body as {messages?: unknown; existingMemories?: unknown} | undefined;
    if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({error: 'No conversation messages received.'});
      return;
    }
    const existing = Array.isArray(body.existingMemories)
      ? body.existingMemories
          .map((m) => String(m ?? '').trim())
          .filter(Boolean)
          .slice(0, 40)
      : [];

    const transcript = body.messages
      .slice(-16)
      .map((item) => {
        const rec = (item && typeof item === 'object' ? item : {}) as {
          role?: unknown;
          content?: unknown;
        };
        const role = rec.role === 'assistant' ? 'SkyBot' : 'User';
        return `${role}: ${String(rec.content ?? '').slice(0, 1200)}`;
      })
      .join('\n');

    const systemPrompt =
      'Extract up to 4 short, durable facts or preferences about the USER (e.g., preferred language like Hinglish, coding stack, study level, name, goals, response style) from the transcript. Ignore temporary questions and do not repeat existing memories. Return ONLY a JSON array of concise plain strings (max 14 words each), or [] if nothing new is worth remembering.';

    try {
      const upstreamRes = await fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: LIGHT_MODEL,
          stream: false,
          temperature: 0.2,
          max_tokens: 300,
          chat_template_kwargs: {enable_thinking: false},
          messages: [
            {role: 'system', content: systemPrompt},
            {
              role: 'user',
              content: `Existing memories:\n${existing.length ? existing.map((m) => `- ${m}`).join('\n') : '(none)'}\n\nTranscript:\n${transcript}`,
            },
          ],
        }),
      });

      if (!upstreamRes.ok) {
        res.status(502).json({error: 'Could not extract memories right now.'});
        return;
      }

      const data = (await upstreamRes.json()) as {
        choices?: Array<{message?: {content?: string}}>;
      };
      const raw = data.choices?.[0]?.message?.content?.trim() || '[]';
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      let parsed: unknown = [];
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      }
      const existingLower = new Set(existing.map((e) => e.toLowerCase()));
      const memories = Array.isArray(parsed)
        ? parsed
            .map((item) => String(item ?? '').trim().slice(0, 140))
            .filter((item) => item.length >= 3 && !existingLower.has(item.toLowerCase()))
            .slice(0, 4)
        : [];
      res.status(200).json({memories});
    } catch {
      res.status(200).json({memories: []});
    }
  });

  // Streaming chat proxy to NVIDIA NIM.
  app.post('/api/chat', async (req: Request, res: Response) => {
    const key = getApiKey();
    if (!key) {
      res.status(500).json({
        error: 'NVIDIA_API_KEY is not set on the server. Add it in your Secrets settings and restart.',
      });
      return;
    }

    const body = req.body as {messages?: unknown; mode?: unknown} | undefined;
    if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({error: 'No messages received.'});
      return;
    }

    let hasImages = false;
    const messages = body.messages.slice(-26).map((item) => {
      const record = (item && typeof item === 'object' ? item : {}) as {
        role?: unknown;
        content?: unknown;
      };
      const role = typeof record.role === 'string' && ALLOWED_ROLES.has(record.role) ? record.role : 'user';
      const maxLen = role === 'system' ? 48000 : 20000;

      // Support multimodal user messages with validated base64 image data URLs only.
      if (role === 'user' && Array.isArray(record.content)) {
        const parts: Array<{type: 'text'; text: string} | {type: 'image_url'; image_url: {url: string}}> = [];
        for (const rawPart of record.content.slice(0, 8)) {
          if (!rawPart || typeof rawPart !== 'object') continue;
          const part = rawPart as {type?: unknown; text?: unknown; image_url?: {url?: unknown}};
          if (part.type === 'text') {
            parts.push({type: 'text', text: String(part.text ?? '').slice(0, maxLen)});
          } else if (
            part.type === 'image_url' &&
            part.image_url &&
            typeof part.image_url.url === 'string' &&
            part.image_url.url.length < 4 * 1024 * 1024 &&
            SAFE_DATA_IMAGE_REGEX.test(part.image_url.url)
          ) {
            hasImages = true;
            parts.push({type: 'image_url', image_url: {url: part.image_url.url}});
          }
        }
        return {
          role,
          content: parts.length > 0 ? parts : '',
        };
      }

      const content = String(record.content ?? '').slice(0, maxLen);
      return {role, content};
    });

    const mode = body.mode === 'deep' ? 'deep' : 'fast';
    const cfg = MODE_CONFIG[mode];
    const chain = hasImages ? await getVisionModels(key) : cfg.chain;
    const notes: string[] = [];

    let clientDisconnected = false;
    const upstreamController = new AbortController();
    const onClientClose = () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        upstreamController.abort();
      }
    };
    res.on('close', onClientClose);

    try {
      for (const model of chain) {
        const kwargsAttempts = hasImages ? [false] : [true, false];
        for (const includeThinkingKwargs of kwargsAttempts) {
          if (clientDisconnected || res.writableEnded) return;

          let upstreamRes: globalThis.Response;
          let connectTimer: ReturnType<typeof setTimeout> | undefined;
          const attemptController = new AbortController();
          const onParentAbort = () => attemptController.abort();
          upstreamController.signal.addEventListener('abort', onParentAbort, {once: true});

          try {
            const payload: Record<string, unknown> = {
              model,
              messages,
              stream: true,
              temperature: cfg.temperature,
              max_tokens: cfg.maxTokens,
            };
            if (cfg.topP !== null) {
              payload.top_p = cfg.topP;
            }
            if (includeThinkingKwargs) {
              payload.chat_template_kwargs = {enable_thinking: cfg.think};
            }

            const connectTimeoutMs = hasImages ? 10000 : 30000;
            connectTimer = setTimeout(() => {
              attemptController.abort();
            }, connectTimeoutMs);

            upstreamRes = await fetch(`${BASE_URL}/chat/completions`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${key}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
              signal: attemptController.signal,
            });
          } catch {
            if (clientDisconnected || res.writableEnded) {
              return;
            }
            const label = getModelLabel(model);
            const timedOut = attemptController.signal.aborted;
            notes.push(`${label}: ${timedOut ? 'timed out' : 'network issue'}`);
            if (hasImages && timedOut) {
              // Fail fast instead of stacking long timeouts across multiple vision models.
              res.status(504).json({
                error:
                  "NVIDIA's vision service is taking too long to respond right now (likely temporary load on image screening). Please try again in a moment, or send a text message.",
              });
              return;
            }
            break;
          } finally {
            if (connectTimer) clearTimeout(connectTimer);
          }

          if (upstreamRes.ok && upstreamRes.body) {
            res.writeHead(200, {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache, no-transform',
              Connection: 'keep-alive',
              'X-Accel-Buffering': 'no',
              'X-Skybot-Model': getModelLabel(model),
              'X-Skybot-Fallback': String(model !== chain[0]),
            });
            res.flushHeaders?.();

            const reader = upstreamRes.body.getReader();
            try {
              while (true) {
                const {done, value} = await reader.read();
                if (done || clientDisconnected || res.writableEnded) break;
                res.write(value);
              }
            } catch {
              // Client disconnected or upstream closed early.
            } finally {
              upstreamController.signal.removeEventListener('abort', onParentAbort);
              try {
                reader.releaseLock();
              } catch {
                // Already released.
              }
              if (!res.writableEnded) {
                res.end();
              }
            }
            return;
          }

          upstreamController.signal.removeEventListener('abort', onParentAbort);

          if (upstreamRes.status === 401 || upstreamRes.status === 403) {
            res.status(401).json({
              error: 'NVIDIA rejected the API key. Check NVIDIA_API_KEY in your Secrets settings.',
            });
            return;
          }

          if (upstreamRes.status === 400 && includeThinkingKwargs) {
            continue;
          }

          const label = getModelLabel(model);
          let detail = describeStatus(upstreamRes.status);
          if (hasImages && upstreamRes.status === 503) {
            try {
              const rawErr = await upstreamRes.text();
              if (/safety screening/i.test(rawErr)) {
                res.status(503).json({
                  error:
                    "NVIDIA's image screening service is temporarily unavailable (503). Your picture is ready—please press Send/Regenerate in a moment, or continue chatting with text.",
                });
                return;
              }
            } catch {
              // Keep default label.
            }
          }
          notes.push(`${label}: ${detail}`);
          break;
        }
      }

      if (!res.writableEnded) {
        res.status(502).json({
          error: hasImages
            ? "NVIDIA's image service couldn't reply right now. Please try again shortly, or continue chatting with text."
            : `Couldn't get a reply (${notes.join('; ')}). Wait a few seconds and press Send, or try Fast mode.`,
        });
      }
    } finally {
      res.off('close', onClientClose);
    }
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({error: 'API endpoint not found.'});
  });

  app.use((err: {status?: number; type?: string; message?: string}, _req: Request, res: Response, _next: express.NextFunction) => {
    const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message =
      err?.type === 'entity.too.large'
        ? 'Request is too large. Try smaller images or fewer attached files.'
        : 'Server error while handling this request. Please try again.';
    if (!res.headersSent) {
      res.status(status).json({error: message});
    }
  });
  return app;
}

export const config = {
  api: {
    bodyParser: false,
  },
};

const apiApp = createApiApp();
export default apiApp;
