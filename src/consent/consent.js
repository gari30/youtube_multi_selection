/**
 * @fileoverview 初めて使うときに、データの扱いを説明して同意をもらう画面。
 * background.jsが、アイコンを押したタブのIDを `?tab_id=` に付けて開く。
 */

async function closePage() {
  const tab = await chrome.tabs.getCurrent();
  await chrome.tabs.remove(tab.id);
}

document.getElementById('agree').addEventListener('click', async () => {
  const tab_id = Number(new URLSearchParams(location.search).get('tab_id'));
  await chrome.storage.local.set({has_consented: true});
  await chrome.runtime.sendMessage({type: 'consented', tab_id});
  await closePage();
});

document.getElementById('decline').addEventListener('click', closePage);
