import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Monitor,
  RotateCw,
  Smartphone,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';

export interface PreviewPayload {
  code: string;
  language: string;
  title?: string;
}

interface CodePreviewPanelProps {
  preview: PreviewPayload | null;
  onClose: () => void;
}

function buildSandboxedDocument(code: string, language: string): string {
  const lang = language.toLowerCase();
  const trimmed = code.trim();

  if (lang === 'html' || lang === 'htm' || /^<!doctype html/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
    return trimmed;
  }

  if (lang === 'svg' || /^<svg[\s>]/i.test(trimmed)) {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#f8fafc;font-family:system-ui,sans-serif}svg{max-width:95vw;max-height:95vh}</style></head><body>${trimmed}</body></html>`;
  }

  if (lang === 'css') {
    return `<!doctype html><html><head><meta charset="utf-8"><style>${trimmed}</style></head><body style="font-family:system-ui,sans-serif;padding:24px"><div class="card box container"><h2>CSS Preview</h2><p>Edit the HTML or CSS in the Code tab to test styles live.</p><button>Sample Button</button></div></body></html>`;
  }

  // JavaScript snippet runner with visible console output.
  if (lang === 'js' || lang === 'javascript' || lang === 'mjs') {
    const safeJson = JSON.stringify(trimmed).replace(/<\/script/gi, '<\\/script');
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;font-family:ui-monospace,Menlo,monospace;background:#0f172a;color:#e2e8f0;font-size:13px;line-height:1.55}.line{padding:4px 0;border-bottom:1px solid rgba(148,163,184,.18)}.err{color:#fda4af}.hdr{color:#7dd3fc;font-size:11px;text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px}</style></head><body><div class="hdr">Console output</div><div id="out"></div><script>
const out=document.getElementById('out');
const show=(cls,args)=>{const d=document.createElement('div');d.className='line '+cls;d.textContent=args.map(a=>typeof a==='object'?JSON.stringify(a,null,2):String(a)).join(' ');out.appendChild(d);};
console.log=(...a)=>show('',a);
console.info=(...a)=>show('',a);
console.warn=(...a)=>show('',a);
console.error=(...a)=>show('err',a);
try{const fn=new Function(${safeJson});const res=fn();if(res!==undefined)show('',['→',res]);if(!out.children.length)show('',['Ran with no console output.']);}catch(e){show('err',[e&&e.message?e.message:String(e)]);}
</script></body></html>`;
  }

  return trimmed;
}

export function CodePreviewPanel({preview, onClose}: CodePreviewPanelProps) {
  const [draft, setDraft] = useState('');
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [reloadKey, setReloadKey] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (preview) {
      setDraft(preview.code);
      setTab('preview');
      setReloadKey((k) => k + 1);
    }
  }, [preview]);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, onClose]);

  const srcDoc = useMemo(() => {
    if (!preview) return '';
    return buildSandboxedDocument(draft, preview.language);
  }, [draft, preview]);

  if (!preview) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted.
    }
  };

  const handleDownload = () => {
    const ext = preview.language.toLowerCase() === 'svg' ? 'svg' : 'html';
    const blob = new Blob([ext === 'svg' ? draft : srcDoc], {type: 'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skybot-preview.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const panelInner = (
    <div className="flex h-full flex-col bg-white/95 backdrop-blur-xl dark:bg-slate-900/95">
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-sky-200/70 px-3 dark:border-sky-400/15 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <div className="inline-flex rounded-xl border border-sky-200/80 bg-sky-50/90 p-0.5 dark:border-sky-400/20 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                tab === 'preview'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('code')}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                tab === 'code'
                  ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Code</span>
            </button>
          </div>
          <span className="hidden truncate font-mono text-[11px] text-slate-500 dark:text-slate-400 sm:inline">
            {preview.language || 'html'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {tab === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => setViewport((v) => (v === 'desktop' ? 'mobile' : 'desktop'))}
                className="hidden h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-sky-100 hover:text-sky-800 dark:text-slate-300 dark:hover:bg-slate-800 sm:flex"
                title={viewport === 'desktop' ? 'Switch to mobile width' : 'Switch to desktop width'}
                aria-label="Toggle preview width"
              >
                {viewport === 'desktop' ? (
                  <Smartphone className="h-4 w-4" />
                ) : (
                  <Monitor className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-sky-100 hover:text-sky-800 dark:text-slate-300 dark:hover:bg-slate-800"
                title="Reload preview"
                aria-label="Reload preview"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-sky-100 hover:text-sky-800 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Copy code"
            aria-label="Copy preview code"
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-sky-100 hover:text-sky-800 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Download HTML"
            aria-label="Download preview HTML"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-rose-100 hover:text-rose-700 dark:text-slate-300 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col overflow-hidden bg-slate-100/80 dark:bg-slate-950/70">
        {tab === 'preview' ? (
          <div className="flex flex-1 items-stretch justify-center overflow-auto p-2 sm:p-3">
            <iframe
              key={reloadKey}
              title="Interactive code preview"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              className={`h-full rounded-xl border border-sky-200/80 bg-white shadow-sm transition-all dark:border-slate-700 ${
                viewport === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
              }`}
            />
          </div>
        ) : (
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            aria-label="Edit preview code"
            className="sky-scroll h-full w-full flex-1 resize-none bg-slate-950 p-4 font-mono text-[13px] leading-relaxed text-slate-100 focus:outline-none"
          />
        )}
      </div>

      <div className="border-t border-sky-200/60 px-3 py-1.5 text-[11px] text-slate-500 dark:border-sky-400/15 dark:text-slate-400">
        Sandboxed preview · Isolated from your chats and storage
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop docked side pane */}
      <aside
        className="hidden h-full w-[min(46vw,600px)] shrink-0 border-l border-sky-200/70 dark:border-sky-400/15 xl:block"
        aria-label="Interactive code preview"
      >
        {panelInner}
      </aside>

      {/* Mobile / tablet modal sheet */}
      <div
        className="fixed inset-0 z-[55] flex items-end justify-center bg-slate-950/50 backdrop-blur-xs xl:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Interactive code preview"
      >
        <div className="flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-sky-200/80 shadow-2xl dark:border-sky-400/20 sm:m-4 sm:h-[86dvh] sm:max-w-3xl sm:rounded-3xl">
          {panelInner}
        </div>
      </div>
    </>
  );
}
