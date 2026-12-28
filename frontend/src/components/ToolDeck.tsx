import React, { useMemo, useState } from 'react';
import { apiUrl } from '../api';
import {
  Calendar,
  Camera,
  Cpu,
  Database,
  ExternalLink,
  FileText,
  Folder,
  Play,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Video,
  Youtube,
} from 'lucide-react';
import {
  CalendarEvent,
  DeckTab,
  DirectoryEntry,
  MemoryItem,
  StockResearchData,
  SystemStats,
  YouTubeVideo,
} from '../types/ultron';

interface ToolDeckProps {
  activeTab: DeckTab;
  onTabChange: (tab: DeckTab) => void;
  stockData: StockResearchData | null;
  stockComparison: Array<Record<string, unknown>> | null;
  onSearchStock: (symbol: string, period?: string) => Promise<void>;
  videos: YouTubeVideo[];
  selectedVideo: YouTubeVideo | null;
  onSelectVideo: (video: YouTubeVideo) => void;
  onSearchYoutube: (query: string) => Promise<void>;
  events: CalendarEvent[];
  onRefreshCalendar: () => Promise<void>;
  onCreateEvent: (payload: {
    title: string;
    start_time: string;
    duration_minutes: number;
    include_meet_link: boolean;
  }) => Promise<void>;
  onStartInstantMeet: (topic: string) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
  memories: MemoryItem[];
  onSearchMemories: (query: string) => Promise<void>;
  onAddMemory: (content: string, category: string, importance: number) => Promise<void>;
  onDeleteMemory: (id: number) => Promise<void>;
  systemStats: SystemStats | null;
  onRefreshSystemStats: () => Promise<void>;
  currentDir: string;
  dirEntries: DirectoryEntry[];
  onBrowseDir: (path: string) => Promise<void>;
  filePreview: { path: string; content: string } | null;
  onReadFile: (path: string) => Promise<void>;
  onLaunchApp: (target: string) => Promise<void>;
  onSystemAction: (action: string) => Promise<void>;
  onRunShell: (command: string) => Promise<{ status: string; stdout?: string; stderr?: string; error?: string }>;
  onKillProcess: (pid: number) => Promise<void>;
  screenshotFilename: string | null;
}

function formatMarketCap(cap?: number | null): string {
  if (!cap) return '—';
  if (cap >= 1e12) return `$${(cap / 1e12).toFixed(2)}T`;
  if (cap >= 1e9) return `$${(cap / 1e9).toFixed(2)}B`;
  if (cap >= 1e6) return `$${(cap / 1e6).toFixed(2)}M`;
  return `$${cap.toLocaleString()}`;
}

