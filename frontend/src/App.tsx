import { apiFetch } from './api';
import { useCallback, useEffect, useState } from 'react';
import { ArcCore } from './components/ArcCore';
import { HudHeader } from './components/HudHeader';
import { SettingsModal } from './components/SettingsModal';
import { ToolDeck } from './components/ToolDeck';
import { TranscriptFeed } from './components/TranscriptFeed';
import { useVoiceEngine } from './hooks/useVoiceEngine';
import {
  AssistantPhase,
  CalendarEvent,
  ChatMessage,
  ConfigSnapshot,
  DeckTab,
  DirectoryEntry,
  MemoryItem,
  StockResearchData,
  SystemHealth,
  SystemStats,
  YouTubeVideo,
} from './types/ultron';

export function App() {
  const [phase, setPhase] = useState<AssistantPhase>('idle');
  const [handsFreeLoop, setHandsFreeLoop] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [config, setConfig] = useState<ConfigSnapshot | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [activeTab, setActiveTab] = useState<DeckTab>('stocks');
  const [stockData, setStockData] = useState<StockResearchData | null>(null);
  const [stockComparison, setStockComparison] = useState<Array<Record<string, unknown>> | null>(null);
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [selectedVideo, setSelectedVideo] = useState<YouTubeVideo | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null);
  const [currentDir, setCurrentDir] = useState('');
  const [dirEntries, setDirEntries] = useState<DirectoryEntry[]>([]);
  const [filePreview, setFilePreview] = useState<{ path: string; content: string } | null>(null);
  const [screenshotFilename, setScreenshotFilename] = useState<string | null>(null);

  const refreshSystemState = useCallback(async () => {
    try {
      const [hRes, cRes, mRes, calRes, histRes, sysRes, dirRes] = await Promise.all([
        apiFetch('/api/health'),
        apiFetch('/api/config'),
        apiFetch('/api/memory'),
        apiFetch('/api/tools/calendar'),
        apiFetch('/api/history?limit=24'),
        apiFetch('/api/tools/system/stats'),
        apiFetch('/api/tools/system/files?path=~'),
      ]);
      if (hRes.ok) setHealth(await hRes.json());
      if (cRes.ok) setConfig(await cRes.json());
      if (mRes.ok) {
        const mData = await mRes.json();
        setMemories(mData.memories || []);
      }
      if (calRes.ok) {
        const calData = await calRes.json();
        setEvents(calData.events || []);
      }
      if (sysRes.ok) {
        setSystemStats(await sysRes.json());
      }
      if (dirRes.ok) {
        const dData = await dirRes.json();
        if (dData.status === 'ok') {
          setCurrentDir(dData.path || '');
          setDirEntries(dData.entries || []);
        }
      }
      if (histRes.ok) {
        const histData = await histRes.json();
        const mapped: ChatMessage[] = (histData.messages || []).map(
          (m: { id: number; role: 'user' | 'assistant'; content: string; tool_events?: ChatMessage['tool_events']; created_at?: string }) => ({
            id: String(m.id),
            role: m.role,
            content: m.content,
            tool_events: m.tool_events,
            created_at: m.created_at,
          })
        );
        setMessages(mapped);
      }
    } catch {
      // Backend might still be starting
    }
  }, []);

  useEffect(() => {
    refreshSystemState();
  }, [refreshSystemState]);

  const applyToolResultToDeck = useCallback(
    (toolName: string, result: Record<string, unknown>) => {
      if (toolName === 'research_stock') {
        setStockComparison(null);
        setStockData(result as unknown as StockResearchData);
        setActiveTab('stocks');
      } else if (toolName === 'compare_stocks') {
        setStockData(null);
        setStockComparison((result.comparison as Array<Record<string, unknown>>) || []);
        setActiveTab('stocks');
      } else if (toolName === 'search_youtube') {
        const vids = (result.videos as YouTubeVideo[]) || [];
        setVideos(vids);
        if (vids.length > 0) setSelectedVideo(vids[0]);
        setActiveTab('youtube');
      } else if (
        toolName === 'list_calendar_events' ||
        toolName === 'create_calendar_event' ||
        toolName === 'start_meet_call'
      ) {
        if (Array.isArray(result.events)) {
          setEvents(result.events as CalendarEvent[]);
        } else {
          apiFetch('/api/tools/calendar')
            .then((r) => r.json())
            .then((d) => setEvents(d.events || []))
            .catch(() => {});
        }
        setActiveTab('calendar');
      } else if (
        toolName === 'save_memory' ||
        toolName === 'recall_memory' ||
        toolName === 'delete_memory'
      ) {
        apiFetch('/api/memory')
          .then((r) => r.json())
          .then((d) => setMemories(d.memories || []))
          .catch(() => {});
        setActiveTab('memory');
      } else if (
        toolName === 'get_system_stats' ||
        toolName === 'list_directory' ||
        toolName === 'search_files' ||
        toolName === 'read_local_file' ||
        toolName === 'write_local_file' ||
        toolName === 'launch_application' ||
        toolName === 'manage_process' ||
        toolName === 'system_control_action' ||
        toolName === 'run_powershell'
      ) {
        if (toolName === 'get_system_stats' && result.status === 'ok') {
          setSystemStats(result as unknown as SystemStats);
        } else if (toolName === 'list_directory' && result.status === 'ok') {
          setCurrentDir(String(result.path || ''));
          setDirEntries((result.entries as DirectoryEntry[]) || []);
        } else if (toolName === 'read_local_file' && result.status === 'ok') {
          setFilePreview({
            path: String(result.path || ''),
            content: String(result.content || ''),
          });
        } else if (toolName === 'system_control_action' && result.filename) {
          setScreenshotFilename(String(result.filename));
        }
        setActiveTab('system');
      }
    },
    []
  );

  const handleDirectiveRef = useCallback(async (text: string) => {
    await sendDirective(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    interimTranscript,
    audioLevel,
    voiceEngineLabel,
    micError,
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
  } = useVoiceEngine({
    onFinalTranscript: handleDirectiveRef,
    phase,
    setPhase,
    handsFreeLoop,
    voiceMuted,
  });

  const sendDirective = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const userMsg: ChatMessage = {
      id: `local-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setPhase('thinking');

    try {
      const res = await apiFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, session_id: 'default' }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `HTTP ${res.status}`);
      }

      const data = await res.json();
      const assistantMsg: ChatMessage = {
        id: `local-a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        tool_events: data.tool_events || [],
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (Array.isArray(data.tool_events)) {
        for (const ev of data.tool_events) {
          applyToolResultToDeck(ev.tool, ev.result);
        }
      }

      refreshSystemState();
      await speakText(data.spoken_text || data.reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Request failed';
      setMessages((prev) => [
        ...prev,
        {
          id: `local-err-${Date.now()}`,
          role: 'assistant',
          content: `System fault: ${msg}`,
        },
      ]);
      setPhase('idle');
    }
  };

  const handleOrbClick = () => {
    if (phase === 'speaking') {
      stopSpeaking();
      return;
    }
    if (phase === 'listening') {
      stopListening();
      return;
    }
    if (phase === 'idle') {
      startListening();
    }
  };

  // Spacebar shortcut for push-to-talk when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      handleOrbClick();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Direct Tool Deck handlers
  const handleSearchStock = async (symbol: string, period = '1mo') => {
    const res = await apiFetch(`/api/tools/stocks/${encodeURIComponent(symbol)}?period=${period}`);
    const data = await res.json();
    setStockComparison(null);
    setStockData(data);
  };

  const handleSearchYoutube = async (query: string) => {
    const res = await apiFetch(`/api/tools/youtube?q=${encodeURIComponent(query)}&max_results=6`);
    const data = await res.json();
    const vids = (data.videos as YouTubeVideo[]) || [];
    setVideos(vids);
    if (vids.length > 0) setSelectedVideo(vids[0]);
  };

  const handleRefreshCalendar = async () => {
    const res = await apiFetch('/api/tools/calendar');
    const data = await res.json();
    setEvents(data.events || []);
  };

  const handleCreateEvent = async (payload: {
    title: string;
    start_time: string;
    duration_minutes: number;
    include_meet_link: boolean;
  }) => {
    await apiFetch('/api/tools/calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await handleRefreshCalendar();
  };

  const handleStartInstantMeet = async (topic: string) => {
    const res = await apiFetch('/api/tools/meet/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic }),
    });
    const data = await res.json();
    await handleRefreshCalendar();
    if (data.meet_link) {
      window.open(data.meet_link, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDeleteEvent = async (id: string) => {
    await apiFetch(`/api/tools/calendar/${id}`, { method: 'DELETE' });
    await handleRefreshCalendar();
  };

  const handleSearchMemories = async (q: string) => {
    const res = await apiFetch(`/api/memory?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    setMemories(data.memories || []);
  };

  const handleAddMemory = async (content: string, category: string, importance: number) => {
    await apiFetch('/api/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, category, importance }),
    });
    await handleSearchMemories('');
    refreshSystemState();
  };

  const handleDeleteMemory = async (id: number) => {
    await apiFetch(`/api/memory/${id}`, { method: 'DELETE' });
    await handleSearchMemories('');
    refreshSystemState();
  };

  const handleClearHistory = async () => {
    await apiFetch('/api/history', { method: 'DELETE' });
    setMessages([]);
  };

  const handleRefreshSystemStats = async () => {
    const res = await apiFetch('/api/tools/system/stats');
    if (res.ok) setSystemStats(await res.json());
  };

  const handleBrowseDir = async (path: string) => {
    const res = await apiFetch(`/api/tools/system/files?path=${encodeURIComponent(path)}`);
    const data = await res.json();
    if (data.status === 'ok') {
      setCurrentDir(data.path || '');
      setDirEntries(data.entries || []);
    }
  };

  const handleReadFile = async (path: string) => {
    const res = await apiFetch(`/api/tools/system/read?path=${encodeURIComponent(path)}`);
    const data = await res.json();
    if (data.status === 'ok') {
      setFilePreview({ path: data.path, content: data.content });
    }
  };

  const handleLaunchApp = async (target: string) => {
    await apiFetch('/api/tools/system/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target }),
    });
    await handleRefreshSystemStats();
  };

  const handleSystemAction = async (action: string) => {
    const res = await apiFetch('/api/tools/system/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (data.filename) setScreenshotFilename(data.filename);
  };

  const handleRunShell = async (command: string) => {
    const res = await apiFetch('/api/tools/system/shell', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });
    return await res.json();
  };

  const handleKillProcess = async (pid: number) => {
    await apiFetch('/api/tools/system/process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'kill', pid }),
    });
    await handleRefreshSystemStats();
  };

  return (
    <div className="ultron-backdrop">
      <div className="ultron-grid-overlay" />

      <HudHeader
        health={health}
        phase={phase}
        handsFreeLoop={handsFreeLoop}
        onToggleHandsFree={() => setHandsFreeLoop((v) => !v)}
        voiceMuted={voiceMuted}
        onToggleMute={() => {
          if (!voiceMuted) stopSpeaking();
          setVoiceMuted((v) => !v);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Main Tactical Grid */}
      <main className="relative z-10 flex-1 min-h-0 px-4 pb-4 pt-1 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left/Center Voice Core + Transcript */}
        <section className="lg:col-span-7 flex flex-col gap-4 min-h-0">
          <ArcCore
            phase={phase}
            audioLevel={audioLevel}
            interimTranscript={interimTranscript}
            micError={micError}
            voiceEngineLabel={voiceEngineLabel}
            onOrbClick={handleOrbClick}
            onQuickPrompt={sendDirective}
          />
          <TranscriptFeed
            messages={messages}
            phase={phase}
            onSendMessage={sendDirective}
            onToggleMic={handleOrbClick}
            onClearHistory={handleClearHistory}
            onInspectTool={applyToolResultToDeck}
          />
        </section>

        {/* Right Interactive Tool Deck */}
        <section className="lg:col-span-5 min-h-[420px] lg:min-h-0">
          <ToolDeck
            activeTab={activeTab}
            onTabChange={setActiveTab}
            stockData={stockData}
            stockComparison={stockComparison}
            onSearchStock={handleSearchStock}
            videos={videos}
            selectedVideo={selectedVideo}
            onSelectVideo={setSelectedVideo}
            onSearchYoutube={handleSearchYoutube}
            events={events}
            onRefreshCalendar={handleRefreshCalendar}
            onCreateEvent={handleCreateEvent}
            onStartInstantMeet={handleStartInstantMeet}
            onDeleteEvent={handleDeleteEvent}
            memories={memories}
            onSearchMemories={handleSearchMemories}
            onAddMemory={handleAddMemory}
            onDeleteMemory={handleDeleteMemory}
            systemStats={systemStats}
            onRefreshSystemStats={handleRefreshSystemStats}
            currentDir={currentDir}
            dirEntries={dirEntries}
            onBrowseDir={handleBrowseDir}
            filePreview={filePreview}
            onReadFile={handleReadFile}
            onLaunchApp={handleLaunchApp}
            onSystemAction={handleSystemAction}
            onRunShell={handleRunShell}
            onKillProcess={handleKillProcess}
            screenshotFilename={screenshotFilename}
          />
        </section>
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={config}
        onSaved={refreshSystemState}
        onTestVoice={(vid) =>
          speakText('ULTRON neural voice systems online. All tactical modules standing by.', vid)
        }
      />
    </div>
  );
}

export default App;
