/**
 * @fileoverview YouTubeのサイト自身が使っている内部API(youtubei)の呼び出し。
 * 公開APIではないので、YouTube側の変更で動かなくなることがある。
 */
(() => {
  globalThis.ytms ??= {};

  const ORIGIN = 'https://www.youtube.com';

  /** 1回のリクエストでまとめて編集する件数。上限は公開されていないので控えめにする。 */
  const EDIT_CHUNK_SIZE = 50;

  /** 動画ごとの問題(追加済みなど)の可能性があり、1件ずつやり直す意味があるHTTPステータス。 */
  const RETRYABLE_STATUSES = [400, 409];

  let config = null;

  class ApiError extends Error {
    /**
     * @param {string} message
     * @param {number=} status HTTPステータス。
     */
    constructor(message, status = 0) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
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
      throw new ApiError(
          `YouTubeのエラー(${response.status}): ${detail}`, response.status);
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
   * @param {string} playlist_id
   * @param {!Array<!Object>} actions
   * @param {!AbortSignal} signal
   * @return {!Promise<boolean>} 編集できたらtrue。
   */
  async function editPlaylist(playlist_id, actions, signal) {
    try {
      const data = await post(
          'browse/edit_playlist', {playlistId: playlist_id, actions}, signal);
      return data.status === 'STATUS_SUCCEEDED';
    } catch (error) {
      if (RETRYABLE_STATUSES.includes(error.status)) return false;
      throw error;
    }
  }

  /**
   * まとめて編集する。まとめて失敗したときは、1件ずつやり直して失敗した動画を特定する。
   * @param {string} playlist_id
   * @param {!Array<string>} video_ids
   * @param {function(string): !Object} createAction 動画IDから編集内容を作る関数。
   * @param {!AbortSignal} signal
   * @param {function(number)} onProgress 処理が終わった件数を受け取る。
   * @return {!Promise<{done_ids: !Array<string>, failed_ids: !Array<string>,
   *     error: ?Error}>} 途中で中断したときは、errorに原因が入る。
   */
  async function editVideos(
      playlist_id, video_ids, createAction, signal, onProgress) {
    const done_ids = [];
    const failed_ids = [];
    try {
      for (let i = 0; i < video_ids.length; i += EDIT_CHUNK_SIZE) {
        const chunk = video_ids.slice(i, i + EDIT_CHUNK_SIZE);
        if (await editPlaylist(playlist_id, chunk.map(createAction), signal)) {
          done_ids.push(...chunk);
        } else if (chunk.length === 1) {
          failed_ids.push(...chunk);
        } else {
          for (const video_id of chunk) {
            const is_done = await editPlaylist(
                playlist_id, [createAction(video_id)], signal);
            (is_done ? done_ids : failed_ids).push(video_id);
            onProgress(done_ids.length + failed_ids.length);
          }
        }
        onProgress(done_ids.length + failed_ids.length);
      }
    } catch (error) {
      return {done_ids, failed_ids, error};
    }
    return {done_ids, failed_ids, error: null};
  }

  /** プレイリストに追加する。引数と戻り値はeditVideosを参照。 */
  function addVideos(playlist_id, video_ids, signal, onProgress) {
    return editVideos(
        playlist_id, video_ids,
        (video_id) => ({action: 'ACTION_ADD_VIDEO', addedVideoId: video_id}),
        signal, onProgress);
  }

  /** プレイリストから削除する。引数と戻り値はeditVideosを参照。 */
  function removeVideos(playlist_id, video_ids, signal, onProgress) {
    return editVideos(
        playlist_id, video_ids,
        (video_id) => ({
          action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID',
          removedVideoId: video_id,
        }),
        signal, onProgress);
  }

  globalThis.ytms.api = {setConfig, fetchPlaylists, addVideos, removeVideos};
})();
