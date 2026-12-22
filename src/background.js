/**
 * @fileoverview ツールバーのアイコンが押されたときだけ、YouTubeのタブにスクリプトを入れる。
 * manifestのcontent_scriptsは使わないので、押すまではページ内で何も動かない。
 * データの扱いに同意してもらうまでは、押されても同意画面を開くだけにする。
 */

const YOUTUBE_ORIGIN = 'https://www.youtube.com';

const CONSENT_PAGE = 'src/consent/consent.html';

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

/**
 * 同意済みなら複数選択を切り替え、まだなら同意画面を開く。
 * @param {number} tab_id
 */
async function toggleOrAskConsent(tab_id) {
  const {has_consented} = await chrome.storage.local.get('has_consented');
  if (has_consented) {
    await toggleTab(tab_id);
    return;
  }
  // openerTabIdを付けると、同意画面を閉じたときに元のタブへ戻る。
  await chrome.tabs.create({
    url: `${CONSENT_PAGE}?tab_id=${tab_id}`,
    openerTabId: tab_id,
  });
}

/** @param {!Error} error */
function logToggleError(error) {
  console.error('複数選択を切り替えられませんでした', error);
}

chrome.action.onClicked.addListener((tab) => {
  if (!tab.url || new URL(tab.url).origin !== YOUTUBE_ORIGIN) return;
  toggleOrAskConsent(tab.id).catch(logToggleError);
});

chrome.runtime.onMessage.addListener((message, sender) => {
  switch (message.type) {
    // パネルの×で終了したときもバッジを合わせるため、オン/オフはページ側から受け取る。
    case 'enabled-changed':
      chrome.action.setBadgeText({
        tabId: sender.tab.id,
        text: message.is_enabled ? 'ON' : '',
      });
      break;
    // 同意画面で同意したら、アイコンを押したタブでそのままオンにする。
    case 'consented':
      toggleTab(message.tab_id).catch(logToggleError);
      break;
  }
});
