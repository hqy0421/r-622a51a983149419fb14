
import assert from 'node:assert/strict';
import { openSession, waitFor, firstTake, workspace } from './session.mjs';

// Regression for the early-「结束动画」 workflow on the long 叠印 recipe:
// pressing end at the very start must still land on the requested destination,
// the record must be marked as an active early termination, the missing middle
// frame is an explained blank, endpoint evidence stays bound to the run's own
// plate, follow-up selection/switching stays responsive, and only endpoint-
// complete early records can be archived as a static comparison.
const { page, origin, close } = await openSession();
try {
  assert.equal(await page.evaluate("typeof document.startViewTransition"), 'function');
  await page.evaluate(`
    document.querySelector('#recipe').value = 'wash';
    document.querySelector('#recipe').dispatchEvent(new Event('change'));
  `);

  // Press 目录 and 结束动画 in the same task: the skip intent races ahead of
  // the transition object (the before PNG exposure is still in flight).
  await page.evaluate(`
    document.querySelector('[data-view-target=index]').click();
    document.querySelector('#skip-motion').click();
  `);

  await waitFor(page, firstTake + '?.result?.ended==="early"', 15);
  await waitFor(page, "document.querySelector('#run-message').dataset.status==='early'", 5);

  const early = await page.evaluate(firstTake);
  assert.equal(early.direction.from, 'wall');
  assert.equal(early.direction.to, 'index');
  assert.equal(early.context.recipe, 'wash');
  assert.equal(early.context.plate, 'breakwater', 'The run keeps its own selected plate');
  assert.equal(early.result.ended, 'early');
  assert.equal(early.result.early?.reason, 'operator-skip');
  assert.ok(Number.isFinite(early.result.early.requestedAt));
  assert.ok(early.events.some(event => event.phase === 'skip'), 'Skip intent is on the event timeline');
  const skipEvent = early.events.find(event => event.phase === 'skip');
  const finishedEvent = early.events.find(event => event.phase === 'finished');
  assert.ok(skipEvent.at <= finishedEvent.at + 1, 'Skip is recorded no later than finish');

  // Both endpoint real PNGs exist and their geometry is bound to the run plate.
  for (const key of ['before', 'after']) {
    const shot = early.images[key];
    assert.ok(shot?.media?.bytes > 100, 'Real ' + key + ' PNG preserved');
    assert.equal(shot.layout.plate, 'breakwater');
  }
  assert.equal(early.images.before.layout.view, 'wall');
  assert.equal(early.images.after.layout.view, 'index');
  const afterImage = await fetch(origin + early.images.after.media.url);
  assert.equal(afterImage.status, 200);

  // Frames sampled before/around the early end are retained (the earliest
  // possible press can collapse the animation to a single frame interval, so
  // layer opacity samples are best-effort; the rAF/layout trail is the record).
  assert.ok(early.frames.length > 0);
  assert.ok(early.frames.some(frame => frame.layout && frame.layout.viewBox));

  // Studio message explicitly records the active early end and the landing.
  const message = await page.evaluate(`document.querySelector('#run-message').textContent`);
  assert.match(message, /主动提前结束/);
  assert.match(message, /目录/);
  assert.equal(await page.evaluate(`document.querySelector('[data-view-target=index]').getAttribute('aria-pressed')`), 'true');
  assert.equal(await page.evaluate(`document.querySelector('#plate-grid').dataset.view`), 'index');

  // Review verdict must not say 可送刊; it carries the explicit early issue.
  const decision = await page.evaluate(`(() => {
    const el = document.querySelector('.print-decision');
    return { status: el?.dataset.status ?? null, text: el?.textContent ?? '', strong: el?.querySelector('strong')?.textContent ?? '' };
  })()`);
  assert.equal(decision.status, 'revise');
  assert.match(decision.text, /主动提前结束/);
  assert.doesNotMatch(decision.strong, /可送刊/);

  // Review banner + history badge.
  const banner = await page.evaluate(`document.querySelector('.early-record-banner')?.textContent ?? ''`);
  assert.match(banner, /主动提前结束/);
  assert.match(banner, /静态对照留档/);
  assert.match(await page.evaluate(`document.querySelector('#run-history').textContent`), /主动提前结束/);

  // Middle slot is an explicit explained blank (or a preserved real mid shot if
  // the press happened after the 42% exposure timer fired).
  const middleTile = await page.evaluate(`(() => {
    const tile = document.querySelector('[data-exposure=middle]');
    return {
      blank: Boolean(tile?.querySelector('[data-blank-slot=middle]')),
      note: tile?.querySelector('.blank-note')?.textContent ?? '',
      hasImage: Boolean(tile?.querySelector('img'))
    };
  })()`);
  if (!early.images.middle?.media) {
    assert.equal(middleTile.blank, true, 'Missing middle renders a blank slot');
    assert.match(middleTile.note, /主动提前结束/);
    assert.match(middleTile.note, /空格/);
  } else {
    assert.equal(middleTile.hasImage, true);
  }
  assert.ok(await page.evaluate(`document.querySelector('[data-exposure=before] img')`));
  assert.ok(await page.evaluate(`document.querySelector('[data-exposure=after] img')`));

  // Endpoint-complete early record can be pinned as the static comparison reference.
  assert.equal(await page.evaluate(`document.querySelector('#pin-reference').disabled`), false);
  await page.evaluate(`document.querySelector('#pin-reference').click()`);
  await waitFor(page, workspace + '?.reference===' + JSON.stringify(early.id), 5);
  assert.equal(await page.evaluate(`document.querySelector('#pin-reference').textContent`), '取消参考');

  // Download the sample sheet: explicit early record, blank middle panel, PNG endpoints.
  await page.evaluate(`
    (() => {
      const anchor = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download.endsWith('.html')) {
          window.folio = fetch(this.href).then(response => response.text());
          return;
        }
        return anchor.call(this);
      };
      document.querySelector('#print-sheet').click();
    })()
  `);
  await waitFor(page, '!!window.folio');
  const folioHtml = await page.evaluate('window.folio');
  assert.match(folioHtml, /主动提前结束/);
  assert.match(folioHtml, /data-panel="middle"/);
  assert.match(folioHtml, /data-blank="middle"/);
  assert.match(folioHtml, /空格留位/);
  assert.match(folioHtml, /静态对照留档/);
  assert.match(folioHtml, /data:image\/png;base64,/);

  // Immediately continue: pick another plate in the arrived 目录 version...
  await page.evaluate(`document.querySelector('[data-plate=floodplain]').click()`);
  await waitFor(page, `document.querySelector('#proof-title').textContent.includes('河汊分岔')`, 5);
  assert.equal(await page.evaluate(`document.querySelector('[data-plate=floodplain]').getAttribute('aria-pressed')`), 'true');

  // ...and switch back to 展墙; the second run must respond and record its own plate.
  await page.evaluate(`document.querySelector('[data-view-target=wall]').click()`);
  await waitFor(page, workspace + '?.takes.length===2', 15);
  await waitFor(page, "document.querySelector('#run-message').dataset.status==='done'", 15);
  const all = await page.evaluate(workspace);
  const round1 = all.takes.find(take => take.id === early.id);
  const round2 = all.takes.find(take => take.id !== early.id);
  assert.equal(round2.direction.from, 'index');
  assert.equal(round2.direction.to, 'wall');
  assert.equal(round2.context.plate, 'floodplain');
  assert.equal(round2.result.ended, 'finished');
  assert.equal(round2.images.before.layout.plate, 'floodplain');
  assert.equal(round2.images.after.layout.plate, 'floodplain');
  // Round 2 is active while round 1 is the pinned reference: the comparison
  // panel labels the early reference as static-archive material.
  await waitFor(page, `document.querySelector('#reference-comparison .archive-note')`, 5);
  assert.match(await page.evaluate(`document.querySelector('#reference-comparison').textContent`), /静态对照/);
  // The first round's landing evidence still belongs to its own selection.
  assert.equal(round1.context.plate, 'breakwater');
  assert.equal(round1.images.after.layout.plate, 'breakwater');
  assert.equal(round1.images.before.layout.plate, 'breakwater');

  // Re-selecting the first history entry keeps showing its early record and blank.
  await page.evaluate(`document.querySelector('[data-take=${JSON.stringify(early.id)}]').click()`);
  await waitFor(page, `document.querySelector('#review-title').textContent.includes('展墙 → 目录')`, 5);
  assert.match(await page.evaluate(`document.querySelector('.early-record-banner')?.textContent ?? ''`), /主动提前结束/);

  // A synthetic early record missing an endpoint must not be archive-pinnable.
  const broken = await page.evaluate(`(() => {
    const id = '11111111-2222-3333-4444-555555555555';
    const digest = 'ab'.repeat(32);
    const layout = {
      plate: 'breakwater', view: 'wall', format: 'flow',
      window: { width: 1300, height: 900, scale: 1 },
      scroll: { x: 0, y: 0 }, art: { x: 1, y: 2, width: 3, height: 4 },
      visibleArt: { x: 1, y: 2, width: 3, height: 4 },
      caption: { x: 1, y: 5, width: 6, height: 7 },
      visibleCaption: { x: 1, y: 5, width: 6, height: 7 },
      titleForeground: 'rgb(22, 29, 30)', titleBackground: 'rgb(254, 253, 245)',
      fontSize: 12, fit: 'cover', position: '50% 50%',
      intrinsic: { width: 720, height: 480 }, viewBox: { x: 0, y: 0, width: 800, height: 400 },
      paper: 'ivory'
    };
    const take = {
      id, created: Date.now(),
      direction: { from: 'wall', to: 'index' },
      context: { view: 'wall', plate: 'breakwater', paper: 'ivory', format: 'flow', shared: true, recipe: 'wash', scroll: { left: 0, top: 0 } },
      result: { mode: 'native', ended: 'early', early: { reason: 'operator-skip', requestedAt: 12, appliedAt: 13, queuedBeforeTransition: true } },
      images: { before: { key: 'before', at: 2, layout, media: { digest, url: '/media/' + digest + '.png', width: 1300, height: 900, bytes: 123 } } },
      frames: [], events: [{ phase: 'skip', at: 12 }], notes: [], elapsed: 20
    };
    localStorage.setItem('view-transition-ledger/session-v1', JSON.stringify({ takes: [take], selected: id, reference: null, preferences: {} }));
    return id;
  })()`);
  const navigation = await page.send('Page.navigate', { url: origin });
  if (navigation.errorText) {
    throw new Error(navigation.errorText);
  }
  await waitFor(page, "document.querySelectorAll('[data-plate]').length===9", 10);
  await waitFor(page, `document.querySelector('[data-take=${JSON.stringify(broken)}]')`, 5);
  assert.equal(await page.evaluate(`document.querySelector('#pin-reference').disabled`), true);
  assert.match(await page.evaluate(`document.querySelector('#pin-reference').title`), /两端/);

  console.log(JSON.stringify({
    verified: 'Early skip at first tick lands on 目录; explicit 主动提前结束 record, explained blank middle, own-plate evidence, responsive follow-up, static-archive gating',
    round1: { id: early.id, ended: early.result.ended, skipAt: skipEvent.at, frames: early.frames.length, middle: Boolean(early.images.middle?.media) },
    round2: { id: round2.id, plate: round2.context.plate }
  }, null, 2));
} finally {
  await close();
}
