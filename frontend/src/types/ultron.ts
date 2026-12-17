export type AssistantPhase = 'idle' | 'listening' | 'thinking' | 'speaking';

export type DeckTab = 'stocks' | 'youtube' | 'calendar' | 'memory' | 'system';

export interface ToolEvent {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_events?: ToolEvent[];
  created_at?: string;
}

export interface MemoryItem {
  id: number;
  category: string;
  content: string;
  importance: number;
  tags: string[];
  created_at: string;
  updated_at: string;
  access_count: number;
}

export interface YouTubeVideo {
  video_id: string;
  title: string;
  channel: string;
  description?: string;
  published?: string;
  thumbnail: string;
  views?: string;
  duration?: string;
  url: string;
  embed_url: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  start_time: string;
  end_time: string;
  attendees: string[];
  meet_link?: string;
  html_link?: string;
  source?: string;
}

export interface StockHistoryPoint {
  date: string;
  close: number;
  volume: number;
}

export interface StockNewsItem {
  title: string;
  publisher: string;
  url: string;
}

export interface StockResearchData {
  status: string;
  symbol: string;
  name?: string;
  currency?: string;
  exchange?: string;
  sector?: string;
  industry?: string;
  price?: number | null;
  previous_close?: number | null;
  change?: number | null;
  change_percent?: number | null;
  day_high?: number | null;
  day_low?: number | null;
  fifty_two_week_high?: number | null;
  fifty_two_week_low?: number | null;
  market_cap?: number | null;
  pe_ratio?: number | null;
  forward_pe?: number | null;
  dividend_yield?: number | null;
  recommendation?: string;
  target_mean_price?: number | null;
  summary?: string;
  period?: string;
  history?: StockHistoryPoint[];
  news?: StockNewsItem[];
  error?: string;
}

export interface SystemStats {
  status: string;
  hostname: string;
  os: string;
  arch: string;
  cpu_cores: number;
  cpu_percent: number;
  memory: {
    total_gb: number;
    used_gb: number;
    available_gb: number;
    percent: number;
  };
  disks: Array<{
    device: string;
    mountpoint: string;
    total_gb: number;
    used_gb: number;
    free_gb: number;
    percent: number;
  }>;
  battery: {
    percent: number;
    plugged_in: boolean;
  } | null;
  top_processes: Array<{
    pid: number;
    name: string;
    cpu_percent: number;
    memory_mb: number;
  }>;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size_bytes?: number;
  modified?: string;
}

export interface SystemHealth {
  status: string;
  brain: { provider: string; model: string; configured: boolean };
  voice: { provider: string; voice_id: string; configured: boolean };
  youtube: { configured_api_key: boolean; mode: string };
  calendar_meet: { credentials_present: boolean; token_present: boolean; mode: string };
  memory_count: number;
  system_access?: { enabled: boolean; shell_enabled: boolean };
}

export interface ConfigSnapshot {
  gemini_configured: boolean;
  gemini_api_key_masked: string;
  gemini_model: string;
  elevenlabs_configured: boolean;
  elevenlabs_api_key_masked: string;
  voice_id: string;
  elevenlabs_model_id: string;
  youtube_configured: boolean;
  youtube_api_key_masked: string;
  google_calendar: {
    credentials_present: boolean;
    token_present: boolean;
    mode: string;
  };
  system_access_enabled: boolean;
  allow_shell_commands: boolean;
}
