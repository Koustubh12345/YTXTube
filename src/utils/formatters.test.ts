import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubeId,
  formatDuration,
  parseDurationText,
  formatViews,
  formatBytes,
  parseLrcLyrics,
  findActiveLyricIndex,
  deduplicateDownloadFormats,
  sanitizeFilename,
  buildCleanDownloadFilename,
  decodeHtmlText,
} from './formatters';
import type { StreamFormat } from '../types';

test('extractYouTubeId parses watch, short, share, and raw IDs safely', () => {
  assert.equal(extractYouTubeId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtube.com/shorts/abcdefghijk'), 'abcdefghijk');
  assert.equal(extractYouTubeId('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeId('not-a-valid-id'), null);
});

test('formatDuration and parseDurationText handle seconds, minutes, and hours', () => {
  assert.equal(formatDuration(5), '0:05');
  assert.equal(formatDuration(143), '2:23');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(parseDurationText('13:42'), 822);
  assert.equal(parseDurationText('1:02:03'), 3723);
});

test('formatViews and formatBytes produce clean human-readable figures', () => {
  assert.equal(formatViews(5_600_000), '5.6M views');
  assert.equal(formatViews(158_400), '158.4K views');
  assert.equal(formatBytes(114 * 1024 * 1024), '114 MB');
  assert.equal(formatBytes(4.18 * 1024 * 1024 * 1024), '4.18 GB');
});

test('parseLrcLyrics and findActiveLyricIndex track synced lyrics accurately', () => {
  const sample = `
[00:05.20] From Bamenda, it's Libianca
[00:12.50] Oh-oh, you made a bang
[00:25.00] Did you check on me? Now, did you look for me?
  `;
  const parsed = parseLrcLyrics(sample);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].text, "From Bamenda, it's Libianca");
  assert.equal(findActiveLyricIndex(parsed, 2), -1);
  assert.equal(findActiveLyricIndex(parsed, 13), 1);
  assert.equal(findActiveLyricIndex(parsed, 27), 2);
});

test('deduplicateDownloadFormats prefers MP4 for 1080p and sorts highest resolution first', () => {
  const list: StreamFormat[] = [
    {
      itag: 248,
      qualityLabel: '1080p',
      tierLabel: 'Full HD',
      container: 'WebM',
      mimeType: 'video/webm',
      height: 1080,
      bitrate: 2500000,
      contentLength: 50_000_000,
      hasVideo: true,
      hasAudio: false,
      estimatedBytes: 55_000_000,
    },
    {
      itag: 137,
      qualityLabel: '1080p',
      tierLabel: 'Full HD',
      container: 'MP4',
      mimeType: 'video/mp4',
      height: 1080,
      bitrate: 2200000,
      contentLength: 45_000_000,
      hasVideo: true,
      hasAudio: false,
      estimatedBytes: 50_000_000,
    },
    {
      itag: 313,
      qualityLabel: '2160p',
      tierLabel: '4K',
      container: 'WebM',
      mimeType: 'video/webm',
      height: 2160,
      bitrate: 14000000,
      contentLength: 250_000_000,
      hasVideo: true,
      hasAudio: false,
      estimatedBytes: 255_000_000,
    },
  ];

  const deduped = deduplicateDownloadFormats(list);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].qualityLabel, '2160p');
  assert.equal(deduped[1].container, 'MP4');
});

test('sanitizeFilename strips dangerous characters and paths', () => {
  assert.equal(sanitizeFilename('../../evil:file*name?.mp4'), '....evilfilename.mp4');
});

test('buildCleanDownloadFilename keeps clean video name and strips savetube suffix', () => {
  assert.equal(
    buildCleanDownloadFilename('GTA 6 Just Got A New Update (Full Patch Notes)', 'MP4'),
    'GTA 6 Just Got A New Update (Full Patch Notes).mp4'
  );
  assert.equal(
    buildCleanDownloadFilename('gta-6-just-got-a-new-update-1080-ytshorts.savetube.me.mp4', 'mp4'),
    'gta-6-just-got-a-new-update.mp4'
  );
  assert.equal(decodeHtmlText('Line 1<br>Line 2 &amp; &quot;cool&quot;'), 'Line 1\nLine 2 & "cool"');
});
