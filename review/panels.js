
import { comparisonNotes, comparisonSummary } from '../analysis/compare.js';
import { endpointText, artworkFitText } from '../analysis/layout.js';
import { legibilityText } from '../analysis/legibility.js';
import { frameRows } from '../analysis/motion.js';
import { describePlate, describeView, formats } from '../gallery/catalog.js';
import { routeLabel } from '../gallery/state.js';
import { getRecipe } from '../transition/recipes.js';
import { displayDisposition, earlyEnding } from '../publish/gate.js';

export function node(tag, words, cls) {
  const element = document.createElement(tag);
  if (words !== undefined) {
    element.textContent = words;
  }
  if (cls) {
    element.className = cls;
  }
  return element;
}

const ms = value => value == null ? '—' : Math.round(value) + ' ms';
const alpha = value => value == null ? '—' : (value * 100).toFixed() + '%';

function listItem(take, selected, reference) {
  const button = node('button', undefined, 'history-entry');
  button.type = 'button';
  button.dataset.take = take.id;
  button.setAttribute('aria-pressed', String(take.id === selected?.id));
  const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(take.created);
  button.append(node('strong', routeLabel(take.direction)), node('small', describePlate(take.context.plate) + ' · ' + time));
  if (earlyEnding(take)) {
    button.append(node('span', '主动提前结束', 'early-badge'));
  }
  if (take.id === reference?.id) {
    button.append(node('span', '参考', 'archive-reference'));
  }
  return button;
}

export function renderHistory(panel, library) {
  const takes = library.takes;
  if (!takes.length) {
    panel.replaceChildren(node('p', '换场完成后，排练会出现在这里。', 'quiet'));
    return;
  }
  panel.replaceChildren(...takes.map(take => listItem(take, library.active, library.reference)));
}

function metric(label, value) {
  const wrapper = node('div', undefined, 'metric');
  wrapper.append(node('dt', label), node('dd', value));
  return wrapper;
}

export function renderEarlyNotice(take) {
  const early = earlyEnding(take);
  if (!early) {
    return null;
  }
  const banner = node('div', undefined, 'early-record-banner');
  banner.dataset.earlyEnded = 'true';
  banner.append(node('strong', '主动提前结束'));
  const detail = node('p');
  detail.textContent = '操作人在「' + getRecipe(take.context.recipe).label + '」动画自然结束前按下「结束动画」，画面已提前落位到' +
    describeView(take.direction.to) + '。结束前确实录到的逐帧画面与截图原样保留；未采到的中途画面在下方以空格留位说明。' +
    (take.images.before?.media && take.images.after?.media
      ? '离场、抵达两端截图齐全，本记录可作静态对照留档。'
      : '离场或抵达截图缺失，本记录不能作静态对照留档。');
  banner.append(detail);
  return banner;
}

export function renderSummary(panel, take, summary, verdict) {
  const early = earlyEnding(take);
  const info = [
    ['方向', routeLabel(take.direction)],
    ['结束方式', early ? '主动提前结束 · 第 ' + ms(early.requestedAt) + ' 触发' : '完整播放'],
    ['校样版宽', formats[summary.layout.to?.format]?.label ?? '—'],
    ['离场版芯', endpointText(summary.layout.from)],
    ['抵达版芯', endpointText(summary.layout.to)],
    ['离场图稿', artworkFitText(summary.layout.from)],
    ['抵达图稿', artworkFitText(summary.layout.to)],
    ['离场题签', legibilityText(summary.legibility.before)],
    ['抵达题签', legibilityText(summary.legibility.after)],
    ['画层活动时长', ms(summary.motion.duration)],
    ['旧画面寿命', ms(summary.motion.oldStage?.duration)],
    ['旧图稿寿命', ms(summary.motion.oldArt?.duration)],
    ['帧间隔 P95', ms(summary.motion.gaps.p95)]
  ];
  const card = node('dl', undefined, 'review-metrics');
  card.append(...info.map(([key, value]) => metric(key, value)));
  const status = node('div', undefined, 'print-decision');
  status.dataset.status = verdict.state;
  if (early) {
    status.dataset.earlyEnded = 'true';
  }
  status.append(node('strong', displayDisposition(verdict)));
  const items = node('ul');
  for (const item of verdict.disposition) {
    items.append(node('li', item.label + ' · ' + item.detail));
  }
  if (items.childElementCount) {
    status.append(items);
  }
  const children = [card, status];
  const notice = renderEarlyNotice(take);
  if (notice) {
    children.unshift(notice);
  }
  panel.replaceChildren(...children);
}

