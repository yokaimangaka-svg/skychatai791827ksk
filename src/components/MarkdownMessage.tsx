import katex from 'katex';
import {Check, Code2, Copy, GitGraph, Play} from 'lucide-react';
import {Fragment, useEffect, useId, useMemo, useState, type ReactNode} from 'react';
import type {PreviewPayload} from './CodePreviewPanel';

const PREVIEWABLE_LANGS = new Set(['html', 'htm', 'svg', 'css', 'js', 'javascript', 'mjs']);

function isPreviewable(language: string, code: string): boolean {
  const lang = language.toLowerCase();
  if (PREVIEWABLE_LANGS.has(lang)) return true;
  const trimmed = code.trim();
  return /^<!doctype html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed) || /^<svg[\s>]/i.test(trimmed);
}

function renderLatexHtml(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      trust: false,
      strict: false,
    });
  } catch {
    return '';
  }
}

interface MermaidBlockProps {
  code: string;
}

function MermaidBlock({code}: MermaidBlockProps) {
  const uid = useId().replace(/:/g, '');
  const [svg, setSvg] = useState<string>('');
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<'diagram' | 'code'>('diagram');
  const [copied, setCopied] = useState(false);

  const isDark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  useEffect(() => {
    let cancelled = false;
    setErr(null);

    const renderDiagram = async () => {
      try {
        const mermaidModule = await import('mermaid');
        const mermaid = mermaidModule.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: isDark ? 'dark' : 'default',
          fontFamily: 'DM Sans, system-ui, sans-serif',
        });
        const renderId = `sky-mmd-${uid}-${Math.random().toString(36).slice(2, 7)}`;
        const {svg: rendered} = await mermaid.render(renderId, code.trim());
        if (!cancelled) {
          setSvg(rendered);
        }
      } catch {
        if (!cancelled) {
          setSvg('');
          setErr('Could not render Mermaid diagram syntax.');
        }
      }
    };

    void renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, isDark, uid]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked.
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-sky-200/90 bg-white/95 dark:border-sky-400/25 dark:bg-slate-950/90">
      <div className="flex items-center justify-between gap-2 border-b border-sky-200/70 bg-sky-50/80 px-3 py-1.5 dark:border-sky-400/15 dark:bg-slate-900">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-sky-800 dark:text-sky-300">
          <GitGraph className="h-3.5 w-3.5" />
          <span>mermaid</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setView((v) => (v === 'diagram' ? 'code' : 'diagram'))}
            className="inline-flex min-h-[26px] items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-sky-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Code2 className="h-3 w-3" />
            <span>{view === 'diagram' ? 'Code' : 'Diagram'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[26px] items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-600 transition-colors hover:bg-sky-200/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Copy mermaid diagram"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {view === 'code' || err ? (
        <div>
          {err && (
            <div className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800 dark:border-amber-500/25 dark:bg-amber-950/40 dark:text-amber-200">
              {err}
            </div>
          )}
          <pre className="sky-scroll overflow-x-auto bg-slate-950 p-3.5 font-mono text-[13px] leading-relaxed text-slate-100">
            <code>{code}</code>
          </pre>
        </div>
      ) : svg ? (
        <div
          className="sky-scroll overflow-x-auto p-4 [&_svg]:mx-auto [&_svg]:max-w-full"
          // Rendered locally by Mermaid with securityLevel: 'strict'.
          dangerouslySetInnerHTML={{__html: svg}}
        />
      ) : (
        <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Rendering diagram…
        </div>
      )}
    </div>
  );
}

interface CodeBlockProps {
  language: string;
  code: string;
  onPreview?: (payload: PreviewPayload) => void;
}

