
import { applyRecipe, transitionSupport } from './recipes.js';

export function afterPaint() {
  return new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(time => resolve(time)));
  });
}

export class TransitionDirector {
  #document;
  #active = null;
  // A 结束动画 click can land in the short window after the run lock is on but
  // before run() has created the ViewTransition (the before screenshot is in
  // flight). The intent is kept here and consumed by the next run.
  #queuedSkipAt = null;

  constructor(doc = document) {
    this.#document = doc;
  }

  get busy() {
    return this.#active !== null;
  }

  /**
   * Records an operator request to end the animation early. Always accepted
   * while the workbench run lock is held: if the transition already exists it
   * is skipped immediately; otherwise the intent is applied as soon as the
   * transition is created. Returns false only when no run is armed.
   */
  skip(at = performance.now()) {
    const session = this.#active;
    if (!session) {
      this.#queuedSkipAt = at;
      return true;
    }
    session.requestSkip(at);
    return true;
  }

  async run({ direction, recipe, update, recorder }) {
    if (this.busy) {
      return null;
    }
    const doc = this.#document;
    const queuedSkipAt = this.#queuedSkipAt;
    this.#queuedSkipAt = null;
    const session = {
      transition: null,
      recorder,
      queued: queuedSkipAt !== null,
      skipRequestedAt: null,
      skipAppliedAt: null,
      requestSkip(at = performance.now()) {
        if (this.skipRequestedAt === null) {
          this.skipRequestedAt = at;
        }
        this.recorder?.markEarly?.(this.skipRequestedAt);
        this.applySkip(at);
      },
      applySkip(at = performance.now()) {
        if (this.skipAppliedAt !== null || !this.transition) {
          return;
        }
        this.skipAppliedAt = at;
        try {
          this.transition.skipTransition();
        } catch (error) {
          recorder.note('skip', error.message);
        }
      }
    };
    this.#active = session;
    if (queuedSkipAt !== null) {
      // The earliest click was captured before run() reached the transition;
      // stamp it on the recorder now and apply once the transition exists.
      session.requestSkip(queuedSkipAt);
    }
    applyRecipe(doc.documentElement, recipe, direction);
    let mode = 'native';
    let browserError;
    try {
      await afterPaint();
      await recorder.still('before');
      if (transitionSupport(doc)) {
        const transition = doc.startViewTransition(async () => {
          recorder.phase('update');
          await update();
        });
        session.transition = transition;
        if (session.skipRequestedAt !== null) {
          // The operator pressed 结束动画 before the transition object existed.
          session.applySkip(performance.now());
        }
        const ready = transition.ready.then(() => {
          recorder.phase('ready');
          recorder.watchMiddle(recipe.ms);
        }, error => {
          browserError = error.name;
          recorder.note('ready', error.name);
        });
        const updated = transition.updateCallbackDone.then(() => recorder.phase('committed'));
        await Promise.all([ready, updated, transition.finished]);
      } else {
        mode = 'instant';
        recorder.phase('update');
        await update();
        recorder.phase('committed');
      }
      recorder.phase('finished');
      await recorder.waitForExposure();
      await afterPaint();
      await recorder.still('after');
      const early = session.skipRequestedAt !== null && mode === 'native'
        ? {
            reason: 'operator-skip',
            requestedAt: recorder.elapsed(session.skipRequestedAt),
            appliedAt: session.skipAppliedAt === null ? null : recorder.elapsed(session.skipAppliedAt),
            queuedBeforeTransition: session.queued
          }
        : null;
      return { mode, browserError, ended: early ? 'early' : 'finished', early };
    } catch (error) {
      recorder.note('run', error.message);
      const early = session.skipRequestedAt !== null
        ? {
            reason: 'operator-skip',
            requestedAt: recorder.elapsed(session.skipRequestedAt),
            appliedAt: session.skipAppliedAt === null ? null : recorder.elapsed(session.skipAppliedAt),
            queuedBeforeTransition: session.queued
          }
        : null;
      return { mode, browserError: error.name, ended: 'incomplete', early };
    } finally {
      this.#active = null;
      // Drop any stray click that arrived after this run consumed its intent.
      this.#queuedSkipAt = null;
    }
  }
}
