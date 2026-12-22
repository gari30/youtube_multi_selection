/**
 * @fileoverview 選択中の動画IDの管理。画面の要素は使い回されるので、IDだけを覚える。
 */
(() => {
  globalThis.ytms ??= {};

  class Selection {
    constructor() {
      /** @private {!Set<string>} */
      this.video_ids = new Set();
      /** @private {?string} Shift+クリックの起点。 */
      this.anchor_id = null;
    }

    /** @return {number} */
    get size() {
      return this.video_ids.size;
    }

    /** @return {!Array<string>} 選択した順の動画ID。 */
    getIds() {
      return [...this.video_ids];
    }

    /** @param {string} video_id */
    has(video_id) {
      return this.video_ids.has(video_id);
    }

    /** @param {string} video_id */
    toggle(video_id) {
      if (!this.video_ids.delete(video_id)) this.video_ids.add(video_id);
      this.anchor_id = video_id;
    }

    /**
     * 直前にクリックした動画から、指定した動画までをまとめて選択する。
     * @param {string} video_id
     * @param {!Array<string>} ordered_ids 画面に並んでいる順の動画ID。
     */
    selectRange(video_id, ordered_ids) {
      const start = ordered_ids.indexOf(this.anchor_id);
      const end = ordered_ids.indexOf(video_id);
      if (start < 0 || end < 0) {
        this.toggle(video_id);
        return;
      }
      const range =
          ordered_ids.slice(Math.min(start, end), Math.max(start, end) + 1);
      for (const id of range) this.video_ids.add(id);
      this.anchor_id = video_id;
    }

    /** @param {!Array<string>} video_ids */
    remove(video_ids) {
      for (const id of video_ids) this.video_ids.delete(id);
    }

    clear() {
      this.video_ids.clear();
      this.anchor_id = null;
    }
  }

  globalThis.ytms.Selection = Selection;
})();
