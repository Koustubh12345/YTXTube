export type NavTab = 'home' | 'music' | 'shorts' | 'library' | 'saved';

export type FeedCategory = 'all' | 'today' | 'videos' | 'music' | 'gaming' | 'tech' | 'subscribed';

export type ThemeMode = 'dark' | 'light' | 'system';

export type MiniPlayerStyle = 'dock' | 'floating';

export interface ThemePalette {
  id: string;
  name: string;
  hex: string;
  isNew?: boolean;
}

export const YTX_THEMES: ThemePalette[] = [
  { id: 'ytx-red', name: 'YTX Crimson', hex: '#FF0B37', isNew: true },
  { id: 'cream-rose', name: 'Cream Rose', hex: '#C44D87', isNew: true },
  { id: 'erica', name: 'Erica', hex: '#7C4DFF', isNew: true },
  { id: 'lilac-air', name: 'Lilac Air', hex: '#8A6BE8', isNew: true },
  { id: 'jai', name: 'Jai', hex: '#E60067', isNew: true },
  { id: 'pumpkin', name: 'Pumpkin', hex: '#D4834E', isNew: true },
  { id: 'moonstone', name: 'Moonstone', hex: '#8A93A2', isNew: true },
  { id: 'harbor', name: 'Harbor', hex: '#3B6EF5' },
];

export interface VideoItem {
  id: string;
  title: string;
  channel: string;
  channelId?: string;
  thumbnail: string;
  avatar?: string;
  durationSec: number;
  durationText: string;
  views: number;
  viewsText: string;
  uploaded: string;
  description?: string;
  isLive?: boolean;
  isShort?: boolean;
  isMusic?: boolean;
}

export interface StreamFormat {
  itag: number;
  qualityLabel: string;
  tierLabel: string;
  container: string;
  mimeType: string;
  height?: number;
  fps?: number;
  bitrate: number;
  contentLength: number;
  hasVideo: boolean;
  hasAudio: boolean;
  isHdr?: boolean;
  audioItag?: number;
  estimatedBytes: number;
  needsClientExtractor?: boolean;
}

export interface CommentItem {
  id: string;
  author: string;
  avatar?: string;
  text: string;
  published: string;
  likes: string;
  replyCount?: number;
  pinned?: boolean;
}

export interface SponsorSegment {
  category: string;
  startSec: number;
  endSec: number;
}

export interface VideoDetails {
  video: VideoItem;
  description: string;
  likesText: string;
  subscriberCountText: string;
  progressiveFormats: StreamFormat[];
  downloadFormats: StreamFormat[];
  audioFormats: StreamFormat[];
  related: VideoItem[];
  comments: CommentItem[];
  commentCount?: number;
  commentsNextPage?: string | null;
  sponsorSegments: SponsorSegment[];
  playableStreamUrl?: string;
  audioStreamUrl?: string;
}

export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsResponse {
  synced: boolean;
  lines: LyricLine[];
  plainText?: string;
  source: string;
  trackName?: string;
  artistName?: string;
}

export type DownloadStatus = 'queued' | 'fetching' | 'downloading' | 'muxing' | 'completed' | 'error';

export interface DownloadJob {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  durationText: string;
  qualityLabel: string;
  container: string;
  mediaType: 'video' | 'music';
  status: DownloadStatus;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  statusDetail: string;
  fileName: string;
  createdAt: number;
  directUrl?: string;
  error?: string;
}

export interface SubscribedChannel {
  id: string;
  name: string;
  avatar?: string;
  subscribersText?: string;
  subscribedAt: number;
}

export interface AccountProfile {
  signedIn: boolean;
  mode: 'youtube' | 'local';
  name: string;
  handle: string;
  email?: string;
  avatar?: string;
  youtubeConnected: boolean;
}

export interface LocalPlaylist {
  id: string;
  name: string;
  videoIds: string[];
  videos: VideoItem[];
  createdAt: number;
}

export interface UserSettings {
  themeMode: ThemeMode;
  accentId: string;
  glassIntensity: 'subtle' | 'balanced' | 'liquid';
  miniPlayerStyle: MiniPlayerStyle;
  defaultQuality: '2160p' | '1440p' | '1080p' | '720p' | 'auto';
  defaultSpeed: number;
  sponsorBlockEnabled: boolean;
  ambientGlowEnabled: boolean;
  autoplayEnabled: boolean;
  language: string;
}

export const DEFAULT_SETTINGS: UserSettings = {
  themeMode: 'system',
  accentId: 'ytx-red',
  glassIntensity: 'liquid',
  miniPlayerStyle: 'dock',
  defaultQuality: '1080p',
  defaultSpeed: 1,
  sponsorBlockEnabled: true,
  ambientGlowEnabled: true,
  autoplayEnabled: true,
  language: 'English (US)',
};
