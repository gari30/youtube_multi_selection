/**
 * @fileoverview 選択した動画に対する操作の一覧。
 * 機能を増やすときは、ACTIONSに1つ足せばパネルにボタンが出る。
 *
 * 各操作の項目:
 *   label: ボタンの文字。
 *   style: ボタンの見た目(primary・dangerなど。panel.jsのCSSを参照)。
 *   isAvailable(context): その画面でボタンを出すか。
 *   run(app): 処理の本体。戻り値の文字列がパネルに表示される。
 *       appの中身はmain.jsのcreateAppを参照。
 */
(() => {
  globalThis.ytms ??= {};

  /**
   * 結果の文章を作る。
   * @param {{done_ids: !Array<string>, failed_ids: !Array<string>,
   *     error: ?Error}} result
   * @param {string} done_text 成功した件数に続ける文。
   * @param {string} failed_text 失敗した件数に続ける文。
   * @return {string}
   */
  function formatResult({done_ids, failed_ids, error}, done_text, failed_text) {
    const lines = [];
    if (done_ids.length > 0) lines.push(`${done_ids.length}件${done_text}`);
    if (failed_ids.length > 0) lines.push(`${failed_ids.length}件${failed_text}`);
    if (error) lines.push(`途中で止まりました。${error.message}`);
    return lines.join(' ');
  }

  const ADD_TO_PLAYLIST = {
    label: 'プレイリストに追加',
    style: 'primary',
    isAvailable: () => true,
    async run({context, video_ids, panel, signal, showProgress, deselect,
      unmarkRemoved}) {
      panel.showMessage('プレイリストを読み込み中…');
      const playlists =
          (await globalThis.ytms.api.fetchPlaylists(video_ids[0], signal))
              .filter(({id}) => id !== context.playlist_id);
      panel.showMessage('');
      const playlist = await panel.pickPlaylist(
          `${video_ids.length}件の追加先を選択`, playlists);
      if (!playlist) return '';

      showProgress(0);
      const result = await globalThis.ytms.api.addVideos(
          playlist.id, video_ids, signal, showProgress);
      deselect(result.done_ids);
      unmarkRemoved(playlist.id, result.done_ids);
      return formatResult(
          result, `を「${playlist.title}」に追加しました。`,
          'は追加できませんでした(すでに入っている可能性があります)。');
    },
  };

  const REMOVE_FROM_PLAYLIST = {
    label: 'プレイリストから削除',
    style: 'danger',
    // 自分で作ったプレイリスト(PL)と「後で見る」(WL)だけを対象にする。
    isAvailable: ({playlist_id}) => /^(PL|WL$)/.test(playlist_id ?? ''),
    async run({context, video_ids, panel, signal, showProgress, deselect,
      markRemoved}) {
      const title = globalThis.ytms.page.getPageTitle();
      const is_confirmed = await panel.confirm(
          `「${title}」から${video_ids.length}件を削除しますか?`, '削除');
      if (!is_confirmed) return '';

      showProgress(0);
      const result = await globalThis.ytms.api.removeVideos(
          context.playlist_id, video_ids, signal, showProgress);
      deselect(result.done_ids);
      markRemoved(context.playlist_id, result.done_ids);
      return formatResult(
          result, `を「${title}」から削除しました。`,
          'は削除できませんでした。');
    },
  };

  globalThis.ytms.ACTIONS = [ADD_TO_PLAYLIST, REMOVE_FROM_PLAYLIST];
})();
