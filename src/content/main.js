/**
 * @fileoverview 複数選択のオン/オフと、画面・選択・パネルのつなぎ込み。
 * オフにすると、イベントの監視も追加した要素もすべて取り除く。
 */
(() => {
  const {page, Selection, Panel, ACTIONS} = globalThis.ytms;

  /** カードに付ける属性。値はselectable・selected・removedのどれか。 */
  const STATE_ATTRIBUTE = 'data-ytms-state';

  /** 画面の変化をまとめて処理する間隔(ミリ秒)。 */
  const SYNC_DELAY_MS = 100;

  const PAGE_CSS = `
    [${STATE_ATTRIBUTE}] {
      position: relative !important;
      cursor: pointer !important;
      user-select: none !important;
    }
    [${STATE_ATTRIBUTE}] a { cursor: pointer !important; }
    [${STATE_ATTRIBUTE}]::after {
      content: "" !important;
      position: absolute !important;
      top: 8px; left: 8px; z-index: 100;
      display: flex !important; align-items: center; justify-content: center;
      box-sizing: border-box; width: 28px; height: 28px;
      border: 2px solid #fff; border-radius: 6px;
      background: rgb(0 0 0 / 60%); color: #0f0f0f;
      font: 700 18px/1 sans-serif; pointer-events: none;
    }
    [${STATE_ATTRIBUTE}="selected"] {
      outline: 3px solid #3ea6ff !important;
      outline-offset: 2px; border-radius: 12px;
      background: rgb(62 166 255 / 20%) !important;
    }
    [${STATE_ATTRIBUTE}="selected"]::after {
      content: "✓" !important; background: #3ea6ff;
    }
    [${STATE_ATTRIBUTE}="removed"] { display: none !important; }
    /* マウスを乗せると出るプレビューは、カードの上に重なってクリックを奪う。 */
    ytd-video-preview { display: none !important; }
  `;

  const selection = new Selection();

  /** プレイリストIDごとの、削除済みで画面から隠す動画ID。 */
  const removed_ids = new Map();

  let is_enabled = false;
  let is_busy = false;
  let context = null;
  let panel = null;
  let page_style = null;
  let observer = null;
  let sync_timer = 0;
  let abort_controller = null;

  /** @return {!Set<string>} 今のプレイリストの削除済みの動画ID。 */
  function getRemovedIds() {
    return removed_ids.get(context?.playlist_id) ?? new Set();
  }

  /**
   * 今の画面で選べるカードを返す。
   * @return {!Array<{card: !Element, video_id: string}>}
   */
  function getSelectableCards() {
    if (!context) return [];
    const removed = getRemovedIds();
    return page.getCards()
        .map((card) => ({card, video_id: page.getVideoId(card, context)}))
        .filter(({video_id}) => video_id && !removed.has(video_id));
  }

  /** 画面の種類・カードの印・パネルを、今の状態に合わせる。 */
  function sync() {
    clearTimeout(sync_timer);
    sync_timer = 0;
    const new_context = page.getContext();
    if (new_context?.key !== context?.key) {
      selection.clear();
      if (!is_busy) panel.showMessage('');
    }
    context = new_context;

    const removed = getRemovedIds();
    for (const card of page.getCards()) {
      const video_id = context && page.getVideoId(card, context);
      if (!video_id) {
        card.removeAttribute(STATE_ATTRIBUTE);
        continue;
      }
      let state = 'selectable';
      if (removed.has(video_id)) state = 'removed';
      else if (selection.has(video_id)) state = 'selected';
      if (card.getAttribute(STATE_ATTRIBUTE) !== state) {
        card.setAttribute(STATE_ATTRIBUTE, state);
      }
    }
    panel.update({count: selection.size, context, is_busy});
  }

  /** 変化が続く間に何度も処理しないよう、少し待ってからsyncする。 */
  function scheduleSync() {
    if (!sync_timer) sync_timer = setTimeout(sync, SYNC_DELAY_MS);
  }

  /** @param {!MouseEvent} event */
  function handleClick(event) {
    // Ctrl+クリックなどは、新しいタブで開くために通常どおり動かす。
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    // 「︙」メニューなどのボタンは、通常どおり動かす。
    if (event.target.closest('button')) return;
    const card = page.findCard(event.target);
    if (!card) return;
    sync();
    const video_id = context && page.getVideoId(card, context);
    if (!video_id) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (is_busy) return;
    if (event.shiftKey) {
      selection.selectRange(
          video_id, getSelectableCards().map((item) => item.video_id));
    } else {
      selection.toggle(video_id);
    }
    panel.showMessage('');
    sync();
  }

  /**
   * 操作(actions.js)に渡すものをまとめる。
   * @return {!Object}
   */
  function createApp() {
    const video_ids = selection.getIds();
    return {
      context,
      video_ids,
      panel,
      signal: abort_controller.signal,
      /** @param {number} done_count */
      showProgress: (done_count) => {
        panel?.showMessage(`処理中… ${done_count}/${video_ids.length}件`);
      },
      /** @param {!Array<string>} ids */
      deselect: (ids) => selection.remove(ids),
      /** 削除した動画を画面から隠す。YouTubeの画面は再読み込みまで変わらないため。 */
      markRemoved: (playlist_id, ids) => {
        const removed = removed_ids.get(playlist_id) ?? new Set();
        for (const id of ids) removed.add(id);
        removed_ids.set(playlist_id, removed);
      },
      /** 追加し直した動画を、また見えるようにする。 */
      unmarkRemoved: (playlist_id, ids) => {
        for (const id of ids) removed_ids.get(playlist_id)?.delete(id);
      },
    };
  }

  /** @param {!Object} action actions.jsの操作。 */
  async function runAction(action) {
    if (is_busy || selection.size === 0) return;
    const {signal} = abort_controller;
    is_busy = true;
    let message = '';
    try {
      const app = createApp();
      sync();
      message = await action.run(app);
    } catch (error) {
      message = error.message;
      if (!signal.aborted) console.error('[YouTube複数選択]', error);
    }
    // 処理中にオフにされたら、画面はもう片付いている。
    if (signal.aborted) return;
    is_busy = false;
    panel.showMessage(message);
    sync();
  }

  function enable() {
    is_enabled = true;
    is_busy = false;
    abort_controller = new AbortController();
    const {signal} = abort_controller;

    page_style = document.createElement('style');
    page_style.textContent = PAGE_CSS;
    document.head.append(page_style);
    panel = new Panel(ACTIONS, {
      onAction: runAction,
      onClear: () => {
        selection.clear();
        panel.showMessage('');
        sync();
      },
      onClose: disable,
    });

    // YouTubeより先に受け取るため、windowのキャプチャで監視する。
    window.addEventListener('click', handleClick, {capture: true, signal});
    document.addEventListener('yt-navigate-finish', scheduleSync, {signal});
    observer = new MutationObserver(scheduleSync);
    observer.observe(document.querySelector('ytd-page-manager') ?? document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'hidden'],
    });
    sync();
    notifyEnabled();
  }

  function disable() {
    const has_removed = getRemovedIds().size > 0;
    is_enabled = false;
    abort_controller.abort();
    observer.disconnect();
    clearTimeout(sync_timer);
    sync_timer = 0;
    panel.destroy();
    page_style.remove();
    for (const card of document.querySelectorAll(`[${STATE_ATTRIBUTE}]`)) {
      card.removeAttribute(STATE_ATTRIBUTE);
    }
    selection.clear();
    removed_ids.clear();
    context = null;
    notifyEnabled();
    // 隠していた削除済みの動画がまた見えてしまうので、最新の状態を読み込み直す。
    if (has_removed) location.reload();
  }

  /** アイコンのバッジを合わせてもらう。 */
  function notifyEnabled() {
    // 拡張機能を更新した直後は、古いスクリプトから送れないことがある。
    if (!chrome.runtime?.id) return;
    chrome.runtime.sendMessage({type: 'enabled-changed', is_enabled});
  }

  function toggle() {
    if (is_enabled) disable();
    else enable();
  }

  globalThis.ytms.main = {toggle};
})();
