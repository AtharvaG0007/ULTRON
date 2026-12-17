import React, { useEffect, useState } from 'react';
import {
  Activity,
  Brain,
  Calendar,
  Cpu,
  Database,
  Radio,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AssistantPhase, SystemHealth } from '../types/ultron';

interface HudHeaderProps {
  health: SystemHealth | null;
  phase: AssistantPhase;
  handsFreeLoop: boolean;
  onToggleHandsFree: () => void;
  voiceMuted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
}

export const HudHeader: React.FC<HudHeaderProps> = ({
  health,
  phase,
  handsFreeLoop,
  onToggleHandsFree,
  voiceMuted,
  onToggleMute,
  onOpenSettings,
}) => {
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString());

  useEffect(() => {
    const id = setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(id);
  }, []);

  const brainOk = health?.brain.configured ?? false;
  const voiceOk = health?.voice.configured ?? false;

  return (
    <header className="relative z-10 px-4 pt-3 pb-2">
      <div className="hud-panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Brand Identity */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#ff6b00]/30 to-[#00d4ff]/25 border border-[#ff7b1c]/50 flex items-center justify-center shadow-[0_0_18px_rgba(255,107,0,0.28)]">
            <Activity className="w-5 h-5 text-[#ff8c24]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-base font-bold tracking-[0.22em] text-white m-0">
                ULTRON
              </h1>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#00d4ff]/15 text-[#00d4ff] border border-[#00d4ff]/30">
                NEURAL OS
              </span>
            </div>
            <p className="text-[11px] font-mono text-[#8ea7c7] m-0">
              STATUS: <span className="text-[#ff9a2e] uppercase">{phase}</span> // GEMINI + ELEVENLABS
            </p>
          </div>
        </div>

        {/* Module Telemetry Pills */}
        <div className="hidden xl:flex items-center gap-2 font-mono text-[11px]">
          <span
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border ${
              brainOk
                ? 'border-[#00d4ff]/35 bg-[#00d4ff]/10 text-[#9deeff]'
                : 'border-[#ff6b00]/40 bg-[#ff6b00]/10 text-[#ffb37c]'
            }`}
          >
            <Brain className="w-3.5 h-3.5" />
            {brainOk ? health?.brain.model : 'GEMINI KEY NEEDED'}
          </span>

          <span
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border ${
              voiceOk
                ? 'border-[#ff7b1c]/40 bg-[#ff6b00]/12 text-[#ffc08c]'
                : 'border-[#566e8d]/40 bg-[#0a1324] text-[#8ea7c7]'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            {voiceOk ? `VOICE: ${health?.voice.voice_id.slice(0, 8)}...` : 'BROWSER TTS FALLBACK'}
          </span>

          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#00d4ff]/25 bg-[#0a1324] text-[#8ea7c7]">
            <Database className="w-3.5 h-3.5 text-[#00d4ff]" />
            MEMORIES: {health?.memory_count ?? 0}
          </span>

          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#00d4ff]/25 bg-[#0a1324] text-[#8ea7c7]">
            <Calendar className="w-3.5 h-3.5 text-[#ff8c24]" />
            {health?.calendar_meet.mode === 'google_oauth' ? 'GOOGLE MEET LIVE' : 'LOCAL MEET HUB'}
          </span>

          <span
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border ${
              health?.system_access?.enabled
                ? 'border-[#ff7b1c]/40 bg-[#ff6b00]/12 text-[#ffc08c]'
                : 'border-[#566e8d]/40 bg-[#0a1324] text-[#8ea7c7]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            {health?.system_access?.enabled ? 'DEVICE ACCESS ON' : 'DEVICE LOCKED'}
          </span>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline font-mono text-xs text-[#00d4ff] px-2.5 py-1 rounded-md bg-[#040a16] border border-[#00d4ff]/20">
            {clock}
          </span>

          <button
            type="button"
            onClick={onToggleHandsFree}
            className={`hud-btn ${handsFreeLoop ? 'hud-btn-orange' : ''}`}
            title="Automatically re-arm microphone after ULTRON finishes speaking"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{handsFreeLoop ? 'HANDS-FREE ON' : 'PUSH TO TALK'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="hud-btn"
            title={voiceMuted ? 'Unmute ULTRON voice' : 'Mute ULTRON voice'}
          >
            {voiceMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-[#ff7b1c]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#00d4ff]" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="hud-btn hud-btn-orange"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>CORE CONFIG</span>
          </button>
        </div>
      </div>
    </header>
  );
};
