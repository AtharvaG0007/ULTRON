import React, { useEffect, useRef } from 'react';
import { Mic, MicOff, Square, Sparkles } from 'lucide-react';
import { AssistantPhase } from '../types/ultron';

interface ArcCoreProps {
  phase: AssistantPhase;
  audioLevel: number;
  interimTranscript: string;
  micError: string | null;
  voiceEngineLabel: 'ELEVENLABS' | 'BROWSER_TTS';
  onOrbClick: () => void;
  onQuickPrompt: (prompt: string) => void;
}

const QUICK_PROMPTS = [
  'Check my CPU, RAM & disk usage',
  'Research NVDA stock',
  'Search YouTube for AI news',
  'Start a Meet call',
  'Take a screenshot',
];

export const ArcCore: React.FC<ArcCoreProps> = ({
  phase,
  audioLevel,
  interimTranscript,
  micError,
  voiceEngineLabel,
  onOrbClick,
  onQuickPrompt,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let tick = 0;

    const render = () => {
      tick += phase === 'thinking' ? 0.08 : phase === 'speaking' ? 0.065 : 0.025;
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);

      const bars = 48;
      const baseRadius = 74;
      const energy =
        phase === 'idle'
          ? 0.12
          : phase === 'thinking'
            ? 0.45
            : Math.max(0.22, audioLevel);

      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 + tick * 0.35;
        const wave =
          Math.sin(i * 0.65 + tick * 2.8) * 0.5 +
          Math.cos(i * 0.35 - tick * 1.9) * 0.5;
        const barLen = 6 + Math.abs(wave) * (24 * energy + (phase === 'speaking' ? 14 : 6));

        const x1 = cx + Math.cos(angle) * baseRadius;
        const y1 = cy + Math.sin(angle) * baseRadius;
        const x2 = cx + Math.cos(angle) * (baseRadius + barLen);
        const y2 = cy + Math.sin(angle) * (baseRadius + barLen);

        const isOrange =
          phase === 'speaking'
            ? i % 2 === 0
            : phase === 'thinking'
              ? i % 3 === 0
              : i % 4 === 0;

        ctx.strokeStyle = isOrange
          ? `rgba(255, 119, 24, ${0.45 + energy * 0.5})`
          : `rgba(0, 212, 255, ${0.45 + energy * 0.5})`;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [phase, audioLevel]);

  const phaseMeta: Record<
    AssistantPhase,
    { label: string; hint: string; ringColor: string; glowColor: string }
  > = {
    idle: {
      label: 'CORE STANDBY',
      hint: 'Click reactor or press Space to speak',
      ringColor: '#00D4FF',
      glowColor: 'rgba(0, 212, 255, 0.25)',
    },
    listening: {
      label: 'AUDIO UPLINK ACTIVE',
      hint: 'Listening... click to finalize',
      ringColor: '#00D4FF',
      glowColor: 'rgba(0, 212, 255, 0.45)',
    },
    thinking: {
      label: 'GEMINI NEURAL SYNTHESIS',
      hint: 'Processing directive & tools...',
      ringColor: '#FF8C24',
      glowColor: 'rgba(255, 107, 0, 0.4)',
    },
    speaking: {
      label: `VOICE OUTPUT // ${voiceEngineLabel}`,
      hint: 'Click reactor to interrupt',
      ringColor: '#FF6B00',
      glowColor: 'rgba(255, 107, 0, 0.5)',
    },
  };

  const meta = phaseMeta[phase];
  const scale = 1 + (phase === 'listening' || phase === 'speaking' ? audioLevel * 0.08 : 0);

  return (
    <div className="hud-panel hud-corner-accent p-4 flex flex-col items-center justify-between relative overflow-hidden">
      {/* Top status strip */}
      <div className="w-full flex items-center justify-between text-[11px] font-mono tracking-wider z-10">
        <span className="flex items-center gap-2 text-[#00d4ff]">
          <span
            className="inline-block w-2 h-2 rounded-full"
            style={{
              backgroundColor: meta.ringColor,
              boxShadow: `0 0 10px ${meta.ringColor}`,
            }}
          />
          {meta.label}
        </span>
        <span className="text-[#ff9a2e] opacity-85">VOICE-FIRST CORE</span>
      </div>

      {/* Interactive Arc Reactor */}
      <div className="relative my-2 flex items-center justify-center w-[230px] h-[230px]">
        <canvas
          ref={canvasRef}
          width={230}
          height={230}
          className="absolute inset-0 pointer-events-none"
        />

        <svg
          viewBox="0 0 220 220"
          className="w-[210px] h-[210px] pointer-events-none"
        >
          <defs>
            <linearGradient id="ultronGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00D4FF" />
              <stop offset="50%" stopColor="#0A84FF" />
              <stop offset="100%" stopColor="#FF6B00" />
            </linearGradient>
          </defs>

          {/* Outer segmented ring */}
          <circle
            cx="110"
            cy="110"
            r="96"
            fill="none"
            stroke="rgba(0, 212, 255, 0.25)"
            strokeWidth="1.5"
            strokeDasharray="14 8 4 8"
            className={phase === 'thinking' ? 'animate-spin-fast' : 'animate-spin-slow'}
          />

          {/* Counter-rotating orange arc */}
          <circle
            cx="110"
            cy="110"
            r="84"
            fill="none"
            stroke="rgba(255, 107, 0, 0.55)"
            strokeWidth="2.5"
            strokeDasharray="42 28 18 28"
            className="animate-spin-reverse"
          />

          {/* Inner gradient ring */}
          <circle
            cx="110"
            cy="110"
            r="58"
            fill="none"
            stroke="url(#ultronGrad)"
            strokeWidth="2"
            opacity="0.8"
          />
        </svg>

        {/* Center Tactile Button */}
        <button
          type="button"
          onClick={onOrbClick}
          title={meta.hint}
          style={{
            transform: `scale(${scale})`,
            boxShadow: `0 0 32px ${meta.glowColor}, inset 0 0 22px rgba(0, 212, 255, 0.2)`,
          }}
          className="relative z-10 w-[104px] h-[104px] rounded-full border border-[#00d4ff]/50 bg-gradient-to-br from-[#0a1830] via-[#071122] to-[#1a0d05] flex flex-col items-center justify-center gap-1 cursor-pointer transition-transform duration-100 hover:border-[#ff8c24]"
        >
          {phase === 'listening' ? (
            <Mic className="w-7 h-7 text-[#00d4ff] animate-pulse" />
          ) : phase === 'speaking' ? (
            <Square className="w-6 h-6 text-[#ff7b1c] fill-[#ff7b1c]/30" />
          ) : phase === 'thinking' ? (
            <Sparkles className="w-7 h-7 text-[#ff9a2e] animate-spin" />
          ) : (
            <MicOff className="w-7 h-7 text-[#8ea7c7]" />
          )}
          <span className="font-display text-[10px] tracking-[0.18em] text-[#eef6ff]">
            {phase === 'listening'
              ? 'LISTEN'
              : phase === 'speaking'
                ? 'STOP'
                : phase === 'thinking'
                  ? 'SYNC'
                  : 'SPEAK'}
          </span>
        </button>
      </div>

      {/* Live subtitle or status hint */}
      <div className="w-full text-center min-h-[36px] flex flex-col items-center justify-center px-2 z-10">
        {interimTranscript ? (
          <p className="text-xs text-[#00d4ff] font-medium bg-[#00d4ff]/10 border border-[#00d4ff]/30 rounded-lg px-3 py-1.5 max-w-full truncate">
            “{interimTranscript}”
          </p>
        ) : micError ? (
          <p className="text-[11px] text-[#ff9a2e]">{micError}</p>
        ) : (
          <p className="text-[11px] text-[#8ea7c7]">{meta.hint}</p>
        )}
      </div>

      {/* Quick voice prompt chips */}
      <div className="w-full flex flex-wrap gap-1.5 justify-center mt-2 z-10">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => onQuickPrompt(prompt)}
            className="text-[11px] px-2.5 py-1 rounded-full border border-[#00d4ff]/20 bg-[#071326]/80 text-[#9fc0e6] hover:border-[#ff7b1c]/60 hover:text-[#fff2e6] hover:bg-[#ff6b00]/15 transition cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
};
