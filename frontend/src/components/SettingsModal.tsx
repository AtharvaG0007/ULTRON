import { apiFetch } from '../api';
import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Volume2, X } from 'lucide-react';
import { ConfigSnapshot } from '../types/ultron';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: ConfigSnapshot | null;
  onSaved: () => Promise<void>;
  onTestVoice: (voiceId: string) => Promise<void>;
}

interface VoiceOption {
  voice_id: string;
  name: string;
  category?: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  config,
  onSaved,
  onTestVoice,
}) => {
  const [geminiKey, setGeminiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-3.5-flash-lite');
  const [elevenKey, setElevenKey] = useState('');
  const [voiceId, setVoiceId] = useState('5TRz5r2w9uv0vYpTSXCU');
  const [elevenModelId, setElevenModelId] = useState('eleven_multilingual_v2');
  const [youtubeKey, setYoutubeKey] = useState('');
  const [systemAccessEnabled, setSystemAccessEnabled] = useState(true);
  const [allowShellCommands, setAllowShellCommands] = useState(true);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (config) {
      setGeminiModel(config.gemini_model || 'gemini-3.5-flash-lite');
      setVoiceId(config.voice_id || '5TRz5r2w9uv0vYpTSXCU');
      setElevenModelId(config.elevenlabs_model_id || 'eleven_multilingual_v2');
      setSystemAccessEnabled(config.system_access_enabled ?? true);
      setAllowShellCommands(config.allow_shell_commands ?? true);
    }
    apiFetch('/api/voice/voices')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.voices)) {
          setVoices(data.voices);
        }
      })
      .catch(() => {});
  }, [open, config]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gemini_api_key: geminiKey.trim() || undefined,
          gemini_model: geminiModel.trim() || undefined,
          elevenlabs_api_key: elevenKey.trim() || undefined,
          voice_id: voiceId.trim() || undefined,
          elevenlabs_model_id: elevenModelId.trim() || undefined,
          youtube_api_key: youtubeKey.trim() || undefined,
          system_access_enabled: systemAccessEnabled,
          allow_shell_commands: allowShellCommands,
        }),
      });
      if (!res.ok) throw new Error('Failed to save configuration');
      setGeminiKey('');
      setElevenKey('');
      setYoutubeKey('');
      await onSaved();
      setStatusMsg('Core configuration updated.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="hud-panel hud-panel-orange w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#ff8c24]" />
            <h2 className="font-display text-sm tracking-[0.16em] text-white m-0">
              ULTRON CORE CONFIG
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8ea7c7] hover:text-white bg-transparent border-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          {/* Gemini */}
          <div className="p-3 rounded-xl bg-[#050c1b] border border-[#00d4ff]/20 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] text-[#00d4ff]">GEMINI BRAIN</span>
              <span className="font-mono text-[10px] text-[#8ea7c7]">
                {config?.gemini_configured
                  ? `ACTIVE (${config.gemini_api_key_masked})`
                  : 'NOT SET'}
              </span>
            </div>
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder={
                config?.gemini_configured
                  ? 'Enter new GEMINI_API_KEY to replace...'
                  : 'Paste GEMINI_API_KEY...'
              }
              className="hud-input font-mono"
            />
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="hud-input font-mono"
            >
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast Voice)</option>
              <option value="gemini-3.8-flash">gemini-3.8-flash (Balanced)</option>
              <option value="gemini-4-carbon">gemini-4-carbon (Next-Gen)</option>
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Deep Reasoning)</option>
            </select>
          </div>

          {/* ElevenLabs */}
          <div className="p-3 rounded-xl bg-[#050c1b] border border-[#ff7b1c]/30 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] text-[#ff9a2e]">ELEVENLABS VOICE</span>
              <span className="font-mono text-[10px] text-[#8ea7c7]">
                {config?.elevenlabs_configured
                  ? `ACTIVE (${config.elevenlabs_api_key_masked})`
                  : 'FALLBACK TO BROWSER TTS'}
              </span>
            </div>
            <input
              type="password"
              value={elevenKey}
              onChange={(e) => setElevenKey(e.target.value)}
              placeholder={
                config?.elevenlabs_configured
                  ? 'Enter new ELEVENLABS_API_KEY to replace...'
                  : 'Paste ELEVENLABS_API_KEY...'
              }
              className="hud-input font-mono"
            />

            <div className="space-y-1">
              <label className="font-mono text-[10px] text-[#8ea7c7]">PRESET OR ACCOUNT VOICE</label>
              <select
                value={voices.some((v) => v.voice_id === voiceId) ? voiceId : ''}
                onChange={(e) => {
                  if (e.target.value) setVoiceId(e.target.value);
                }}
                className="hud-input font-mono"
              >
                <option value="">Custom VOICE_ID below</option>
                {voices.map((v) => (
                  <option key={v.voice_id} value={v.voice_id}>
                    {v.name} ({v.voice_id.slice(0, 8)}...)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
                placeholder="VOICE_ID (e.g. 5TRz5r2w9uv0vYpTSXCU)"
                className="hud-input font-mono flex-1"
              />
              <button
                type="button"
                onClick={() => onTestVoice(voiceId)}
                className="hud-btn shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" />
                TEST
              </button>
            </div>
          </div>

          {/* Optional YouTube & Google Calendar */}
          <div className="p-3 rounded-xl bg-[#050c1b] border border-white/10 space-y-2">
            <div className="font-display text-[11px] text-[#dceeff]">
              OPTIONAL INTEGRATIONS
            </div>
            <input
              type="password"
              value={youtubeKey}
              onChange={(e) => setYoutubeKey(e.target.value)}
              placeholder={
                config?.youtube_configured
                  ? `YouTube Data API Key (${config.youtube_api_key_masked})`
                  : 'Optional YOUTUBE_API_KEY (zero-key search works without it)'
              }
              className="hud-input font-mono"
            />
            <div className="text-[11px] text-[#8ea7c7] font-mono leading-relaxed">
              Google Calendar &amp; Meet:{' '}
              <span className="text-[#00d4ff]">
                {config?.google_calendar.mode === 'google_oauth'
                  ? 'Connected via OAuth2 token.json'
                  : 'Local Calendar + Meet Launcher active (place credentials.json in backend/ and run authorize_google.py for live Google Calendar sync)'}
              </span>
            </div>
          </div>

          {/* Device & System Permissions */}
          <div className="p-3 rounded-xl bg-[#050c1b] border border-[#ff7b1c]/30 space-y-2">
            <div className="font-display text-[11px] text-[#ff9a2e]">
              DEVICE &amp; SYSTEM ACCESS
            </div>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-xs text-[#dceeff]">
              <span>Full Device Control (Apps, Files, Processes, OS Actions)</span>
              <input
                type="checkbox"
                checked={systemAccessEnabled}
                onChange={(e) => setSystemAccessEnabled(e.target.checked)}
                className="accent-[#ff6b00] w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between gap-2 cursor-pointer text-xs text-[#dceeff]">
              <span>Allow PowerShell Command Execution</span>
              <input
                type="checkbox"
                checked={allowShellCommands}
                onChange={(e) => setAllowShellCommands(e.target.checked)}
                className="accent-[#00d4ff] w-4 h-4"
              />
            </label>
          </div>

          {statusMsg && (
            <div className="flex items-center gap-2 text-xs text-[#00d4ff] font-mono">
              <CheckCircle2 className="w-4 h-4" />
              {statusMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="hud-btn">
              CLOSE
            </button>
            <button type="submit" disabled={saving} className="hud-btn hud-btn-orange">
              {saving ? 'SAVING...' : 'SAVE CONFIGURATION'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
