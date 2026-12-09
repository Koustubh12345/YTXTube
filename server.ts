import 'dotenv/config';
import express from 'express';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createServer as createViteServer } from 'vite';
import {
  buildYouTubeAuthHeaders,
  fetchHomeFeed,
  fetchMusicFeed,
  fetchShortsFeed,
  fetchSyncedLyrics,
  fetchVideoDetails,
  fetchYouTubeSubscriptions,
  isAllowedGoogleVideoUrl,
  resolveVideoStreams,
  searchYouTube,
  verifyYouTubeCookieSession,
  type YouTubeAuthSession,
} from './server/youtube.ts';
import type { DownloadJob, FeedCategory } from './src/types.ts';
import { buildCleanDownloadFilename, isValidYouTubeId } from './src/utils/formatters.ts';

const PORT = 3000;
const DOWNLOAD_DIR = path.resolve('/tmp/ytxtube-downloads');
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

const authSessions = new Map<string, YouTubeAuthSession>();

const downloadJobs = new Map<string, DownloadJob>();
const jobFilePaths = new Map<string, string>();
const jobAbortControllers = new Map<string, AbortController>();

function getSessionFromReq(req: express.Request): YouTubeAuthSession | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    return authSessions.get(token) || null;
  }
  const qToken = typeof req.query.st === 'string' ? req.query.st.trim() : '';
  if (qToken) {
    return authSessions.get(qToken) || null;
  }
  return null;
}

function safeJoinDownloadDir(filename: string): string {
  const safeBase = path.basename(filename);
  const resolved = path.resolve(DOWNLOAD_DIR, safeBase);
  if (!resolved.startsWith(DOWNLOAD_DIR + path.sep)) {
    throw new Error('Invalid download path');
  }
  return resolved;
}

