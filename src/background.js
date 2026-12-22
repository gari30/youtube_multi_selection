/**
 * @fileoverview ツールバーのアイコンが押されたときだけ、YouTubeのタブにスクリプトを入れる。
 * manifestのcontent_scriptsは使わないので、押すまではページ内で何も動かない。
 */

const YOUTUBE_ORIGIN = 'https://www.youtube.com';

/** ページに入れるファイル。上から順に実行されるので、依存される側を先に書く。 */
const CONTENT_FILES = [
  'src/content/youtube_page.js',
  'src/content/youtube_api.js',
  'src/content/selection.js',
  'src/content/panel.js',
  'src/content/actions.js',
  'src/content/main.js',
];

/**
 * YouTubeのページが持っている設定のうち、APIの呼び出しに必要なものを返す。
 * ページ側(MAINワールド)で実行されるので、この関数の外の変数は使えない。
 * @return {?Object}
 */
function readYoutubeConfig() {
  const ytcfg = window.ytcfg;
  if (!ytcfg) return null;
  return {
    is_logged_in: Boolean(ytcfg.get('LOGGED_IN')),
    innertube_context: ytcfg.get('INNERTUBE_CONTEXT'),
    client_name: ytcfg.get('INNERTUBE_CONTEXT_CLIENT_NAME'),
    client_version: ytcfg.get('INNERTUBE_CLIENT_VERSION'),
    session_index: ytcfg.get('SESSION_INDEX') ?? null,
    delegated_session_id: ytcfg.get('DELEGATED_SESSION_ID') ?? null,
    user_session_id: ytcfg.get('USER_SESSION_ID') ?? null,
    datasync_id: ytcfg.get('DATASYNC_ID') ?? null,
  };
}

/**
 * 複数選択のオン/オフを切り替える。初回だけスクリプトを入れる。
 * @param {number} tab_id
 */
async function toggleTab(tab_id) {
  const target = {tabId: tab_id};
  const [{result: is_toggled}] = await chrome.scripting.executeScript({
    target,
    func: () => {
      if (!globalThis.ytms?.main) return false;
      globalThis.ytms.main.toggle();
      return true;
    },
  });
  if (is_toggled) return;

  const [{result: config}] = await chrome.scripting.executeScript({
    target,
    world: 'MAIN',
    func: readYoutubeConfig,
  });
  await chrome.scripting.executeScript({target, files: CONTENT_FILES});
  await chrome.scripting.executeScript({
    target,
    func: (youtube_config) => {
      globalThis.ytms.api.setConfig(youtube_config);
      globalThis.ytms.main.toggle();
    },
    args: [config],
  });
}

chrome.action.onClicked.addListener((tab) => {
  if (!tab.url || new URL(tab.url).origin !== YOUTUBE_ORIGIN) return;
  toggleTab(tab.id).catch((error) => {
    console.error('複数選択を切り替えられませんでした', error);
  });
});

// パネルの×で終了したときもバッジを合わせるため、オン/オフはページ側から受け取る。
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type !== 'enabled-changed' || !sender.tab) return;
  chrome.action.setBadgeText({
    tabId: sender.tab.id,
    text: message.is_enabled ? 'ON' : '',
  });
});
