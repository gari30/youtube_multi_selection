/**
 * @fileoverview YouTubeの画面の構造に依存する処理。
 * YouTubeの画面が変わって動かなくなったら、まずこのファイルを直す。
 */
(() => {
  globalThis.ytms ??= {};

  /** 動画・ショート1件分の要素。入れ子になる場合は一番外側を1件として扱う。 */
  const CARD_SELECTOR = [
    'ytd-rich-item-renderer', // チャンネルの一覧、ショートだけのプレイリスト
    'yt-lockup-view-model', // プレイリスト
    'ytm-shorts-lockup-view-model', // ショート
    'ytd-playlist-video-renderer', // 旧デザインのプレイリスト
  ].join(',');

  /** 表示中のページ。YouTubeは前に開いたページもhiddenで残している。 */
  const ACTIVE_PAGE_SELECTOR = 'ytd-browse:not([hidden])';

  const VIDEO_LINK_SELECTOR = 'a[href*="/watch?"], a[href*="/shorts/"]';

  /** チャンネルの「動画」「ショート」「ライブ」(streams)のURL。 */
  const CHANNEL_PATH_PATTERN =
      /^\/(@[^/]+|(?:channel|c|user)\/[^/]+)\/(videos|shorts|streams)\/?$/;

  /**
   * 今の画面の種類を返す。keyが変わると選択が解除される。
   * @return {?{kind: string, key: string, playlist_id: ?string}}
   *     複数選択の対象ではない画面ならnull。
   */
  function getContext() {
    const url = new URL(location.href);
    if (url.pathname === '/playlist') {
      const playlist_id = url.searchParams.get('list');
      if (!playlist_id) return null;
      return {kind: 'playlist', key: `playlist:${playlist_id}`, playlist_id};
    }
    const match = url.pathname.match(CHANNEL_PATH_PATTERN);
    if (!match) return null;
    const [, channel, tab] = match;
    return {
      kind: 'channel',
      key: `channel:${channel}/${tab}`,
      playlist_id: null,
    };
  }

  /**
   * カードの動画IDを返す。
   * @param {!Element} card
   * @param {!Object} context
   * @return {?string} 選択の対象ではないカードならnull。
   */
  function getVideoId(card, context) {
    const link = card.querySelector(VIDEO_LINK_SELECTOR);
    if (!link) return null;
    const url = new URL(link.href);
    if (url.pathname.startsWith('/shorts/')) {
      return url.pathname.split('/')[2] || null;
    }
    // プレイリストの下に出る「おすすめ」は、リンクに今のプレイリストのIDが付かない。
    if (context.kind === 'playlist' &&
        url.searchParams.get('list') !== context.playlist_id) {
      return null;
    }
    return url.searchParams.get('v');
  }

  /**
   * カードの動画のタイトルを返す。
   * @param {!Element} card
   * @return {string} 読み取れなければ空文字。
   */
  function getVideoTitle(card) {
    return card.querySelector('h3')?.textContent.trim() ?? '';
  }

  /**
   * 要素を含む、一番外側のカードを返す。
   * @param {!Element} element
   * @return {?Element}
   */
  function findCard(element) {
    let card = element.closest(CARD_SELECTOR);
    while (card) {
      const outer_card = card.parentElement?.closest(CARD_SELECTOR);
      if (!outer_card) break;
      card = outer_card;
    }
    return card?.closest(ACTIVE_PAGE_SELECTOR) ? card : null;
  }

  /**
   * 表示中のページのカードを、画面の並び順で返す。
   * @return {!Array<!Element>}
   */
  function getCards() {
    const page = document.querySelector(ACTIVE_PAGE_SELECTOR);
    if (!page) return [];
    return [...page.querySelectorAll(CARD_SELECTOR)].filter(
        (card) => !card.parentElement.closest(CARD_SELECTOR));
  }

  /**
   * ページのタイトル(プレイリストの画面ではプレイリスト名)を返す。
   * @return {string}
   */
  function getPageTitle() {
    return document.title.replace(/^\(\d+\+?\) /, '').replace(/ - YouTube$/, '');
  }

  globalThis.ytms.page = {
    getContext,
    getVideoId,
    getVideoTitle,
    findCard,
    getCards,
    getPageTitle,
  };
})();
