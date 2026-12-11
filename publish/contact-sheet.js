
import { createCropCanvas, decodeImage } from '../capture/screenshot.js';
import { describeView } from '../gallery/catalog.js';
import { earlyEnding } from './gate.js';

export function suitableShot(take, key) {
  const shot = take?.images[key];
  return shot?.media ? shot : null;
}

function blankReasonFor(take, key) {
  if (key === 'middle' && earlyEnding(take)) {
    return '主动提前结束：动画在中途截图的曝光时点之前已被结束，未录到中途画面；' +
      '此处以空格留位，结束前确实录到的帧与端点截图仍保留在排练报单中。';
  }
  if (key === 'middle') {
    return '本次排练未取得中途截图，此处以空格留位。';
  }
  return '这一端没有实际截图，此处以空格留位。';
}

function assemblePanels(take, reference) {
  const panels = [
    { title: '离场 · ' + describeView(take.direction.from), type: 'before', owner: take.id, take, shot: suitableShot(take, 'before') },
    { title: '抵达 · ' + describeView(take.direction.to), type: 'after', owner: take.id, take, shot: suitableShot(take, 'after') }
  ];
  // The middle slot always exists in the sheet: a genuinely captured frame is
  // printed, otherwise it becomes an explained blank (especially for early ends).
  panels.push({
    title: '过渡 · 中途',
    type: 'middle',
    owner: take.id,
    take,
    shot: suitableShot(take, 'middle'),
    blankReason: blankReasonFor(take, 'middle')
  });
  const ref = suitableShot(reference, 'before');
  if (ref) {
    panels.push({ title: '参考排练 · 离场', type: 'reference', owner: reference.id, take: reference, shot: ref });
  }
  return panels;
}


export async function makeSheetImages(take, reference) {
  return Promise.all(assemblePanels(take, reference).map(async input => {
    const { title, type, owner, shot } = input;
    if (!shot) {
      return {
        title,
        type,
        owner,
        image: null,
        blank: true,
        problem: input.blankReason ?? '这格以空格留位。'
      };
    }
    try {
      const image = await decodeImage(shot.media.url);
      const canvas = createCropCanvas(shot, image, shot.layout.viewBox);
      return {
        title,
        type,
        owner,
        image: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
        capturedAt: shot.at,
        digest: shot.media.digest
      };
    } catch {
      return {
        title,
        type,
        owner,
        image: null,
        blank: false,
        problem: '原始画面已无法在本机打开。'
      };
    }
  }));
}
