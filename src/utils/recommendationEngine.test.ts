import test from 'node:test';
import assert from 'node:assert/strict';
import type { VideoItem } from '../types';
import {
  applySearchSignal,
  applyVideoSignal,
  buildPersonalizedHomeQueries,
  buildPersonalizedShortsQueries,
  createFreshProfile,
  rankAndDiversifyFeed,
} from './recommendationEngine';

function makeVideo(id: string, title: string, channel: string, views = 500000): VideoItem {
  return {
    id,
    title,
    channel,
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSec: 240,
    durationText: '4:00',
    views,
    viewsText: '500K views',
    uploaded: '2 days ago',
  };
}

test('two different visitors receive different starter pillars and Home queries', () => {
  const userA = createFreshProfile(10101);
  const userB = createFreshProfile(987654);

  assert.notDeepEqual(userA.starterPillars, userB.starterPillars);
  const queriesA = buildPersonalizedHomeQueries('all', userA, 0);
  const queriesB = buildPersonalizedHomeQueries('all', userB, 0);
  assert.notDeepEqual(queriesA, queriesB);
});

test('playing and searching a topic immediately personalizes Home queries and boosts matching videos', () => {
  let profile = createFreshProfile(4242);
  profile = applySearchSignal(profile, 'cricket highlights india');
  profile = applyVideoSignal(
    profile,
    { id: 'w1', title: 'Epic Cricket World Cup Final Highlights', channel: 'Cricket Central' },
    4,
    { markWatched: true }
  );

  const queries = buildPersonalizedHomeQueries('all', profile, 0);
  assert.ok(
    queries.some((q) => q.toLowerCase().includes('cricket')),
    `Expected cricket query in ${JSON.stringify(queries)}`
  );

  const candidates = [
    makeVideo('cook1', 'Pasta Recipe in 10 Minutes', 'Chef Mario', 900000),
    makeVideo('cric2', 'Best Cricket Bowling Spells Ever', 'Cricket Central', 400000),
    makeVideo('w1', 'Epic Cricket World Cup Final Highlights', 'Cricket Central', 1000000),
  ];

  const ranked = rankAndDiversifyFeed(candidates, profile);

  assert.equal(ranked[0].id, 'cric2');
  assert.equal(ranked[ranked.length - 1].id, 'w1');
});

test('disliking a video hides it and suppresses that channel', () => {
  let profile = createFreshProfile(777);
  const badVideo = makeVideo('bad1', 'Clickbait Prank Chaos', 'SpamChannel');
  profile = applyVideoSignal(profile, badVideo, -8, { markDisliked: true });

  const candidates = [
    badVideo,
    makeVideo('bad2', 'More Clickbait Prank Chaos', 'SpamChannel'),
    makeVideo('good1', 'Deep Ocean Space Documentary', 'Science Lab'),
  ];

  const ranked = rankAndDiversifyFeed(candidates, profile);
  assert.ok(!ranked.some((v) => v.id === 'bad1'), 'Disliked video must be filtered out');
  assert.equal(ranked[0].id, 'good1');
});

test('channel diversity interleaving avoids stacking the same creator back-to-back', () => {
  let profile = createFreshProfile(555);
  profile = applyVideoSignal(profile, { id: 'seed', title: 'Tech Phone Review', channel: 'MKBHD' }, 5);

  const candidates = [
    makeVideo('a1', 'Tech Phone Review Ultra', 'MKBHD', 2000000),
    makeVideo('a2', 'Tech Laptop Review Pro', 'MKBHD', 1900000),
    makeVideo('b1', 'Science Rocket Launch', 'NASA', 500000),
  ];

  const ranked = rankAndDiversifyFeed(candidates, profile);
  assert.equal(ranked[0].channel, 'MKBHD');
  assert.equal(ranked[1].channel, 'NASA');
  assert.equal(ranked[2].channel, 'MKBHD');
});

test('personalized Shorts queries include user interest and rotate across batches', () => {
  let profile = createFreshProfile(999);
  profile = applySearchSignal(profile, 'astronomy telescope');

  const batch0 = buildPersonalizedShortsQueries(profile, 0);
  const batch1 = buildPersonalizedShortsQueries(profile, 1);

  assert.ok(batch0.some((q) => q.includes('#shorts astronomy') || q.includes('#shorts telescope')));
  assert.notDeepEqual(batch0, batch1);
});
