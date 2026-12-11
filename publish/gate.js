
import { getRecipe } from '../transition/recipes.js';
import { layoutSummary } from '../analysis/layout.js';
import { legibilitySummary } from '../analysis/legibility.js';
import { motionSummary } from '../analysis/motion.js';

export function summarizeTake(take) {
  const recipe = getRecipe(take.context.recipe);
  return {
    recipe,
    layout: layoutSummary(take),
    legibility: legibilitySummary(take),
    motion: motionSummary(take, recipe.frameBudget)
  };
}

function issue(code, label, detail, severity = 'block') {
  return { code, label, detail, severity };
}

export function endpointsAvailable(take) {
  return Boolean(take?.images?.before?.media && take?.images?.after?.media);
}

/**
 * A take is an operator-driven early termination when the director recorded
 * the skip intent (new receipts use result.ended === 'early'; receipts written
 * by intermediate builds may carry result.early without the enum value).
 */
export function earlyEnding(take) {
  const result = take?.result;
  if (!result || typeof result !== 'object') {
    return null;
  }
  if (result.ended === 'early') {
    return result.early && typeof result.early === 'object' ? result.early : { reason: 'operator-skip' };
  }
  if (result.early && typeof result.early === 'object' &&
    (result.early.reason === 'operator-skip' || Number.isFinite(result.early.requestedAt))) {
    return result.early;
  }
  return null;
}

/**
 * Static comparison archiving (设为参考 / 样张留档) is only valid when both
 * endpoint screenshots were actually recorded: 离场 before and 抵达 after.
 * The middle frame may be a deliberately explained blank for early ends.
 */
export function staticComparisonReady(take) {
  return endpointsAvailable(take);
}

export function assessPublication(take, summary = summarizeTake(take)) {
  const { recipe, layout, motion, legibility } = summary;
  const disposition = [];
  const early = earlyEnding(take);
  if (take.result.ended === 'incomplete') {
    disposition.push(issue('unfinished', '换场未完成', '复验完整的起止过程。'));
  }
  if (early) {
    disposition.push(issue(
      'early-ended',
      '主动提前结束',
      '操作人在「' + recipe.label + '」动画自然结束前按下「结束动画」并提前落位；' +
        '结束前确实录到的逐帧画面与截图均已保留，未采到的中途画面以空格留位说明。' +
        (endpointsAvailable(take)
          ? '两端截图齐全，可作静态对照留档，但不能按完整换场送刊。'
          : '两端截图不全，不能作静态对照留档，需重新录制。')
    ));
  }
  if (!endpointsAvailable(take)) {
    disposition.push(issue('missing-views', '缺少端点画面', '重新录制，保留离场和抵达两张实际截图。'));
  }
  if (!legibility.clear) {
    disposition.push(issue('captions', '端点题签不足', '确认两张截图中的选中题签都完整并有足够对比。'));
  }
  if (!layout.samePlate) {
    disposition.push(issue('plate', '端点选图不一致', '一次取样保留同一件版画。'));
  }
  if (!layout.commonDisplay) {
    disposition.push(issue('display', '显示环境发生变化', '尺寸对照需要相同的显示区与屏幕缩放。', 'note'));
  }
  if (motion.duration !== null && motion.duration > recipe.motionBudget) {
    disposition.push(issue('long-motion', '换场耗时超出配方', '当前配方的观察预算为 ' + recipe.motionBudget + ' ms。'));
  }
  if (motion.gaps.p95 !== null && motion.gaps.p95 > recipe.frameBudget) {
    disposition.push(issue('cadence', '部分帧间隔偏长', '发布说明将注明本机记录期间的绘制间隔。', 'note'));
  }
  return {
    state: disposition.some(entry => entry.severity === 'block') ? 'revise' : 'release',
    disposition,
    evidence: take.result.mode === 'native' ? 'motion' : 'stills',
    early: Boolean(early),
    staticArchive: endpointsAvailable(take)
  };
}

export function displayDisposition(verdict) {
  if (verdict?.early && verdict.state === 'revise' &&
      verdict.disposition.some(item => item.code === 'early-ended')) {
    return '提前结束 · 需补拍';
  }
  return verdict.state === 'release' ? '可送刊' : '需补拍';
}