function CodeBlock({language, code, onPreview}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  if (language.toLowerCase() === 'mermaid') {
    return <MermaidBlock code={code} />;
  }

  const canPreview = Boolean(onPreview && isPreviewable(language, code));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked.
    }
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-slate-700/70 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3 py-1.5">
        <span className="font-mono text-[11px] font-medium text-slate-300">
          {language || 'code'}
        </span>
        <div className="flex items-center gap-1">
          {canPreview && onPreview && (
            <button
              type="button"
              onClick={() => onPreview({code, language: language || 'html'})}
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-sky-500/20 px-2 text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-500/35 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              aria-label="Run interactive preview"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            aria-label="Copy code block"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="sky-scroll overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function MathBlock({expr}: {expr: string}) {
  const html = useMemo(() => renderLatexHtml(expr, true), [expr]);
  if (!html) {
    return (
      <pre className="my-2 overflow-x-auto rounded-lg bg-sky-50 px-3 py-2 font-mono text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
        {expr}
      </pre>
    );
  }
  return (
    <div
      className="sky-scroll my-2.5 overflow-x-auto rounded-xl border border-sky-200/70 bg-sky-50/60 px-3 py-2.5 text-center dark:border-sky-400/15 dark:bg-slate-900/60"
      // Rendered locally by KaTeX with trust: false.
      dangerouslySetInnerHTML={{__html: html}}
    />
  );
}

function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  // Matches `code`, \(math\), $math$, **bold**, *italic*, and [label](url).
  const pattern =
    /(`[^`\n]+`|\\\([^)]+\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\((https?:\/\/[^\s)]+)\))/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <Fragment key={`${keyPrefix}-t-${idx++}`}>
          {text.slice(lastIndex, match.index)}
        </Fragment>,
      );
    }

    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="rounded-md bg-sky-500/12 px-1.5 py-0.5 font-mono text-[0.87em] font-medium text-sky-800 dark:bg-sky-400/15 dark:text-sky-200"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (
      (token.startsWith('\\(') && token.endsWith('\\)')) ||
      (token.startsWith('$') && token.endsWith('$') && token.length > 2)
    ) {
      const expr = token.startsWith('\\(') ? token.slice(2, -2) : token.slice(1, -1);
      const html = renderLatexHtml(expr, false);
      if (html) {
        parts.push(
          <span
            key={`${keyPrefix}-m-${idx++}`}
            className="inline-block align-middle"
            // Rendered locally by KaTeX with trust: false.
            dangerouslySetInnerHTML={{__html: html}}
          />,
        );
      } else {
        parts.push(<Fragment key={`${keyPrefix}-mf-${idx++}`}>{token}</Fragment>);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-inherit">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith('[') && match[3] && isSafeUrl(match[3])) {
      const labelEnd = token.indexOf('](');
      const label = token.slice(1, labelEnd);
      parts.push(
        <a
          key={`${keyPrefix}-a-${idx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-sky-500/60 underline-offset-2 hover:decoration-sky-500"
        >
          {label}
        </a>,
      );
    } else {
      parts.push(<Fragment key={`${keyPrefix}-raw-${idx++}`}>{token}</Fragment>);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={`${keyPrefix}-end`}>{text.slice(lastIndex)}</Fragment>);
  }

  return parts;
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = parseTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function getColumnAlign(cell: string): 'left' | 'center' | 'right' {
  if (cell.startsWith(':') && cell.endsWith(':')) return 'center';
  if (cell.endsWith(':')) return 'right';
  return 'left';
}