function blankExplanation(take, key) {
  const early = earlyEnding(take);
  if (key === 'middle' && early) {
    return '主动提前结束：未到中途截图的曝光时点，这一格以空格留位；结束前录到的帧仍在上方时线中。';
  }
  if (key === 'middle') {
    return '本次排练没有录到中途截图，这一格以空格留位。';
  }
  if (early) {
    return '主动提前结束的记录缺少这一端截图，这一格以空格留位。';
  }
  return '当前排练没有这张截图，这一格以空格留位。';
}

export function renderShots(panel, take, selectedFrame) {
  const exposures = [
    ['before', '离场'],
    ['middle', '过渡'],
    ['after', '抵达']
  ];
  const early = earlyEnding(take);
  panel.replaceChildren(...exposures.map(([key, label]) => {
    const shot = take.images[key];
    const figure = node('figure', undefined, 'exposure-tile');
    figure.dataset.exposure = key;
    if (!shot?.media) {
      figure.dataset.blank = key;
    }
    if (key === 'middle' && selectedFrame !== null) {
      figure.dataset.selected = 'true';
    }
    if (shot?.media) {
      const image = node('img');
      image.src = shot.media.url;
      image.loading = 'lazy';
      image.alt = label + '视口截图';
      image.width = shot.media.width;
      image.height = shot.media.height;
      image.addEventListener('error', () => {
        image.replaceWith(node('p', '原图目前无法打开。', 'quiet'));
      }, { once: true });
      figure.append(image);
      const caption = label + ' · ' + ms(shot.at) +
        (key === 'middle' && early ? ' · 提前结束前录到' : '');
      figure.append(node('figcaption', caption));
    } else {
      const blank = node('div', undefined, 'shot-blank');
      blank.dataset.blankSlot = key;
      blank.setAttribute('aria-hidden', 'true');
      figure.append(blank);
      figure.append(node('p', blankExplanation(take, key), 'blank-note'));
      figure.append(node('figcaption', label + ' · 空格'));
    }
    return figure;
  }));
}

export function renderFrameSelection(select, take, current) {
  const rows = frameRows(take);
  const options = rows.map(row => {
    const option = node('option', '帧 ' + row.index + ' · ' + ms(row.at));
    option.value = String(row.index);
    return option;
  });
  select.replaceChildren(...options);
  if (options.length && current !== null) {
    select.value = String(current);
  }
  return rows;
}

export function renderFrameFact(panel, selected) {
  if (!selected) {
    panel.textContent = '等待选中一帧。';
    return;
  }
  panel.textContent = '帧 ' + selected.index + ' · 旧画面 ' + alpha(selected.oldPage) +
    ' · 新画面 ' + alpha(selected.nextPage) + ' · 旧图稿 ' + alpha(selected.oldArt) +
    ' · 新图稿 ' + alpha(selected.nextArt) + ' · ' + Math.round(selected.area.width) + ' CSS px';
}

function compareTable(rows) {
  const table = node('table');
  const caption = node('caption', '排练首段帧位对照');
  table.append(caption);
  const head = table.createTHead().insertRow();
  for (const title of ['帧位', '本次时点', '参考时点', '本次旧画面', '参考旧画面']) {
    head.append(node('th', title));
  }
  const body = table.createTBody();
  for (const row of rows.slice(0, 8)) {
    const tr = body.insertRow();
    tr.dataset.pair = String(row.index);
    for (const value of [row.index, ms(row.leftTime), ms(row.rightTime), alpha(row.leftAlpha), alpha(row.rightAlpha)]) {
      tr.insertCell().textContent = value;
    }
  }
  return table;
}

export function renderComparison(panel, take, reference) {
  const comparison = comparisonSummary(take, reference);
  if (!comparison) {
    panel.replaceChildren(node('p', '选中一条排练，将它设为参考，再打开另一条。', 'quiet'));
    return;
  }
  const children = [];
  if (earlyEnding(reference)) {
    const archiveNote = node('p', undefined, 'archive-note');
    archiveNote.dataset.archive = 'static';
    archiveNote.textContent = '参考排练是「主动提前结束」记录：两端截图齐全，按静态对照留档；' +
      '下表只比对提前结束前实际录到的帧位，缺失的中途画面以空格为准。';
    children.push(archiveNote);
  }
  const flags = node('dl', undefined, 'comparison-checks');
  flags.append(...comparisonNotes(comparison).map(({ label, same }) => metric(label, same ? '相同' : '不同')));
  children.push(flags, compareTable(comparison.rows));
  panel.replaceChildren(...children);
}
