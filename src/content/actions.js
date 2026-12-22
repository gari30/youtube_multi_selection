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
   * 見出しの下に、動画のタイトルを1行ずつ並べる。
   * @param {string} heading
   * @param {!Array<{title: string}>} videos
   * @return {!Array<string>} 動画がなければ空。
   */
  function formatTitles(heading, videos) {
    if (videos.length === 0) return [];
    return [heading, ...videos.map(({title}) => `- ${title}`)];
  }

  const ADD_TO_PLAYLIST = {
    label: 'プレイリストに追加',
    style: 'primary',
    isAvailable: () => true,
    async run({context, videos, panel, signal, deselect, unmarkRemoved}) {
      panel.showMessage('プレイリストを読み込み中…');
      const video_ids = videos.map(({video_id}) => video_id);
      const playlists =
          (await globalThis.ytms.api.fetchPlaylists(video_ids[0], signal))
              .filter(({id}) => id !== context.playlist_id);
      panel.showMessage('');
      const playlist = await panel.pickPlaylist(
          `${videos.length}件の追加先を選択`, playlists);
      if (!playlist) return '';

      panel.showMessage('追加中…');
      const added_ids = await globalThis.ytms.api.addVideos(
          playlist.id, video_ids, signal);
      if (!added_ids) {
        return `「${playlist.title}」に送りましたが、どの動画が追加されたかを` +
            '確認できませんでした。プレイリストを開いて確かめてください。';
      }
      deselect(added_ids);
      unmarkRemoved(playlist.id, added_ids);

      const added = videos.filter(({video_id}) => added_ids.includes(video_id));
      const failed =
          videos.filter(({video_id}) => !added_ids.includes(video_id));
      if (failed.length === 0) {
        return `${added.length}件を「${playlist.title}」に追加しました。`;
      }
      return [
        ...formatTitles('成功:', added),
        ...formatTitles('失敗:', failed),
        '※失敗した動画は、すでに入っている可能性があります。',
      ].join('\n');
    },
  };

  const REMOVE_FROM_PLAYLIST = {
    label: 'プレイリストから削除',
    style: 'danger',
    // 自分で作ったプレイリスト(PL)と「後で見る」(WL)だけを対象にする。
    isAvailable: ({playlist_id}) => /^(PL|WL$)/.test(playlist_id ?? ''),
    async run({context, videos, panel, signal, deselect, markRemoved}) {
      const title = globalThis.ytms.page.getPageTitle();
      const is_confirmed = await panel.confirm(
          `「${title}」から${videos.length}件を削除しますか?`, '削除');
      if (!is_confirmed) return '';

      panel.showMessage('削除中…');
      const video_ids = videos.map(({video_id}) => video_id);
      await globalThis.ytms.api.removeVideos(
          context.playlist_id, video_ids, signal);
      deselect(video_ids);
      markRemoved(context.playlist_id, video_ids);
      return `${videos.length}件を「${title}」から削除しました。`;
    },
  };

  globalThis.ytms.ACTIONS = [ADD_TO_PLAYLIST, REMOVE_FROM_PLAYLIST];
})();
