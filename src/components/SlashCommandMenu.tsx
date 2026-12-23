import type {SlashCommand} from '../types/chat';

interface SlashCommandMenuProps {
  commands: SlashCommand[];
  activeIndex: number;
  onSelect: (cmd: SlashCommand) => void;
}

export function SlashCommandMenu({commands, activeIndex, onSelect}: SlashCommandMenuProps) {
  if (commands.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Slash commands"
      className="mb-2 max-h-56 overflow-y-auto rounded-2xl border border-sky-200/90 bg-white/98 p-1.5 shadow-xl shadow-sky-900/10 backdrop-blur-xl dark:border-sky-400/25 dark:bg-slate-900/98"
    >
      {commands.map((item, idx) => {
        const isActive = idx === activeIndex;
        return (
          <button
            key={item.command}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseDown={(e) => {
              // Keep textarea focus intact while selecting a command.
              e.preventDefault();
              onSelect(item);
            }}
            className={`flex min-h-[38px] w-full items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-left transition-colors ${
              isActive
                ? 'bg-sky-100/90 text-sky-900 dark:bg-sky-500/20 dark:text-white'
                : 'text-slate-700 hover:bg-sky-50 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                {item.command}
              </span>
              <span className="truncate text-xs font-semibold">{item.label}</span>
            </div>
            <span className="hidden truncate text-[11px] text-slate-500 dark:text-slate-400 sm:inline">
              {item.hint}
            </span>
          </button>
        );
      })}
    </div>
  );
}
