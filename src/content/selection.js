/**
 * @fileoverview 選択中の動画の管理。画面の要素は使い回されるので、IDとタイトルだけを覚える。
 */
(() => {
  globalThis.ytms ??= {};

  class Selection {
    constructor() {
      /** @private {!Map<string, string>} 動画IDとタイトル。 */
      this.titles = new Map();
      /** @private {?string} Shift+クリックの起点。 */
      this.anchor_id = null;
    }

    /** @return {number} */
    get size() {
      return this.titles.size;
    }

    /** @return {!Array<{video_id: string, title: string}>} 選択した順の動画。 */
    getVideos() {
      return [...this.titles].map(([video_id, title]) => ({video_id, title}));
    }

    /** @param {string} video_id */
    has(video_id) {
      return this.titles.has(video_id);
    }

    /** @param {{video_id: string, title: string}} video */
    toggle({video_id, title}) {
      if (!this.titles.delete(video_id)) this.titles.set(video_id, title);
      this.anchor_id = video_id;
    }

    /**
     * 直前にクリックした動画から、指定した動画までをまとめて選択する。
     * @param {{video_id: string, title: string}} video
     * @param {!Array<{video_id: string, title: string}>} ordered_videos
     *     画面に並んでいる順の動画。
     */
    selectRange(video, ordered_videos) {
      const ordered_ids = ordered_videos.map(({video_id}) => video_id);
      const start = ordered_ids.indexOf(this.anchor_id);
      const end = ordered_ids.indexOf(video.video_id);
      if (start < 0 || end < 0) {
        this.toggle(video);
        return;
      }
      const range = ordered_videos.slice(
          Math.min(start, end), Math.max(start, end) + 1);
      for (const {video_id, title} of range) this.titles.set(video_id, title);
      this.anchor_id = video.video_id;
    }

    /** @param {!Array<string>} video_ids */
    remove(video_ids) {
      for (const id of video_ids) this.titles.delete(id);
    }

    clear() {
      this.titles.clear();
      this.anchor_id = null;
    }
  }

  globalThis.ytms.Selection = Selection;
})();