function renderProseBlock(block: string, blockKey: string): ReactNode[] {
  const lines = block.split('\n');
  const nodes: ReactNode[] = [];
  let listItems: {ordered: boolean; content: string}[] = [];
  let i = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const ListTag = isOrdered ? 'ol' : 'ul';
    nodes.push(
      <ListTag
        key={`${blockKey}-list-${i}`}
        className={`my-2 space-y-1 pl-5 ${isOrdered ? 'list-decimal' : 'list-disc'}`}
      >
        {listItems.map((item, li) => (
          <li key={`${blockKey}-li-${li}`} className="leading-relaxed">
            {renderInline(item.content, `${blockKey}-li-${li}`)}
          </li>
        ))}
      </ListTag>,
    );
    listItems = [];
  };

  for (i = 0; i < lines.length; i++) {
    const line = lines[i];

    // GFM table block
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('|') &&
      isTableSeparator(lines[i + 1])
    ) {
      flushList();
      const headers = parseTableRow(line);
      const alignments = parseTableRow(lines[i + 1]).map(getColumnAlign);
      const rows: string[][] = [];
      let r = i + 2;
      while (r < lines.length && lines[r].trim() !== '' && lines[r].includes('|')) {
        rows.push(parseTableRow(lines[r]));
        r += 1;
      }
      nodes.push(
        <div
          key={`${blockKey}-tbl-${i}`}
          className="sky-scroll my-3 overflow-x-auto rounded-xl border border-sky-200/80 dark:border-sky-400/20"
        >
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead className="bg-sky-50/90 dark:bg-slate-900/90">
              <tr>
                {headers.map((h, ci) => (
                  <th
                    key={`${blockKey}-th-${ci}`}
                    style={{textAlign: alignments[ci] || 'left'}}
                    className="whitespace-nowrap border-b border-sky-200/80 px-3.5 py-2 font-display text-xs font-bold text-slate-800 dark:border-sky-400/20 dark:text-slate-100"
                  >
                    {renderInline(h, `${blockKey}-th-${i}-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-sky-100 dark:divide-sky-400/10">
              {rows.map((row, ri) => (
                <tr
                  key={`${blockKey}-tr-${ri}`}
                  className="even:bg-sky-50/35 dark:even:bg-slate-900/40"
                >
                  {headers.map((_, ci) => (
                    <td
                      key={`${blockKey}-td-${ri}-${ci}`}
                      style={{textAlign: alignments[ci] || 'left'}}
                      className="px-3.5 py-2 text-slate-700 dark:text-slate-200"
                    >
                      {renderInline(row[ci] ?? '', `${blockKey}-td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      i = r - 1;
      continue;
    }

    // Display math block ($$...$$ or \[...\])
    const trimmed = line.trim();
    if (trimmed === '$$' || (trimmed.startsWith('$$') && !trimmed.endsWith('$$')) || trimmed === '\\[') {
      flushList();
      const closeToken = trimmed === '\\[' ? '\\]' : '$$';
      const buffer: string[] = [];
      if (trimmed !== '$$' && trimmed !== '\\[') {
        buffer.push(trimmed.slice(2));
      }
      let m = i + 1;
      while (m < lines.length) {
        const mTrim = lines[m].trim();
        if (mTrim === closeToken || mTrim.endsWith(closeToken)) {
          const piece = mTrim.slice(0, mTrim.length - closeToken.length);
          if (piece) buffer.push(piece);
          break;
        }
        buffer.push(lines[m]);
        m += 1;
      }
      nodes.push(<MathBlock key={`${blockKey}-mb-${i}`} expr={buffer.join('\n')} />);
      i = m;
      continue;
    }

    if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) {
      flushList();
      nodes.push(<MathBlock key={`${blockKey}-mbs-${i}`} expr={trimmed.slice(2, -2)} />);
      continue;
    }
    if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]') && trimmed.length > 4) {
      flushList();
      nodes.push(<MathBlock key={`${blockKey}-mbbs-${i}`} expr={trimmed.slice(2, -2)} />);
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushList();
      nodes.push(
        <hr
          key={`${blockKey}-hr-${i}`}
          className="my-3 border-sky-200/80 dark:border-sky-400/20"
        />,
      );
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      flushList();
      const quoteLines: string[] = [];
      let q = i;
      while (q < lines.length && lines[q].startsWith('>')) {
        quoteLines.push(lines[q].replace(/^>\s?/, ''));
        q += 1;
      }
      nodes.push(
        <blockquote
          key={`${blockKey}-bq-${i}`}
          className="my-2 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2 text-slate-700 italic dark:border-sky-400/20 dark:bg-slate-900/60 dark:text-slate-300"
        >
          {quoteLines.map((ql, qi) => (
            <p key={`${blockKey}-bql-${qi}`} className="leading-relaxed">
              {renderInline(ql, `${blockKey}-bq-${i}-${qi}`)}
            </p>
          ))}
        </blockquote>,
      );
      i = q - 1;
      continue;
    }

    const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
    const orderedMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);

    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList();
      listItems.push({ordered: false, content: bulletMatch[1]});
      continue;
    }

    if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList();
      listItems.push({ordered: true, content: orderedMatch[1]});
      continue;
    }

    flushList();

    if (headingMatch) {
      const level = headingMatch[1].length;
      const sizeClass =
        level === 1
          ? 'font-display text-lg font-bold mt-3 mb-1.5'
          : level === 2
            ? 'font-display text-base font-bold mt-3 mb-1'
            : 'font-display text-[15px] font-semibold mt-2.5 mb-1';
      nodes.push(
        <div key={`${blockKey}-h-${i}`} className={sizeClass}>
          {renderInline(headingMatch[2], `${blockKey}-h-${i}`)}
        </div>,
      );
      continue;
    }

    if (line.trim() === '') {
      if (nodes.length > 0 && i < lines.length - 1) {
        nodes.push(<div key={`${blockKey}-sp-${i}`} className="h-2" aria-hidden="true" />);
      }
      continue;
    }

    nodes.push(
      <p key={`${blockKey}-p-${i}`} className="leading-relaxed">
        {renderInline(line, `${blockKey}-p-${i}`)}
      </p>,
    );
  }

  flushList();
  return nodes;
}

interface MarkdownMessageProps {
  content: string;
  isUser?: boolean;
  onPreviewCode?: (payload: PreviewPayload) => void;
}

export function MarkdownMessage({content, isUser = false, onPreviewCode}: MarkdownMessageProps) {
  if (isUser) {
    return <p className="whitespace-pre-wrap break-words leading-relaxed">{content}</p>;
  }

  const segments = content.split('```');

  return (
    <div className="space-y-1 break-words text-[15px] leading-relaxed">
      {segments.map((segment, index) => {
        if (index % 2 === 1) {
          const newlineIdx = segment.indexOf('\n');
          let language = '';
          let code = segment;
          if (newlineIdx !== -1) {
            const firstLine = segment.slice(0, newlineIdx).trim();
            if (/^[\w.+-]+$/.test(firstLine)) {
              language = firstLine;
              code = segment.slice(newlineIdx + 1);
            }
          }
          code = code.replace(/\n$/, '');
          return (
            <CodeBlock
              key={`code-${index}`}
              language={language}
              code={code}
              onPreview={onPreviewCode}
            />
          );
        }

        if (!segment) return null;
        return <Fragment key={`prose-${index}`}>{renderProseBlock(segment, `seg-${index}`)}</Fragment>;
      })}
    </div>
  );
}