async function downloadStreamToFile(
  url: string,
  destPath: string,
  signal: AbortSignal,
  onBytes: (chunkLen: number) => void,
  session?: YouTubeAuthSession | null
): Promise<number> {
  if (!isAllowedGoogleVideoUrl(url)) {
    throw new Error('Disallowed stream host');
  }

  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
      ...(session ? buildYouTubeAuthHeaders(session) : {}),
    },
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Stream fetch failed (${res.status})`);
  }

  let written = 0;
  const fileStream = fs.createWriteStream(destPath);
  const nodeReadable = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
  nodeReadable.on('data', (chunk: Buffer) => {
    written += chunk.length;
    onBytes(chunk.length);
  });

  await pipeline(nodeReadable, fileStream);
  return written;
}

function runFfmpegMux(videoPath: string, audioPath: string, outPath: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = ['-y', '-i', videoPath, '-i', audioPath, '-c', 'copy', '-movflags', '+faststart', outPath];
    const proc = spawn('ffmpeg', args, { shell: false, stdio: 'ignore' });
    const onAbort = () => {
      proc.kill('SIGTERM');
      reject(new Error('Cancelled'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    proc.on('error', (err) => {
      signal.removeEventListener('abort', onAbort);
      reject(err);
    });
    proc.on('close', (code) => {
      signal.removeEventListener('abort', onAbort);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
  });
}

async function executeDownloadJob(
  job: DownloadJob,
  itag: number,
  audioItag?: number,
  session?: YouTubeAuthSession | null
): Promise<void> {
  const controller = new AbortController();
  jobAbortControllers.set(job.id, controller);

  const tmpVideoPath = safeJoinDownloadDir(`${job.id}.video.tmp`);
  const tmpAudioPath = safeJoinDownloadDir(`${job.id}.audio.tmp`);
  const ext = job.container.toLowerCase();
  const finalPath = safeJoinDownloadDir(`${job.id}.${ext}`);

  try {
    job.status = 'fetching';
    job.statusDetail = 'Resolving high-speed YouTube streams...';
    const streams = await resolveVideoStreams(job.videoId, undefined, session);
    const primary = streams.urlsByItag.get(itag);
    if (!primary) {
      throw new Error('Selected stream expired or requires Google/YouTube Sign-In on cloud hosts.');
    }

    const secondary = audioItag && audioItag !== itag ? streams.urlsByItag.get(audioItag) : undefined;
    const totalExpected =
      (primary.contentLength || job.totalBytes || 12_000_000) + (secondary?.contentLength || 0);
    job.totalBytes = totalExpected;
    job.status = 'downloading';
    job.statusDetail = secondary ? 'Downloading video & audio tracks...' : 'Downloading media...';

    let downloadedSoFar = 0;
    const trackBytes = (delta: number) => {
      downloadedSoFar += delta;
      job.downloadedBytes = downloadedSoFar;
      const maxDownloadPct = secondary ? 86 : 96;
      job.progress = Math.min(maxDownloadPct, Math.round((downloadedSoFar / Math.max(totalExpected, 1)) * maxDownloadPct));
    };

    if (secondary) {
      await downloadStreamToFile(primary.url, tmpVideoPath, controller.signal, trackBytes, session);
      await downloadStreamToFile(secondary.url, tmpAudioPath, controller.signal, trackBytes, session);

      job.status = 'muxing';
      job.progress = 92;
      job.statusDetail = 'Combining video and audio...';

      await runFfmpegMux(tmpVideoPath, tmpAudioPath, finalPath, controller.signal);
      fs.rmSync(tmpVideoPath, { force: true });
      fs.rmSync(tmpAudioPath, { force: true });
    } else {
      await downloadStreamToFile(primary.url, finalPath, controller.signal, trackBytes, session);
    }

    const stat = fs.statSync(finalPath);
    job.totalBytes = stat.size;
    job.downloadedBytes = stat.size;
    job.progress = 100;
    job.status = 'completed';
    job.statusDetail = 'Ready to play or save to PC';
    jobFilePaths.set(job.id, finalPath);
  } catch (err) {
    fs.rmSync(tmpVideoPath, { force: true });
    fs.rmSync(tmpAudioPath, { force: true });
    fs.rmSync(finalPath, { force: true });
    job.status = 'error';
    job.error = err instanceof Error ? err.message : 'Download failed';
    job.statusDetail = job.error;
  } finally {
    jobAbortControllers.delete(job.id);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'YTXTube Desktop', version: '2.2.0' });
  });

  app.post('/api/account/connect-youtube', async (req, res) => {
    const body = req.body as { cookieHeader?: string };
    const cookieHeader = String(body.cookieHeader || '').trim();
    if (cookieHeader.length < 16 || cookieHeader.length > 16_000) {
      res.status(400).json({ error: 'Please paste a valid YouTube Cookie header containing SAPISID.' });
      return;
    }
    try {
      const session = await verifyYouTubeCookieSession(cookieHeader);
      const token = crypto.randomBytes(24).toString('hex');
      authSessions.set(token, session);
      const subscriptions = await fetchYouTubeSubscriptions(session);
      res.json({ token, profile: session.profile, subscriptions });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify YouTube account session.',
      });
    }
  });

  app.post('/api/account/disconnect', (req, res) => {
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      authSessions.delete(auth.slice(7).trim());
    }
    res.json({ ok: true });
  });

  app.get('/api/feed', async (req, res) => {
    const rawCat = String(req.query.category || 'all').toLowerCase();
    const validCategories: FeedCategory[] = ['all', 'today', 'videos', 'music', 'gaming', 'tech', 'subscribed'];
    const category = validCategories.includes(rawCat as FeedCategory) ? (rawCat as FeedCategory) : 'all';
    const session = getSessionFromReq(req);
    try {
      const items = await fetchHomeFeed(category, session);
      res.json({ category, items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load feed' });
    }
  });

  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 160);
    if (!q) {
      res.json({ query: '', items: [] });
      return;
    }
    const session = getSessionFromReq(req);
    try {
      const items = await searchYouTube(q, 24, false, session);
      res.json({ query: q, items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Search failed' });
    }
  });

  app.get('/api/shorts', async (req, res) => {
    const seed = Number.parseInt(String(req.query.seed || '0'), 10) || 0;
    const session = getSessionFromReq(req);
    try {
      const items = await fetchShortsFeed(seed, session);
      res.json({ seed, items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load Shorts' });
    }
  });

  app.get('/api/music', async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 120);
    const session = getSessionFromReq(req);
    try {
      const items = await fetchMusicFeed(q, session);
      res.json({ query: q, items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load Music' });
    }
  });

  app.get('/api/video/:id', async (req, res) => {
    const { id } = req.params;
    if (!isValidYouTubeId(id)) {
      res.status(400).json({ error: 'Invalid YouTube video ID' });
      return;
    }
    const session = getSessionFromReq(req);
    try {
      const details = await fetchVideoDetails(id, session);

      const st = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
        ? req.headers.authorization.slice(7).trim()
        : '';
      if (st) {
        if (details.playableStreamUrl) details.playableStreamUrl += `&st=${encodeURIComponent(st)}`;
        if (details.audioStreamUrl) details.audioStreamUrl += `&st=${encodeURIComponent(st)}`;
      }
      res.json(details);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to load video details' });
    }
  });

  app.get('/api/lyrics', async (req, res) => {
    const title = String(req.query.title || '').trim().slice(0, 160);
    const artist = String(req.query.artist || '').trim().slice(0, 120);
    if (!title) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    const lyrics = await fetchSyncedLyrics(title, artist);
    res.json(lyrics);
  });

  app.get('/api/stream', async (req, res) => {
    const videoId = String(req.query.videoId || '');
    const itag = Number.parseInt(String(req.query.itag || ''), 10);
    if (!isValidYouTubeId(videoId) || !Number.isInteger(itag) || itag <= 0) {
      res.status(400).json({ error: 'Invalid stream parameters' });
      return;
    }
    const session = getSessionFromReq(req);

    try {
      const streams = await resolveVideoStreams(videoId, undefined, session);
      const entry = streams.urlsByItag.get(itag);
      if (!entry || !isAllowedGoogleVideoUrl(entry.url)) {
        res.status(404).json({ error: 'Stream format unavailable' });
        return;
      }

      const headers: Record<string, string> = {
        'User-Agent':
          'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
        ...(session ? buildYouTubeAuthHeaders(session) : {}),
      };
      if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range)) {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(entry.url, { headers });
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'Upstream stream error' });
        return;
      }

      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type') || entry.mimeType.split(';')[0] || 'video/mp4';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', 'bytes');
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (upstream.body) {
        const readable = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
        readable.on('error', () => {
          if (!res.headersSent) res.end();
        });
        req.on('close', () => {
          readable.destroy();
        });
        readable.pipe(res);
      } else {
        res.end();
      }
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Stream proxy failed' });
      }
    }
  });

  app.get('/api/downloads', (_req, res) => {
    const jobs = Array.from(downloadJobs.values()).sort((a, b) => b.createdAt - a.createdAt);
    res.json({ jobs });
  });

  app.post('/api/downloads', async (req, res) => {
    const session = getSessionFromReq(req);
    const body = req.body as {
      videoId?: string;
      title?: string;
      channel?: string;
      thumbnail?: string;
      durationText?: string;
      itag?: number;
      audioItag?: number;
      qualityLabel?: string;
      container?: string;
      estimatedBytes?: number;
      mediaType?: 'video' | 'music';
    };

    const videoId = String(body.videoId || '');
    const itag = Number(body.itag);
    if (!isValidYouTubeId(videoId) || !Number.isInteger(itag) || itag <= 0) {
      res.status(400).json({ error: 'Valid videoId and itag are required' });
      return;
    }

    const rawContainer = String(body.container || 'MP4').toUpperCase();
    const container = ['MP4', 'WEBM', 'M4A'].includes(rawContainer) ? rawContainer : 'MP4';
    const mediaType = body.mediaType === 'music' || container === 'M4A' ? 'music' : 'video';
    const rawTitle = String(body.title || `YTXTube-${videoId}`);
    const qualityLabel = String(body.qualityLabel || '720p').slice(0, 24);
    const id = crypto.randomUUID();

    const job: DownloadJob = {
      id,
      videoId,
      title: String(body.title || 'YouTube Video').slice(0, 140),
      channel: String(body.channel || 'YouTube').slice(0, 80),
      thumbnail: String(body.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`),
      durationText: String(body.durationText || '0:00'),
      qualityLabel,
      container: container === 'WEBM' ? 'WebM' : container,
      mediaType,
      status: 'queued',
      progress: 4,
      downloadedBytes: 0,
      totalBytes: Number(body.estimatedBytes || 0),
      statusDetail: 'Preparing download...',
      fileName: buildCleanDownloadFilename(rawTitle, container.toLowerCase()),
      createdAt: Date.now(),
    };

    downloadJobs.set(id, job);
    const audioItag = typeof body.audioItag === 'number' && Number.isInteger(body.audioItag) ? body.audioItag : undefined;
    void executeDownloadJob(job, itag, audioItag, session);

    res.status(201).json({ job });
  });

  app.get('/api/downloads/:jobId/file', (req, res) => {
    const jobId = req.params.jobId;
    if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
      res.status(400).json({ error: 'Invalid job ID' });
      return;
    }
    const job = downloadJobs.get(jobId);
    const filePath = jobFilePaths.get(jobId);
    if (!job || !filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Downloaded file not found' });
      return;
    }

    const mode = req.query.mode === 'inline' ? 'inline' : 'attachment';
    const stat = fs.statSync(filePath);
    const mime =
      job.container.toLowerCase() === 'm4a'
        ? 'audio/mp4'
        : job.container.toLowerCase() === 'webm'
          ? 'video/webm'
          : 'video/mp4';

    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    if (mode === 'attachment') {
      res.setHeader('Content-Disposition', `attachment; filename="${job.fileName.replace(/"/g, '')}"`);
    }

    const range = req.headers.range;
    if (range && /^bytes=\d*-\d*$/.test(range)) {
      const [startStr, endStr] = range.replace('bytes=', '').split('-');
      const start = startStr ? Number.parseInt(startStr, 10) : 0;
      const end = endStr ? Math.min(Number.parseInt(endStr, 10), stat.size - 1) : stat.size - 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.setHeader('Content-Length', String(stat.size));
      fs.createReadStream(filePath).pipe(res);
    }
  });

  app.delete('/api/downloads/:jobId', (req, res) => {
    const jobId = req.params.jobId;
    if (!/^[a-f0-9-]{36}$/i.test(jobId)) {
      res.status(400).json({ error: 'Invalid job ID' });
      return;
    }
    const controller = jobAbortControllers.get(jobId);
    if (controller) controller.abort();

    const filePath = jobFilePaths.get(jobId);
    if (filePath && filePath.startsWith(DOWNLOAD_DIR + path.sep)) {
      fs.rmSync(filePath, { force: true });
    }
    jobFilePaths.delete(jobId);
    downloadJobs.delete(jobId);
    res.json({ ok: true });
  });

  app.get('/api/proxy-download', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const rawFilename = String(req.query.filename || 'video.mp4').trim();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid URL' });
      return;
    }
    const host = parsedUrl.hostname.toLowerCase();
    const isAllowedCdn =
      parsedUrl.protocol === 'https:' &&
      !parsedUrl.username &&
      !parsedUrl.password &&
      (/^[a-z0-9.-]+\.savetube\.(vip|su|me)$/i.test(host) ||
        /^[a-z0-9.-]*proxy\.piped\.[a-z0-9.-]+$/i.test(host));
    if (!isAllowedCdn) {
      res.status(403).json({ error: 'Disallowed download host' });
      return;
    }

    const extMatch = rawFilename.match(/\.([a-z0-9]{2,5})$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
    const baseTitle = extMatch ? rawFilename.slice(0, -extMatch[0].length) : rawFilename;
    const cleanFilename = buildCleanDownloadFilename(baseTitle, ext).replace(/["\r\n]/g, '');

    try {
      const upstream = await fetch(parsedUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      if (!upstream.ok || !upstream.body) {
        res.status(upstream.status || 502).json({ error: 'Upstream download failed' });
        return;
      }

      const contentType =
        upstream.headers.get('content-type') ||
        (ext === 'mp3' ? 'audio/mpeg' : ext === 'm4a' ? 'audio/mp4' : 'video/mp4');
      res.setHeader('Content-Type', contentType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${cleanFilename}"; filename*=UTF-8''${encodeURIComponent(cleanFilename)}`
      );
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);

      const readable = Readable.fromWeb(
        upstream.body as unknown as import('node:stream/web').ReadableStream
      );
      readable.on('error', () => {
        if (!res.headersSent) res.end();
      });
      req.on('close', () => {
        readable.destroy();
      });
      readable.pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Proxy download failed' });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YTXTube Desktop server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start YTXTube Desktop server:', err);
  process.exit(1);
});
