
import { describePlate, describeView } from '../gallery/catalog.js';
import { routeLabel } from '../gallery/state.js';
import { endpointText } from '../analysis/layout.js';
import { legibilityText } from '../analysis/legibility.js';
import { displayDisposition, earlyEnding } from './gate.js';
import { getRecipe } from '../transition/recipes.js';

function escaped(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function figure(panel) {
  let image;
  if (panel.image) {
    image = '<img alt="' + escaped(panel.title) + '" src="' + escaped(panel.image) + '" width="' +
      panel.width + '" height="' + panel.height + '">';
  } else if (panel.blank) {
    image = '<div class="blank-frame" data-blank="' + escaped(panel.type) +
      '" role="img" aria-label="' + escaped(panel.title) + '空缺"></div>' +
      '<p class="blank-note">' + escaped(panel.problem) + '</p>';
  } else {
    image = '<p class="notice">' + escaped(panel.problem) + '</p>';
  }
  const receipt = panel.digest ? '<small>原图 ' + escaped(panel.digest.slice(0, 16)) + ' · ' +
    Math.round(panel.capturedAt) + ' ms</small>' : '';
  return '<figure data-panel="' + escaped(panel.type) + '">' + image + '<figcaption>' +
    escaped(panel.title) + receipt + '</figcaption></figure>';
}

function listItems(verdict) {
  const text = verdict.disposition.map(item => '<li><strong>' + escaped(item.label) + '</strong> · ' +
    escaped(item.detail) + '</li>');
  return text.length ? text.join('') : '<li>端点画面和题签满足工作稿的出样条件。</li>';
}

function formatMotion(summary) {
  const duration = summary.motion.duration;
  return duration === null ? '没有持续时间读数' : Math.round(duration) + ' ms 原生换场';
}

function earlyRecordBlock(take, verdict) {
  const early = earlyEnding(take);
  if (!early) {
    return '';
  }
  const archive = verdict.staticArchive
    ? '离场、抵达两端实际截图齐全，本记录可作为静态对照留档。'
    : '离场或抵达端点截图缺失，本记录不能作为静态对照留档，需重新录制。';
  return '<section class="early-record" data-early-end="true" aria-label="主动提前结束记录">' +
    '<h2>主动提前结束</h2>' +
    '<p>本次「' + escaped(getRecipe(take.context.recipe).label) + '」换场由操作人在动画自然结束前按下「结束动画」，' +
    '提前落位到' + escaped(describeView(take.direction.to)) + '（' + escaped(routeLabel(take.direction)) + '）。' +
    '结束前确实录到的逐帧画面与截图均原样保留；未采集的中途画面在下方样张中以空格留位并附说明。' +
    archive + '</p></section>';
}

export function formatPublication(take, summary, verdict, images) {
  const route = routeLabel(take.direction);
  const title = describePlate(take.context.plate);
  const status = displayDisposition(verdict);
  const proofs = verdict.evidence === 'motion' ? '换场记录' : '静态图样';
  const layout = [
    ['离场版芯', endpointText(summary.layout.from)],
    ['抵达版芯', endpointText(summary.layout.to)],
    ['离场题签', legibilityText(summary.legibility.before)],
    ['抵达题签', legibilityText(summary.legibility.after)]
  ].map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + escaped(value) + '</dd></div>').join('');
  return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escaped(title + ' · 换场样张')}</title>
<style>
  body { max-width: 960px; margin: auto; padding: 2.7rem 1.3rem; color: #172f34; background: #f3eee1; font: 16px/1.5 system-ui, sans-serif; }
  header { border-bottom: 1px solid #adb5aa; padding-bottom: 1rem; margin-bottom: 1rem; }
  h1 { line-height: 1.18; margin: .25rem 0; }
  h2 { font-size: 1.15rem; margin: 0 0 .4rem; }
  header p { color: #405952; margin: .28rem 0; }
  dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr)); gap: .5rem; }
  dt, small { color: #496459; } dd { margin: 0; }
  .sheet { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(285px, 100%), 1fr)); gap: 1rem; align-items: start; }
  figure { margin: 0; padding: .8rem; border: 1px solid #afb8ab; background: #faf7eb; break-inside: avoid; }
  img { display: block; max-width: 100%; height: auto; }
  figcaption { display: grid; padding-top: .35rem; }
  footer { margin-top: 2rem; font-size: .85em; overflow-wrap: anywhere; }
  .notice { color: #933a28; }
  .early-record { margin: 0 0 1rem; padding: .8rem 1rem; border: 1px solid #c79a63; border-left: 4px solid #9d3e2a; background: #f7ead9; border-radius: 6px; }
  .early-record p { margin: .25rem 0 0; font-size: .9rem; }
  .blank-frame { min-height: 150px; border: 1px dashed #b3a78f; border-radius: 4px; background: repeating-linear-gradient(45deg, #f1ead9, #f1ead9 12px, #ece3cf 12px, #ece3cf 24px); }
  .blank-note { margin: .4rem 0 0; font-size: .8rem; color: #7a5a34; }
  @media print { body { padding: .5cm; } figure { box-shadow: none; } .early-record { break-inside: avoid; } }
</style>
<main>
<header><p>ViewTransitionLedger · ${escaped(proofs)}</p><h1>${escaped(title)}</h1><p>${escaped(route)} · ${escaped(status)} · ${escaped(formatMotion(summary))}</p></header>
<dl>${layout}</dl>
${earlyRecordBlock(take, verdict)}
<section><h2>样张</h2><div class="sheet">${images.map(figure).join('')}</div></section>
<section><h2>出版记录</h2><ul>${listItems(verdict)}</ul></section>
<footer>排练 ${escaped(take.id)} · ${escaped(new Date(take.created).toISOString())}</footer>
</main>
</html>`;
}

export function downloadText(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
