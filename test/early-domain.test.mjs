
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessPublication, displayDisposition, earlyEnding, staticComparisonReady, endpointsAvailable, summarizeTake } from '../publish/gate.js';
import { encodeReceipt, decodeReceipt } from '../publish/receipt.js';
import { formatPublication } from '../publish/folio.js';

const digest = 'ab'.repeat(32);

function layout(view = 'wall', plate = 'breakwater') {
  return {
    plate, view, format: 'flow',
    window: { width: 1300, height: 900, scale: 1 },
    scroll: { x: 0, y: 0 },
    art: { x: 12, y: 40, width: 300, height: 200 },
    visibleArt: { x: 12, y: 40, width: 300, height: 200 },
    caption: { x: 12, y: 250, width: 200, height: 24 },
    visibleCaption: { x: 12, y: 250, width: 200, height: 24 },
    titleForeground: 'rgb(22, 29, 30)',
    titleBackground: 'rgb(254, 253, 245)',
    fontSize: 15, fit: view === 'index' ? 'contain' : 'cover', position: '50% 50%',
    intrinsic: { width: 720, height: 480 },
    viewBox: { x: 0, y: 0, width: 1100, height: 520 },
    paper: 'ivory'
  };
}

function media() {
  return {
    requestedAt: undefined, completedAt: undefined,
    digest, url: '/media/' + digest + '.png', bytes: 58123, width: 1300, height: 900
  };
}

function shot(key, at, view) {
  return { key, at, observedThrough: undefined, error: null, layout: layout(view), media: media() };
}

function earlyTake(overrides = {}) {
  return {
    id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    created: 1500000000000,
    direction: { from: 'wall', to: 'index' },
    context: {
      view: 'wall', plate: 'breakwater', paper: 'ivory', format: 'flow',
      shared: true, recipe: 'wash', scroll: { left: 0, top: 0 }
    },
    result: {
      mode: 'native', ended: 'early',
      early: { reason: 'operator-skip', requestedAt: 12, appliedAt: 13, queuedBeforeTransition: false }
    },
    images: {
      before: shot('before', 40, 'wall'),
      after: shot('after', 430, 'index')
    },
    frames: [
      { index: 0, at: 100, gap: 16, phase: 'play', layers: { 'folio-stage': { old: { opacity: .8 } } }, layout: layout('wall') }
    ],
    events: [
      { phase: 'ready', at: 238 },
      { phase: 'skip', at: 403 },
      { phase: 'finished', at: 404 }
    ],
    notes: [],
    elapsed: 470,
    ...overrides
  };
}

test('earlyEnding recognises the explicit early record and legacy marker shapes', () => {
  const take = earlyTake();
  assert.equal(earlyEnding(take)?.reason, 'operator-skip');
  assert.equal(earlyEnding({ result: { ended: 'finished' } }), null);
  assert.equal(earlyEnding({ result: { ended: 'early' } }).reason, 'operator-skip');
  assert.equal(earlyEnding({ result: { ended: 'finished', early: { reason: 'operator-skip', requestedAt: 3 } } }).requestedAt, 3);
});

test('an endpoint-complete active early end is not releasable but is archive-ready', () => {
  const take = earlyTake();
  assert.equal(endpointsAvailable(take), true);
  assert.equal(staticComparisonReady(take), true);
  const verdict = assessPublication(take);
  assert.equal(verdict.state, 'revise');
  assert.equal(verdict.early, true);
  assert.equal(verdict.staticArchive, true);
  const issue = verdict.disposition.find(item => item.code === 'early-ended');
  assert.ok(issue, 'The verdict carries the early-end disposition');
  assert.equal(issue.label, '主动提前结束');
  assert.match(issue.detail, /静态对照留档/);
  assert.match(displayDisposition(verdict), /需补拍/);
  assert.doesNotMatch(displayDisposition(verdict), /^可送刊$/);
});

test('an early end missing an endpoint is blocked from static archiving', () => {
  const take = earlyTake({ images: { before: shot('before', 40, 'wall') } });
  assert.equal(endpointsAvailable(take), false);
  assert.equal(staticComparisonReady(take), false);
  const verdict = assessPublication(take);
  assert.equal(verdict.state, 'revise');
  assert.equal(verdict.staticArchive, false);
  assert.ok(verdict.disposition.some(item => item.code === 'missing-views'));
  const issue = verdict.disposition.find(item => item.code === 'early-ended');
  assert.match(issue.detail, /不能作静态对照留档/);
});

test('normal finished takes keep the release path and carry no early marker', () => {
  const take = earlyTake();
  take.result = { mode: 'native', ended: 'finished' };
  take.events = [{ phase: 'ready', at: 93 }, { phase: 'finished', at: 600 }];
  const verdict = assessPublication(take);
  assert.equal(verdict.early, false);
  assert.equal(verdict.state, 'release');
  assert.equal(displayDisposition(verdict), '可送刊');
});

test('early takes with skip events round-trip through the receipt schema', () => {
  const take = earlyTake();
  const reopened = decodeReceipt(encodeReceipt(take));
  assert.deepEqual(reopened, take);
  assert.equal(reopened.result.ended, 'early');
  assert.equal(reopened.result.early.requestedAt, 12);
  assert.ok(reopened.events.some(event => event.phase === 'skip'));
});

test('sample sheet records the active early end and renders an explained blank middle', () => {
  const take = earlyTake();
  const summary = summarizeTake(take);
  const verdict = assessPublication(take, summary);
  assert.equal(verdict.state, 'revise');
  const images = [
    { title: '离场 · 展墙', type: 'before', image: 'data:image/png;base64,QUJD', width: 1300, height: 900, digest, capturedAt: 40 },
    { title: '抵达 · 目录', type: 'after', image: 'data:image/png;base64,REVG', width: 1300, height: 900, digest, capturedAt: 430 },
    { title: '过渡 · 中途', type: 'middle', image: null, blank: true, problem: '主动提前结束：未录到中途画面；此处以空格留位说明。' }
  ];
  const html = formatPublication(take, summary, verdict, images);
  assert.match(html, /主动提前结束/);
  assert.match(html, /data-early-end="true"/);
  assert.match(html, /data-panel="middle"/);
  assert.match(html, /data-blank="middle"/);
  assert.match(html, /空格留位/);
  assert.match(html, /静态对照留档/);
  assert.match(html, /data:image\/png;base64,/);
});

test('full finished sample sheet keeps the middle image panel and standard record wording', () => {
  const take = earlyTake();
  take.result = { mode: 'native', ended: 'finished' };
  const summary = summarizeTake(take);
  const verdict = assessPublication(take, summary);
  assert.equal(verdict.state, 'release');
  const images = [
    { title: '离场 · 展墙', type: 'before', image: 'data:image/png;base64,QUJD', width: 1300, height: 900 },
    { title: '过渡 · 中途', type: 'middle', image: 'data:image/png;base64,R0hJ', width: 1300, height: 900 },
    { title: '抵达 · 目录', type: 'after', image: 'data:image/png;base64,SkxN', width: 1300, height: 900 }
  ];
  const html = formatPublication(take, summary, verdict, images);
  assert.match(html, /换场记录/);
  assert.match(html, /data-panel="middle"/);
  assert.doesNotMatch(html, /data-early-end/);
  assert.ok(!html.includes('主动提前结束'));
});
