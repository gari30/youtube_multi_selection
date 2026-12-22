# Chromeウェブストアに出すときの入力内容

[デベロッパーダッシュボード](https://chrome.google.com/webstore/devconsole)に貼る文章と、出す手順です。

## 出す手順

1. `manifest.json` の `version` を、前に出したものより大きくしてコミットする
2. ZIPを作る(コミット済みのファイルだけが入る)

   ```powershell
   git archive --format=zip --output="$HOME\Downloads\youtube_multi_selection.zip" HEAD manifest.json src icons LICENSE
   ```

3. ダッシュボードでZIPをアップロードし、下の内容を入力する
4. 公開範囲(Visibility)を「限定公開」(Unlisted)にして、審査に出す

## ストアの掲載情報

名前と短い説明は、`manifest.json` の内容が使われます。

- カテゴリ: ツール
- 言語: 日本語
- アイコン: `icons/icon128.png`
- スクリーンショット: 1280×800か640×400を1枚以上(最大5枚)。アカウントの名前・アイコンと、人に見せたくないプレイリスト名が写らないようにする
- サポートのURL: `https://github.com/gari30/youtube_multi_selection/issues`

### 説明

```text
YouTubeの動画・ショート・ライブを複数選択して、プレイリストへの追加・削除をまとめて行う拡張機能です。

■ できること
・チャンネルの「動画」「ショート」「ライブ」から、選んだ動画をまとめてプレイリストに追加
・プレイリストから、選んだ動画をまとめて削除、または別のプレイリストに追加

■ 使い方
1. YouTubeを開いて、ツールバーのアイコンをクリックする(初回は、データの扱いの確認画面が開きます)
2. 動画をクリックして選ぶ(Shift+クリックで範囲をまとめて選択)
3. 画面の下に出るパネルのボタンで、追加・削除する
終わったら、もう一度アイコンをクリックするとオフになります。

■ データの扱い
・追加・削除のために、YouTubeのログインの情報(Cookie・アカウントのID)、ページの設定情報(言語・IPアドレスなど)、ページの動画・プレイリストの情報を使います
・送信先はYouTubeだけです。開発者やほかの会社には送りません
・アイコンをクリックして同意するまで、YouTubeのページでは何も動きません

■ ご注意
・YouTubeへのログインが必要です
・削除できるのは、自分で作ったプレイリストと「後で見る」だけです
・YouTubeの公開APIではなく、サイト自身が使っている仕組みを利用しています。YouTube側の変更で動かなくなることがあります
・YouTubeの公式の拡張機能ではありません

YouTube is a trademark of Google LLC. Use of this trademark is subject to Google Permissions.
```

## プライバシーへの取り組み

### 単一用途の説明

```text
YouTubeの動画を複数選択して、プレイリストへの追加・削除をまとめて行うことだけを目的とした拡張機能です。
```

### 権限が必要な理由

`activeTab`:

```text
利用者がツールバーのアイコンをクリックしたYouTubeのタブでだけ、複数選択の機能を動かすために使います。常にアクセスできるホスト権限は使いません。
```

`scripting`:

```text
アイコンのクリック後に、拡張機能に同梱したスクリプトをYouTubeのタブに入れて、動画の選択と操作パネルを表示するために使います。プレイリストの編集に必要なページの設定情報を読み取るためにも使います。
```

`storage`:

```text
データの扱いに利用者が同意したことを、ブラウザの中に記録するためだけに使います。それ以外のデータは保存しません。
```

### リモートコード

「いいえ」を選びます。実行するコードは、すべてパッケージに入っています。

### データの使用

項目名は、画面の表示と少し違うことがあります。選ぶのは次の4つです。

| 項目 | 選ぶ理由 |
| --- | --- |
| 個人を特定できる情報 | YouTubeのアカウントのIDを、YouTubeへの送信に使う |
| 位置情報 | YouTubeのページの設定情報に、地域とIPアドレスが入っていて、YouTubeへの送信に使う |
| 認証情報 | YouTubeのCookieから、認証用の値を作る |
| ウェブサイトのコンテンツ | 動画のIDとタイトル、プレイリストの名前を読み取る |

その下の3つの証明(第三者に販売しない・目的外に使わない・信用の判断に使わない)は、すべてチェックします。

### プライバシーポリシーのURL

```text
https://github.com/gari30/youtube_multi_selection/blob/master/PRIVACY.md
```

## 審査担当者向けのテスト手順

```text
1. Log in to YouTube and open any channel's "Videos" tab (e.g. https://www.youtube.com/@YouTube/videos).
2. Click the extension icon. On first use, a consent page opens. Click "同意して使う" (Agree).
3. Click two or more videos to select them. A panel appears at the bottom of the page.
4. Click "プレイリストに追加" (Add to playlist) and choose one of your playlists.
5. Open that playlist, click the extension icon, select the videos, and click "プレイリストから削除" (Remove from playlist).
6. Click the extension icon again to turn it off.
```