export const ToolDeck: React.FC<ToolDeckProps> = ({
  activeTab,
  onTabChange,
  stockData,
  stockComparison,
  onSearchStock,
  videos,
  selectedVideo,
  onSelectVideo,
  onSearchYoutube,
  events,
  onCreateEvent,
  onStartInstantMeet,
  onDeleteEvent,
  memories,
  onSearchMemories,
  onAddMemory,
  onDeleteMemory,
  systemStats,
  onRefreshSystemStats,
  currentDir,
  dirEntries,
  onBrowseDir,
  filePreview,
  onReadFile,
  onLaunchApp,
  onSystemAction,
  onRunShell,
  onKillProcess,
  screenshotFilename,
}) => {
  const [tickerInput, setTickerInput] = useState('NVDA');
  const [stockLoading, setStockLoading] = useState(false);

  const [ytQuery, setYtQuery] = useState('');
  const [ytLoading, setYtLoading] = useState(false);

  const [eventTitle, setEventTitle] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventDuration, setEventDuration] = useState(30);
  const [meetTopic, setMeetTopic] = useState('ULTRON Tactical Sync');

  const [memQuery, setMemQuery] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memCategory, setMemCategory] = useState('fact');
  const [memImportance, setMemImportance] = useState(4);

  const [appTarget, setAppTarget] = useState('');
  const [pathInput, setPathInput] = useState('~');
  const [shellCmd, setShellCmd] = useState('');
  const [shellOutput, setShellOutput] = useState<string | null>(null);
  const [shellRunning, setShellRunning] = useState(false);

  const chartSvg = useMemo(() => {
    const history = stockData?.history || [];
    if (history.length < 2) return null;
    const width = 440;
    const height = 140;
    const padX = 8;
    const padY = 14;
    const prices = history.map((h) => h.close);
    const minP = Math.min(...prices);
    const maxP = Math.max(...prices);
    const span = maxP - minP || 1;

    const points = history.map((pt, idx) => {
      const x = padX + (idx / (history.length - 1)) * (width - padX * 2);
      const y = height - padY - ((pt.close - minP) / span) * (height - padY * 2);
      return { x, y, pt };
    });

    const linePath = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height - padY} L ${points[0].x.toFixed(1)} ${height - padY} Z`;
    const isPositive = (stockData?.change ?? 0) >= 0;

    return { width, height, linePath, areaPath, minP, maxP, isPositive, points };
  }, [stockData]);

  const tabs: Array<{ id: DeckTab; label: string; icon: React.ReactNode }> = [
    { id: 'stocks', label: 'STOCKS', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'youtube', label: 'YOUTUBE', icon: <Youtube className="w-3.5 h-3.5" /> },
    { id: 'calendar', label: 'MEET', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'memory', label: 'MEMORY', icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'system', label: 'SYSTEM', icon: <Cpu className="w-3.5 h-3.5" /> },
  ];

  const handleStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tickerInput.trim()) return;
    setStockLoading(true);
    try {
      await onSearchStock(tickerInput.trim());
    } finally {
      setStockLoading(false);
    }
  };

  const handleYtSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytQuery.trim()) return;
    setYtLoading(true);
    try {
      await onSearchYoutube(ytQuery.trim());
    } finally {
      setYtLoading(false);
    }
  };

  const handleCreateEventSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    await onCreateEvent({
      title: eventTitle.trim(),
      start_time: eventTime ? new Date(eventTime).toISOString() : new Date(Date.now() + 3600000).toISOString(),
      duration_minutes: eventDuration,
      include_meet_link: true,
    });
    setEventTitle('');
    setEventTime('');
  };

  const handleAddMemorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memContent.trim()) return;
    await onAddMemory(memContent.trim(), memCategory, memImportance);
    setMemContent('');
  };

  return (
    <aside className="hud-panel hud-corner-accent flex flex-col h-full overflow-hidden">
      {/* Tab Bar */}
      <div className="grid grid-cols-5 border-b border-[#00d4ff]/15 bg-[#040a16]/70">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`py-3 px-2 flex items-center justify-center gap-1.5 font-display text-[10px] tracking-[0.12em] cursor-pointer border-0 border-b-2 transition ${
                active
                  ? 'bg-[#0b1830] text-[#ff9a2e] border-[#ff6b00]'
                  : 'bg-transparent text-[#8ea7c7] border-transparent hover:text-[#00d4ff] hover:bg-[#071224]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* === STOCK RESEARCH === */}
        {activeTab === 'stocks' && (
          <div className="space-y-4">
            <form onSubmit={handleStockSubmit} className="flex gap-2">
              <input
                type="text"
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                placeholder="Ticker (e.g. NVDA, AAPL, TSLA)..."
                className="hud-input flex-1 font-mono"
              />
              <button type="submit" disabled={stockLoading} className="hud-btn hud-btn-orange">
                <Search className="w-3.5 h-3.5" />
                {stockLoading ? 'SCAN...' : 'SCAN'}
              </button>
            </form>

            {stockData && stockData.status === 'ok' ? (
              <div className="space-y-3">
                {/* Quote Header */}
                <div className="p-3.5 rounded-xl bg-[#050c1b] border border-[#00d4ff]/25 flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-lg font-bold text-white">
                        {stockData.symbol}
                      </span>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#00d4ff]/15 text-[#00d4ff]">
                        {stockData.exchange || 'MARKET'}
                      </span>
                    </div>
                    <p className="text-xs text-[#8ea7c7] m-0 mt-0.5">{stockData.name}</p>
                    {stockData.sector && (
                      <p className="text-[10px] font-mono text-[#566e8d] m-0 mt-1">
                        {stockData.sector} // {stockData.industry}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-xl font-bold text-white">
                      ${stockData.price?.toFixed(2) ?? '—'}
                    </div>
                    {stockData.change !== null && stockData.change !== undefined && (
                      <div
                        className={`inline-flex items-center gap-1 font-mono text-xs font-semibold ${
                          stockData.change >= 0 ? 'text-[#00d4ff]' : 'text-[#ff7b1c]'
                        }`}
                      >
                        {stockData.change >= 0 ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        )}
                        {stockData.change >= 0 ? '+' : ''}
                        {stockData.change.toFixed(2)} ({stockData.change_percent?.toFixed(2)}%)
                      </div>
                    )}
                  </div>
                </div>

                {/* Period Buttons */}
                <div className="flex gap-1.5 justify-end">
                  {['5d', '1mo', '3mo', '6mo', '1y'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onSearchStock(stockData.symbol, p)}
                      className={`font-mono text-[10px] px-2 py-1 rounded border cursor-pointer ${
                        stockData.period === p
                          ? 'border-[#ff7b1c] bg-[#ff6b00]/20 text-[#ffb880]'
                          : 'border-[#00d4ff]/20 bg-[#050c1b] text-[#8ea7c7] hover:border-[#00d4ff]/50'
                      }`}
                    >
                      {p.toUpperCase()}
                    </button>
                  ))}
                </div>

                {/* SVG Area Chart */}
                {chartSvg && (
                  <div className="p-3 rounded-xl bg-[#040a16] border border-[#00d4ff]/20">
                    <div className="flex justify-between text-[10px] font-mono text-[#8ea7c7] mb-1">
                      <span>HIGH: ${chartSvg.maxP.toFixed(2)}</span>
                      <span className="text-[#ff9a2e]">{stockData.period?.toUpperCase()} TRAJECTORY</span>
                      <span>LOW: ${chartSvg.minP.toFixed(2)}</span>
                    </div>
                    <svg viewBox={`0 0 ${chartSvg.width} ${chartSvg.height}`} className="w-full h-[135px]">
                      <defs>
                        <linearGradient id="stockFill" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor={chartSvg.isPositive ? '#00D4FF' : '#FF6B00'}
                            stopOpacity="0.42"
                          />
                          <stop
                            offset="100%"
                            stopColor={chartSvg.isPositive ? '#00D4FF' : '#FF6B00'}
                            stopOpacity="0.0"
                          />
                        </linearGradient>
                      </defs>
                      <path d={chartSvg.areaPath} fill="url(#stockFill)" />
                      <path
                        d={chartSvg.linePath}
                        fill="none"
                        stroke={chartSvg.isPositive ? '#00D4FF' : '#FF7B1C'}
                        strokeWidth="2.2"
                      />
                    </svg>
                  </div>
                )}

                {/* Metrics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="p-2.5 rounded-lg bg-[#050c1b] border border-white/10">
                    <div className="text-[#566e8d] text-[10px]">MKT CAP</div>
                    <div className="text-white font-semibold">{formatMarketCap(stockData.market_cap)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#050c1b] border border-white/10">
                    <div className="text-[#566e8d] text-[10px]">P/E RATIO</div>
                    <div className="text-white font-semibold">
                      {stockData.pe_ratio ? stockData.pe_ratio.toFixed(2) : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#050c1b] border border-white/10">
                    <div className="text-[#566e8d] text-[10px]">ANALYST CALL</div>
                    <div className="text-[#ff9a2e] font-semibold uppercase">
                      {stockData.recommendation || '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#050c1b] border border-white/10">
                    <div className="text-[#566e8d] text-[10px]">52W HIGH</div>
                    <div className="text-white font-semibold">
                      {stockData.fifty_two_week_high ? `$${stockData.fifty_two_week_high.toFixed(2)}` : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#050c1b] border border-white/10">
                    <div className="text-[#566e8d] text-[10px]">52W LOW</div>
                    <div className="text-white font-semibold">
                      {stockData.fifty_two_week_low ? `$${stockData.fifty_two_week_low.toFixed(2)}` : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#050c1b] border border-white/10">
                    <div className="text-[#566e8d] text-[10px]">TARGET MEAN</div>
                    <div className="text-[#00d4ff] font-semibold">
                      {stockData.target_mean_price ? `$${stockData.target_mean_price.toFixed(2)}` : '—'}
                    </div>
                  </div>
                </div>

                {/* News Headlines */}
                {stockData.news && stockData.news.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-display text-[10px] tracking-[0.14em] text-[#8ea7c7]">
                      MARKET INTEL
                    </div>
                    {stockData.news.map((item, idx) => (
                      <a
                        key={idx}
                        href={item.url || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="block p-2.5 rounded-lg bg-[#050c1b]/80 border border-[#00d4ff]/15 hover:border-[#ff7b1c]/50 transition no-underline"
                      >
                        <div className="text-xs text-[#e2efff] leading-snug">{item.title}</div>
                        <div className="text-[10px] font-mono text-[#ff9a2e] mt-1 flex items-center justify-between">
                          <span>{item.publisher}</span>
                          <ExternalLink className="w-3 h-3" />
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ) : stockComparison && stockComparison.length > 0 ? (
              <div className="space-y-2">
                <div className="font-display text-[10px] tracking-[0.14em] text-[#00d4ff]">
                  EQUITY COMPARISON MATRIX
                </div>
                {stockComparison.map((row, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-[#050c1b] border border-[#00d4ff]/20 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-display text-sm text-white">{String(row.symbol)}</div>
                      <div className="text-[11px] text-[#8ea7c7]">{String(row.name || '')}</div>
                    </div>
                    <div className="text-right font-mono text-xs">
                      <div className="text-white">${String(row.price ?? '—')}</div>
                      <div className="text-[#ff9a2e]">{String(row.change_percent ?? '0')}%</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-xs text-[#8ea7c7]">
                Enter a ticker above or ask ULTRON by voice to research any stock.
              </div>
            )}
          </div>
        )}

        {/* === YOUTUBE === */}
        {activeTab === 'youtube' && (
          <div className="space-y-3">
            <form onSubmit={handleYtSubmit} className="flex gap-2">
              <input
                type="text"
                value={ytQuery}
                onChange={(e) => setYtQuery(e.target.value)}
                placeholder="Search YouTube videos..."
                className="hud-input flex-1"
              />
              <button type="submit" disabled={ytLoading} className="hud-btn hud-btn-orange">
                <Search className="w-3.5 h-3.5" />
                {ytLoading ? '...' : 'FIND'}
              </button>
            </form>

            {selectedVideo && (
              <div className="rounded-xl overflow-hidden border border-[#ff7b1c]/45 bg-[#040a16]">
                <div className="aspect-video w-full bg-black">
                  <iframe
                    src={selectedVideo.embed_url}
                    title={selectedVideo.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                <div className="p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {selectedVideo.title}
                    </div>
                    <div className="text-[10px] font-mono text-[#00d4ff] truncate">
                      {selectedVideo.channel}
                    </div>
                  </div>
                  <a
                    href={selectedVideo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="hud-btn text-[10px] shrink-0 no-underline"
                  >
                    <ExternalLink className="w-3 h-3" />
                    YT
                  </a>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {videos.length === 0 ? (
                <div className="text-center py-8 text-xs text-[#8ea7c7]">
                  Search YouTube above or ask ULTRON to pull up videos on any topic.
                </div>
              ) : (
                videos.map((v) => (
                  <div
                    key={v.video_id}
                    onClick={() => onSelectVideo(v)}
                    className={`p-2 rounded-xl border flex gap-2.5 cursor-pointer transition ${
                      selectedVideo?.video_id === v.video_id
                        ? 'bg-[#ff6b00]/12 border-[#ff7b1c]/60'
                        : 'bg-[#050c1b]/85 border-[#00d4ff]/15 hover:border-[#00d4ff]/50'
                    }`}
                  >
                    <div className="relative w-28 h-16 shrink-0 rounded-lg overflow-hidden bg-black">
                      <img
                        src={v.thumbnail}
                        alt={v.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                        <Play className="w-5 h-5 text-white fill-white/80" />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[#eef6ff] line-clamp-2 leading-snug">
                        {v.title}
                      </div>
                      <div className="text-[10px] font-mono text-[#00d4ff] mt-1 truncate">
                        {v.channel}
                      </div>
                      <div className="text-[10px] font-mono text-[#8ea7c7] mt-0.5">
                        {[v.duration, v.views].filter(Boolean).join(' • ')}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* === CALENDAR & MEET === */}
        {activeTab === 'calendar' && (
          <div className="space-y-4">
            {/* Instant Meet Card */}
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-[#ff6b00]/18 via-[#071224] to-[#00d4ff]/12 border border-[#ff7b1c]/45 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs tracking-[0.14em] text-[#ff9a2e] flex items-center gap-1.5">
                  <Video className="w-4 h-4" />
                  INSTANT GOOGLE MEET
                </span>
                <span className="font-mono text-[10px] text-[#00d4ff]">DIRECT UPLINK</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={meetTopic}
                  onChange={(e) => setMeetTopic(e.target.value)}
                  placeholder="Call topic..."
                  className="hud-input flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => onStartInstantMeet(meetTopic || 'ULTRON Meet')}
                  className="hud-btn hud-btn-orange shrink-0"
                >
                  <Video className="w-3.5 h-3.5" />
                  START MEET
                </button>
              </div>
            </div>

            {/* Quick Schedule */}
            <form
              onSubmit={handleCreateEventSubmit}
              className="p-3 rounded-xl bg-[#050c1b]/85 border border-[#00d4ff]/20 space-y-2"
            >
              <div className="font-display text-[10px] tracking-[0.14em] text-[#00d4ff]">
                SCHEDULE EVENT + MEET LINK
              </div>
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Meeting title..."
                className="hud-input text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="datetime-local"
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  className="hud-input text-xs"
                />
                <select
                  value={eventDuration}
                  onChange={(e) => setEventDuration(Number(e.target.value))}
                  className="hud-input text-xs"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={60}>60 min</option>
                </select>
              </div>
              <button type="submit" className="hud-btn w-full">
                <Plus className="w-3.5 h-3.5" />
                ADD TO CALENDAR
              </button>
            </form>

            {/* Upcoming Events */}
            <div className="space-y-2">
              <div className="font-display text-[10px] tracking-[0.14em] text-[#8ea7c7]">
                UPCOMING SCHEDULE ({events.length})
              </div>
              {events.length === 0 ? (
                <div className="text-center py-6 text-xs text-[#8ea7c7]">
                  No scheduled events. Ask ULTRON to book a meeting or launch an instant Meet.
                </div>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl bg-[#050c1b]/90 border border-[#00d4ff]/20 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white">{ev.title}</div>
                        <div className="text-[10px] font-mono text-[#00d4ff]">
                          {new Date(ev.start_time).toLocaleString()}
                        </div>
                      </div>
                      {ev.source === 'local' && (
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev.id)}
                          className="text-[#566e8d] hover:text-[#ff7b1c] bg-transparent border-0 cursor-pointer p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {ev.meet_link && (
                      <a
                        href={ev.meet_link}
                        target="_blank"
                        rel="noreferrer"
                        className="hud-btn hud-btn-orange text-[11px] py-1.5 px-2.5 inline-flex no-underline"
                      >
                        <Video className="w-3.5 h-3.5" />
                        JOIN GOOGLE MEET
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* === MEMORY CORE === */}
        {activeTab === 'memory' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={memQuery}
                onChange={(e) => {
                  setMemQuery(e.target.value);
                  onSearchMemories(e.target.value);
                }}
                placeholder="Filter persistent memories..."
                className="hud-input flex-1 text-xs"
              />
            </div>

            <form
              onSubmit={handleAddMemorySubmit}
              className="p-3 rounded-xl bg-[#050c1b]/85 border border-[#00d4ff]/20 space-y-2"
            >
              <div className="font-display text-[10px] tracking-[0.14em] text-[#ff9a2e]">
                STORE LONG-TERM MEMORY
              </div>
              <input
                type="text"
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="e.g. User prefers concise voice updates and tracks NVDA..."
                className="hud-input text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={memCategory}
                  onChange={(e) => setMemCategory(e.target.value)}
                  className="hud-input text-xs"
                >
                  <option value="fact">Fact</option>
                  <option value="preference">Preference</option>
                  <option value="project">Project</option>
                  <option value="task">Task</option>
                  <option value="person">Person</option>
                  <option value="note">Note</option>
                </select>
                <select
                  value={memImportance}
                  onChange={(e) => setMemImportance(Number(e.target.value))}
                  className="hud-input text-xs"
                >
                  <option value={5}>Priority 5 (Critical)</option>
                  <option value={4}>Priority 4 (High)</option>
                  <option value={3}>Priority 3 (Normal)</option>
                  <option value={2}>Priority 2 (Low)</option>
                </select>
              </div>
              <button type="submit" className="hud-btn hud-btn-orange w-full">
                <Plus className="w-3.5 h-3.5" />
                COMMIT TO MEMORY
              </button>
            </form>

            <div className="space-y-2">
              {memories.length === 0 ? (
                <div className="text-center py-6 text-xs text-[#8ea7c7]">
                  Memory Core empty. Tell ULTRON anything to remember, or add one above.
                </div>
              ) : (
                memories.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl bg-[#050c1b]/90 border border-[#00d4ff]/20 flex items-start justify-between gap-2"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-[#00d4ff]/15 text-[#00d4ff] uppercase">
                          {m.category}
                        </span>
                        <span className="text-[#ff9a2e]">P{m.importance}</span>
                        <span className="text-[#566e8d]">#{m.id}</span>
                      </div>
                      <p className="text-xs text-[#eef6ff] m-0 leading-relaxed">{m.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(m.id)}
                      className="text-[#566e8d] hover:text-[#ff7b1c] bg-transparent border-0 cursor-pointer p-1 shrink-0"
                      title="Delete memory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* === DEVICE SYSTEM CONTROL === */}
        {activeTab === 'system' && (
          <div className="space-y-4">
            {/* Telemetry Header + Quick OS Actions */}
            <div className="p-3 rounded-xl bg-[#050c1b] border border-[#00d4ff]/25 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-display text-xs text-white">
                    {systemStats?.hostname || 'LOCAL DEVICE'}
                  </div>
                  <div className="font-mono text-[10px] text-[#00d4ff]">
                    {systemStats ? `${systemStats.os} (${systemStats.arch})` : 'Telemetry standby'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRefreshSystemStats}
                  className="hud-btn text-[10px]"
                >
                  <RefreshCw className="w-3 h-3" />
                  SYNC
                </button>
              </div>

              {systemStats && (
                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="p-2 rounded-lg bg-[#040a16] border border-white/10">
                    <div className="flex justify-between text-[10px] text-[#8ea7c7] mb-1">
                      <span>CPU ({systemStats.cpu_cores}C)</span>
                      <span className="text-[#00d4ff]">{systemStats.cpu_percent}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#00d4ff]"
                        style={{ width: `${Math.min(100, systemStats.cpu_percent)}%` }}
                      />
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-[#040a16] border border-white/10">
                    <div className="flex justify-between text-[10px] text-[#8ea7c7] mb-1">
                      <span>RAM</span>
                      <span className="text-[#ff9a2e]">
                        {systemStats.memory.used_gb}/{systemStats.memory.total_gb} GB
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#ff6b00]"
                        style={{ width: `${Math.min(100, systemStats.memory.percent)}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Quick OS Controls */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onSystemAction('screenshot')}
                  className="hud-btn hud-btn-orange text-[10px] py-1 px-2"
                >
                  <Camera className="w-3 h-3" />
                  SCREENSHOT
                </button>
                {[
                  ['volume_up', 'VOL +'],
                  ['volume_down', 'VOL -'],
                  ['volume_mute', 'MUTE'],
                  ['media_play_pause', 'PLAY/PAUSE'],
                  ['lock_screen', 'LOCK'],
                ].map(([act, label]) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => onSystemAction(act)}
                    className="hud-btn text-[10px] py-1 px-2"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {screenshotFilename && (
              <div className="p-2 rounded-xl bg-[#040a16] border border-[#ff7b1c]/40 space-y-1.5">
                <div className="font-mono text-[10px] text-[#ff9a2e]">
                  CAPTURED: {screenshotFilename}
                </div>
                <img
                  src={apiUrl(`/api/tools/system/screenshot/${encodeURIComponent(screenshotFilename)}`)}
                  alt="Device Screenshot"
                  className="w-full rounded-lg border border-white/10"
                />
              </div>
            )}

            {/* App Launcher */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!appTarget.trim()) return;
                await onLaunchApp(appTarget.trim());
                setAppTarget('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={appTarget}
                onChange={(e) => setAppTarget(e.target.value)}
                placeholder="Launch app or path (e.g. notepad, vscode, chrome)..."
                className="hud-input flex-1 text-xs"
              />
              <button type="submit" className="hud-btn hud-btn-orange shrink-0">
                LAUNCH
              </button>
            </form>

            {/* PowerShell Terminal */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!shellCmd.trim()) return;
                setShellRunning(true);
                try {
                  const res = await onRunShell(shellCmd.trim());
                  setShellOutput(
                    res.stdout || res.stderr || res.error || JSON.stringify(res, null, 2)
                  );
                } finally {
                  setShellRunning(false);
                }
              }}
              className="p-3 rounded-xl bg-[#050c1b]/90 border border-[#ff7b1c]/30 space-y-2"
            >
              <div className="font-display text-[10px] tracking-[0.14em] text-[#ff9a2e] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" />
                POWERSHELL EXECUTION
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={shellCmd}
                  onChange={(e) => setShellCmd(e.target.value)}
                  placeholder="e.g. Get-NetIPAddress -AddressFamily IPv4 | Select IPAddress"
                  className="hud-input flex-1 font-mono text-xs"
                />
                <button type="submit" disabled={shellRunning} className="hud-btn hud-btn-orange">
                  {shellRunning ? 'RUN...' : 'RUN'}
                </button>
              </div>
              {shellOutput !== null && (
                <pre className="m-0 p-2 rounded-lg bg-[#030710] border border-white/10 text-[11px] font-mono text-[#a6e6ff] max-h-36 overflow-auto whitespace-pre-wrap">
                  {shellOutput || '(no output)'}
                </pre>
              )}
            </form>

            {/* File System Browser */}
            <div className="p-3 rounded-xl bg-[#050c1b]/90 border border-[#00d4ff]/20 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[10px] tracking-[0.14em] text-[#00d4ff]">
                  FILE SYSTEM
                </span>
                <div className="flex gap-1">
                  {['~', 'desktop', 'downloads', 'C:\\'].map((shortcut) => (
                    <button
                      key={shortcut}
                      type="button"
                      onClick={() => {
                        setPathInput(shortcut);
                        onBrowseDir(shortcut);
                      }}
                      className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-[#00d4ff]/25 bg-[#040a16] text-[#9deeff] cursor-pointer"
                    >
                      {shortcut}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onBrowseDir(pathInput || '~');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={pathInput}
                  onChange={(e) => setPathInput(e.target.value)}
                  placeholder={currentDir || 'C:\\Users\\...'}
                  className="hud-input flex-1 font-mono text-xs"
                />
                <button type="submit" className="hud-btn">
                  OPEN
                </button>
              </form>

              <div className="text-[10px] font-mono text-[#8ea7c7] truncate">{currentDir}</div>

              <div className="max-h-40 overflow-y-auto space-y-1">
                {dirEntries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => {
                      if (entry.is_dir) {
                        setPathInput(entry.path);
                        onBrowseDir(entry.path);
                      } else {
                        onReadFile(entry.path);
                      }
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-lg bg-[#040a16] hover:bg-[#0b1830] border border-white/5 flex items-center justify-between gap-2 cursor-pointer text-xs text-[#dceeff]"
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      {entry.is_dir ? (
                        <Folder className="w-3.5 h-3.5 text-[#ff9a2e] shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-[#00d4ff] shrink-0" />
                      )}
                      <span className="truncate">{entry.name}</span>
                    </span>
                    {!entry.is_dir && entry.size_bytes !== undefined && (
                      <span className="font-mono text-[10px] text-[#566e8d] shrink-0">
                        {Math.ceil(entry.size_bytes / 1024)} KB
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {filePreview && (
                <div className="pt-1 space-y-1">
                  <div className="font-mono text-[10px] text-[#ff9a2e] truncate">
                    FILE: {filePreview.path}
                  </div>
                  <pre className="m-0 p-2 rounded-lg bg-[#030710] border border-white/10 text-[11px] font-mono text-[#dceeff] max-h-36 overflow-auto whitespace-pre-wrap">
                    {filePreview.content}
                  </pre>
                </div>
              )}
            </div>

            {/* Top Processes */}
            {systemStats && systemStats.top_processes.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-display text-[10px] tracking-[0.14em] text-[#8ea7c7]">
                  ACTIVE PROCESSES
                </div>
                <div className="space-y-1">
                  {systemStats.top_processes.slice(0, 8).map((proc) => (
                    <div
                      key={proc.pid}
                      className="px-2.5 py-1.5 rounded-lg bg-[#050c1b] border border-white/10 flex items-center justify-between font-mono text-[11px]"
                    >
                      <div className="truncate">
                        <span className="text-white">{proc.name}</span>{' '}
                        <span className="text-[#566e8d]">#{proc.pid}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[#00d4ff]">{proc.memory_mb} MB</span>
                        <button
                          type="button"
                          onClick={() => onKillProcess(proc.pid)}
                          className="text-[#566e8d] hover:text-[#ff7b1c] bg-transparent border-0 cursor-pointer p-0.5"
                          title={`Terminate ${proc.name}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
