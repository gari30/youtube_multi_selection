/**
 * @fileoverview YouTubeのサイト自身が使っている内部API(youtubei)の呼び出し。
 * 公開APIではないので、YouTube側の変更で動かなくなることがある。
 */
(() => {
  globalThis.ytms ??= {};

  const ORIGIN = 'https://www.youtube.com';

  let config = null;

  class ApiError extends Error {
    /**
     * @param {string} message パネルにそのまま表示される文章。
     */
    constructor(message) {
      super(message);
      this.name = 'ApiError';
    }
  }

  /** @param {?Object} new_config background.jsのreadYoutubeConfigの戻り値。 */
  function setConfig(new_config) {
    config = new_config;
  }

  /**
   * @param {string} name
   * @return {?string}
   */
  function readCookie(name) {
    const prefix = `${name}=`;
    const entry = document.cookie.split('; ').find((c) => c.startsWith(prefix));
    return entry ? entry.slice(prefix.length) : null;
  }

  /**
   * @param {string} text
   * @return {!Promise<string>}
   */
  async function sha1Hex(text) {
    const digest =
        await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
  }

  /**
   * アカウントのIDを取り出す。DATASYNC_IDは「ブランドアカウント||ユーザー」か
   * 「ユーザー||」の形をしている。
   * @return {{delegated_id: ?string, user_id: ?string}}
   */
  function getSessionIds() {
    const [first, second] = (config.datasync_id ?? '').split('||');
    return {
      delegated_id: config.delegated_session_id || (second ? first : null),
      user_id: config.user_session_id || second || first || null,
    };
  }

  /**
   * YouTubeのページと同じ認証ヘッダーを作る。
   * @return {!Promise<!Object<string, string>>}
   */
  async function createHeaders() {
    const sapisid = readCookie('SAPISID') ?? readCookie('__Secure-3PAPISID');
    if (!config?.is_logged_in || !sapisid) {
      throw new ApiError(
          'YouTubeにログインしてから、ページを再読み込みしてください。');
    }
    const {delegated_id, user_id} = getSessionIds();
    const timestamp = Math.floor(Date.now() / 1000);
    const hash_source = [user_id, timestamp, sapisid, ORIGIN]
        .filter((part) => part !== null).join(' ');
    const signature = [timestamp, await sha1Hex(hash_source)];
    if (user_id) signature.push('u');

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `SAPISIDHASH ${signature.join('_')}`,
      'X-Origin': ORIGIN,
      'X-Goog-AuthUser': String(config.session_index ?? 0),
      'X-Youtube-Client-Name': String(config.client_name),
      'X-Youtube-Client-Version': String(config.client_version),
    };
    if (delegated_id) headers['X-Goog-PageId'] = delegated_id;
    return headers;
  }

  /**
   * @param {string} path
   * @param {!Object} body
   * @param {!AbortSignal} signal
   * @return {!Promise<!Object>}
   */
  async function post(path, body, signal) {
    const response = await fetch(
        `${ORIGIN}/youtubei/v1/${path}?prettyPrint=false`, {
          method: 'POST',
          headers: await createHeaders(),
          body: JSON.stringify({context: config.innertube_context, ...body}),
          signal,
        });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      const detail = data?.error?.message ?? '応答を読み取れませんでした';
      throw new ApiError(`YouTubeのエラー(${response.status}): ${detail}`);
    }
    return data;
  }

  /**
   * 応答の中から、指定した名前の値をすべて集める。
   * 途中の階層が変わっても動くように、場所は決め打ちしない。
   * @param {*} node
   * @param {string} key
   * @param {!Array<*>=} found
   * @return {!Array<*>}
   */
  function collectByKey(node, key, found = []) {
    if (!node || typeof node !== 'object') return found;
    for (const [name, value] of Object.entries(node)) {
      if (name === key) found.push(value);
      else collectByKey(value, key, found);
    }
    return found;
  }

  /**
   * 追加先に選べる自分のプレイリストを返す。
   * @param {string} video_id
   * @param {!AbortSignal} signal
   * @return {!Promise<!Array<{id: string, title: string}>>}
   */
  async function fetchPlaylists(video_id, signal) {
    const data = await post(
        'playlist/get_add_to_playlist',
        {videoIds: [video_id], excludeWatchLater: false}, signal);
    const options = collectByKey(data, 'playlistAddToOptionRenderer');
    if (options.length === 0) {
      throw new ApiError('プレイリストの一覧を読み取れませんでした。');
    }
    return options.map(({playlistId, title}) => ({
      id: playlistId,
      title: title?.simpleText ??
          title?.runs?.map((run) => run.text).join('') ?? playlistId,
    }));
  }

  /**
   * プレイリストを編集する。
   * 短時間に何度も送ると制限されるおそれがあるので、何件でも1回で送り、
   * 失敗しても送り直さない。
   * @param {string} playlist_id
   * @param {!Array<!Object>} actions
   * @param {!AbortSignal} signal
   * @return {!Promise<!Object>} YouTubeの応答。
   */
  async function editPlaylist(playlist_id, actions, signal) {
    const data = await post(
        'browse/edit_playlist', {playlistId: playlist_id, actions}, signal);
    if (data.status !== 'STATUS_SUCCEEDED') {
      throw new ApiError('YouTubeがプレイリストの変更を受け付けませんでした。');
    }
    return data;
  }

  /**
   * プレイリストに追加する。すでに入っている動画は、YouTube側で省いてもらう。
   * @param {string} playlist_id
   * @param {!Array<string>} video_ids
   * @param {!AbortSignal} signal
   * @return {!Promise<?Array<string>>} 実際に追加された動画のID。
   *     応答に結果が入っていなければnull。
   */
  async function addVideos(playlist_id, video_ids, signal) {
    const data = await editPlaylist(
        playlist_id,
        video_ids.map((video_id) => ({
          action: 'ACTION_ADD_VIDEO',
          addedVideoId: video_id,
          dedupeOption: 'DEDUPE_OPTION_DROP_DUPLICATE',
        })),
        signal);
    if (!data.playlistEditResults) return null;
    return collectByKey(
        data.playlistEditResults, 'playlistEditVideoAddedResultData')
        .map(({videoId}) => videoId);
  }

  /**
   * プレイリストから削除する。
   * @param {string} playlist_id
   * @param {!Array<string>} video_ids
   * @param {!AbortSignal} signal
   */
  async function removeVideos(playlist_id, video_ids, signal) {
    await editPlaylist(
        playlist_id,
        video_ids.map((video_id) => ({
          action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID',
          removedVideoId: video_id,
        })),
        signal);
  }

  globalThis.ytms.api = {setConfig, fetchPlaylists, addVideos, removeVideos};
})();
