import React, { useEffect, useRef, useState } from 'react';
import { SendHorizontal, Terminal, X } from 'lucide-react';

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  actions?: string[];
}

interface LocalAgentDrawerProps {
  open: boolean;
  onClose: () => void;
  messages: AgentChatMessage[];
  onSubmitCommand: (text: string) => void;
}

const SUGGESTIONS = [
  'add 3 coins',
  'switch to sunset',
  'build a hover rover',
  'make it glow',
  'when I press F jump',
  'add a cozy cabin',
];

export const LocalAgentDrawer: React.FC<LocalAgentDrawerProps> = ({
  open,
  onClose,
  messages,
  onSubmitCommand,
}) => {
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open]);

  if (!open) return null;

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onSubmitCommand(trimmed);
    setInput('');
  };

  return (
    <div className="fixed bottom-14 right-4 z-40 flex h-[430px] w-[356px] max-w-[92vw] flex-col overflow-hidden rounded-lg border border-white/12 bg-[#181b23] shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/8 bg-[#1f232e] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-amber-400" />
          <div>
            <div className="text-xs font-semibold text-white">Local Agent</div>
            <div className="text-[10px] text-slate-400">Offline rule-based · No API required</div>
          </div>
        </div>
        <button
          onClick={onClose}
          className="rounded p-1 text-slate-400 hover:bg-white/8 hover:text-white"
          title="Close agent"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-md px-3 py-2 leading-relaxed ${
              m.role === 'user'
                ? 'ml-8 bg-amber-500/18 text-amber-100'
                : 'mr-4 border border-white/8 bg-[#13161c] text-slate-200'
            }`}
          >
            <div>{m.text}</div>
            {m.actions && m.actions.length > 0 && (
              <div className="mt-1.5 border-t border-white/8 pt-1 font-mono text-[10px] text-emerald-300">
                {m.actions.join(' · ')}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Quick suggestions */}
      <div className="flex gap-1.5 overflow-x-auto border-t border-white/8 px-3 py-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            onClick={() => submit(s)}
            className="shrink-0 rounded border border-white/10 bg-[#222633] px-2 py-1 text-[11px] text-slate-300 hover:border-amber-500/50 hover:text-white whitespace-nowrap"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
        className="flex items-center gap-2 border-t border-white/8 bg-[#14171e] p-2.5"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Try "add 3 coins" or "switch to sunset"'
          className="min-w-0 flex-1 rounded border border-white/10 bg-[#1c202a] px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-amber-500"
        />
        <button
          type="submit"
          className="flex h-7 w-8 shrink-0 items-center justify-center rounded bg-amber-500 text-[#14161b] hover:bg-amber-400"
          title="Run command"
        >
          <SendHorizontal className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
};
