import React, { useEffect, useRef, useState } from 'react';
import { Bot, Cpu, Mic, Send, Trash2, User } from 'lucide-react';
import { AssistantPhase, ChatMessage, DeckTab } from '../types/ultron';

interface TranscriptFeedProps {
  messages: ChatMessage[];
  phase: AssistantPhase;
  onSendMessage: (text: string) => void;
  onToggleMic: () => void;
  onClearHistory: () => void;
  onInspectTool: (toolName: string, result: Record<string, unknown>) => void;
}

const TOOL_TAB_MAP: Record<string, DeckTab> = {
  search_youtube: 'youtube',
  research_stock: 'stocks',
  compare_stocks: 'stocks',
  list_calendar_events: 'calendar',
  create_calendar_event: 'calendar',
  start_meet_call: 'calendar',
  save_memory: 'memory',
  recall_memory: 'memory',
  delete_memory: 'memory',
  get_system_stats: 'system',
  list_directory: 'system',
  search_files: 'system',
  read_local_file: 'system',
  write_local_file: 'system',
  launch_application: 'system',
  manage_process: 'system',
  system_control_action: 'system',
  run_powershell: 'system',
};

export const TranscriptFeed: React.FC<TranscriptFeedProps> = ({
  messages,
  phase,
  onSendMessage,
  onToggleMic,
  onClearHistory,
  onInspectTool,
}) => {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, phase]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || phase === 'thinking') return;
    onSendMessage(input.trim());
    setInput('');
  };

  return (
    <div className="hud-panel flex-1 min-h-[280px] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-[#00d4ff]/15 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[#00d4ff]" />
          <span className="font-display text-xs tracking-[0.16em] text-[#dceeff]">
            NEURAL TRANSCRIPT
          </span>
        </div>
        <button
          type="button"
          onClick={onClearHistory}
          className="text-[11px] font-mono text-[#8ea7c7] hover:text-[#ff8c24] flex items-center gap-1 bg-transparent border-0 cursor-pointer"
          title="Clear conversation history"
        >
          <Trash2 className="w-3.5 h-3.5" />
          CLEAR
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="w-12 h-12 rounded-full border border-[#00d4ff]/30 bg-[#00d4ff]/10 flex items-center justify-center mb-3">
              <Bot className="w-6 h-6 text-[#00d4ff]" />
            </div>
            <p className="font-display text-xs tracking-[0.16em] text-[#ff9a2e] mb-1">
              ULTRON ONLINE
            </p>
            <p className="text-xs text-[#8ea7c7] max-w-sm leading-relaxed">
              Speak into the reactor core or type a directive below. I can research stocks, search
              YouTube, schedule Calendar &amp; Google Meet calls, and retain long-term memory.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed border ${
                    isUser
                      ? 'bg-[#00d4ff]/12 border-[#00d4ff]/35 text-[#eef6ff]'
                      : 'bg-[#0d172c]/95 border-[#ff7b1c]/30 text-[#e8f0fa]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-1 text-[10px] font-mono uppercase tracking-wider">
                    {isUser ? (
                      <>
                        <User className="w-3 h-3 text-[#00d4ff]" />
                        <span className="text-[#00d4ff]">OPERATOR</span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-3 h-3 text-[#ff8c24]" />
                        <span className="text-[#ff8c24]">ULTRON</span>
                      </>
                    )}
                  </div>

                  <p className="m-0 whitespace-pre-wrap">{msg.content}</p>

                  {msg.tool_events && msg.tool_events.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                      {msg.tool_events.map((ev, idx) => {
                        const targetTab = TOOL_TAB_MAP[ev.tool];
                        return (
                          <button
                            key={`${ev.tool}-${idx}`}
                            type="button"
                            onClick={() => targetTab && onInspectTool(ev.tool, ev.result)}
                            className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#050b16] border border-[#00d4ff]/30 text-[#8fe4ff] hover:border-[#ff7b1c] hover:text-[#ffb478] cursor-pointer transition"
                          >
                            ⚡ {ev.tool}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {phase === 'thinking' && (
          <div className="flex items-center gap-2 text-xs font-mono text-[#ff9a2e] px-2">
            <span className="w-2 h-2 rounded-full bg-[#ff6b00] animate-ping" />
            Synthesizing Gemini response &amp; tool telemetry...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-[#00d4ff]/15 bg-[#040914]/80 flex items-center gap-2"
      >
        <button
          type="button"
          onClick={onToggleMic}
          className={`hud-btn px-3 py-2 ${phase === 'listening' ? 'hud-btn-orange' : ''}`}
          title="Toggle voice input"
        >
          <Mic className={`w-4 h-4 ${phase === 'listening' ? 'text-[#ff8c24] animate-pulse' : 'text-[#00d4ff]'}`} />
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Issue voice or text directive (e.g. 'Analyze NVDA and remember I track AI chips')..."
          className="hud-input flex-1"
        />

        <button
          type="submit"
          disabled={!input.trim() || phase === 'thinking'}
          className="hud-btn hud-btn-orange px-3.5 py-2"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">EXECUTE</span>
        </button>
      </form>
    </div>
  );
};
