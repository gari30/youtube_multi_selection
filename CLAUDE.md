# まとめて選択 for YouTube™(Chrome拡張機能)

使い方・ファイルの役割・機能の増やし方は [README.md](README.md) を見る。
Chromeウェブストアに出す手順と入力内容は [docs/store_listing.md](docs/store_listing.md) を見る。使うデータ・権限・機能を変えたら、こっちも合わせて直す。

## 守ること

- オフのときはページ内で何も動かさない。manifestの `content_scripts` は使わず、アイコンのクリックで入れる。オフにしたら、監視・要素・属性をすべて取り除く
- 権限は `activeTab`・`scripting`・`storage`(同意したことの記録だけに使う)で済ませる。増やすときはユーザーに確認する
- 同意([src/consent](src/consent))をもらうまで、ページのデータを読まない。扱うデータを変えたら、同意画面の説明も合わせて直す
- YouTubeのAPIを何度も呼ばない(制限・BANを避けるため)。`browse/edit_playlist` は1回の操作につき1回だけ送り、失敗しても送り直さず、エラーとして表示する
- `innerHTML` は使わず、`textContent` と要素の作成で書く(YouTubeはTrusted Typesを使っている)
- 拡張機能の名前にGoogleの商標を使うときは、「〇〇 for YouTube™」の形にする([ストアの決まり](https://developer.chrome.com/docs/webstore/branding))

## YouTubeについて分かっていること(2026-12-22に未ログインで確認)

- チャンネルの動画・ショート・ライブ(URLは `/streams`)は `ytd-rich-item-renderer`、プレイリストは `yt-lockup-view-model`。ショートだけのプレイリストは `ytd-rich-item-renderer`。プレイリストで以前使われていた `ytd-playlist-video-renderer` は出てこなかった
- 要素は画面の移動で使い回されるので、選択は要素ではなく動画IDで覚える
- `playlist/get_add_to_playlist` は、未ログインだと401を返す(APIの入口は残っている)
- プレイリストの一覧取得・追加・削除は、ログインしたChromeでユーザーが動作を確認した(2026-12-22)
- `browse/edit_playlist` の追加に付ける `dedupeOption` は、`DEDUPE_OPTION_DROP_DUPLICATE` を受け付ける(知らない値だと400になる)。入っている動画と入っていない動画を混ぜて送ると、入っていない動画だけが追加される(ログインしたChromeでユーザーが確認した)

## 動作確認

- ブランド版のChromeは `--load-extension` が使えないことがある。Edgeは `--headless=new --load-extension=<フォルダ>` で読み込めた
- 自動操作ではアイコンのクリックを再現できず、`activeTab` の権限が付かない。確認用のコピーの `host_permissions` に `https://www.youtube.com/*` を足し、Service Workerの `toggleTab(tab_id)` を直接呼ぶ(同意画面から確かめるときは `toggleOrAskConsent(tab_id)`)
