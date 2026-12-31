<div class="info-wrapper">
  <div class="info-brand">
    <img src="/massdriver-icon.svg" alt="Mass Driver" width="30" height="30" />
    <h1>使い方ガイド</h1>
  </div>

  <section class="info-section">
    <h2>Mass Driver とは？</h2>
    <p>
      Bluesky / Nostr / ActivityPub への投稿をもっと便利にするための専用アプリです。<br />
      複数アカウントへの同時投稿や、画像の自動リサイズなど、日々のポストを快適にする機能が詰まっています。
    </p>
  </section>

  <section class="info-quick-start">
    <h2>はじめかた（Bluesky の場合・3ステップ）</h2>
    <ol class="info-steps">
      <li>
        <strong>アプリパスワードを発行する</strong>
        <span>安全のため、普段のパスワードではなく、Bluesky の<a href="https://bsky.app/settings/app-passwords" target="_blank" rel="noreferrer">設定画面</a>から専用のパスワードを作成してください。</span>
      </li>
      <li>
        <strong>ログインする</strong>
        <span>作成したパスワードと、あなたのハンドル（例: <code>shino3.bsky.social</code>）を入力してログインします。</span>
      </li>
      <li>
        <strong>投稿先を選んで投稿</strong>
        <span>あとは投稿先のアカウントを選んで「投稿」を押すだけ（パソコンでは Ctrl + Enter でも投稿できます）。複数のアカウントへ同時に投稿することもできます。</span>
      </li>
    </ol>
    <div class="info-quick-start-cta">
      <a href="/login" class="btn btn-primary">ログイン画面へ進む</a>
    </div>
  </section>

  <section class="info-section">
    <h2>便利な機能</h2>

    <h3>複数アカウントへの同時投稿</h3>
    <p>
      「アカウント」画面から複数のアカウントを登録できます。投稿時にチェックを入れるだけで、選んだアカウントすべてに同じ内容をポストできます。
    </p>

    <h3>ActivityPub（Mastodon など）のアカウントを追加する</h3>
    <ol>
      <li>ログイン画面か「アカウント」画面で「ActivityPub」タブを開き、サーバー名（例: <code>mastodon.social</code>）を入力して「ログイン画面へ進む」を押します。</li>
      <li>サーバーのログイン画面でログインし、投稿を許可すると、Mass Driver に戻って追加が完了します。</li>
    </ol>
    <p>
      対応ソフトは Mastodon・Pleroma・Akkoma・GoToSocial など、Mastodon 互換の API を持つサーバーです（Misskey には対応していません）。<br />
      投稿の公開範囲は、サーバー側のアカウント設定にある既定の公開範囲に従います。
    </p>

    <h3>画像の自動リサイズ</h3>
    <p>
      画像は最大 20 枚まで添付できます。Bluesky（2MB / 2000px・1 投稿 10 枚まで）や Nostr・ActivityPub など、投稿先の制限に合わせて端末側で自動的に縮小・圧縮します。1 投稿に入りきらない画像は、スレッドで続けて投稿します。
    </p>

    <h3>リッチテキスト対応</h3>
    <ul>
      <li><code>@</code> から始めると、ユーザーへのメンションができます</li>
      <li>URL を入力すると、自動的にリンクカードが作成されます（画像を添付したときは画像を優先します）</li>
      <li><code>#</code> から始めると、ハッシュタグとして認識されます</li>
    </ul>

    <h3>ハッシュタグ履歴・テンプレート</h3>
    <p>
      よく使うハッシュタグは投稿欄の下に並び、ワンタップで入力できます。<br />
      よく使う挨拶や定型文は、投稿画面の「定型文とタグ」ボタンから保存しておくと、いつでもすぐに呼び出せます。
    </p>

    <h3>通知のまとめ見</h3>
    <p>
      登録しているすべてのアカウントの通知を、ひとつの画面でまとめて確認できます。リプライや「いいね」などで絞り込むことも可能です。
    </p>
  </section>

  <section class="info-section">
    <h2>スマホや他アプリからの共有</h2>
    <p>
      ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選ぶと、スマートフォンのアプリのように使うことができます。
    </p>
    <ul>
      <li><strong>Android や PC（Chrome / Edge）：</strong> OS の共有メニューから「Mass Driver」を選んで、見ているページの URL やテキストを直接投稿画面に送ることができます。写真アプリやカメラアプリの共有メニューからは、画像も直接送れます（最大 20 枚）。</li>
      <li><strong>iOS（Safari）：</strong> 共有メニューからの直接送信（テキスト・画像とも）には対応していません。画像は投稿画面のカメラボタンか画像添付ボタンから追加してください。テキストは「シェア URL」機能（<code>?intent=</code> を付けたリンク）を利用することで、ブログの共有ボタンなどから投稿画面を開くことができます。</li>
    </ul>
  </section>

  <section class="info-section">
    <h2>安心してお使いいただくために</h2>
    <p>
      パスワードなどのログイン情報や、保存したテンプレートは、すべて<strong>お使いの端末（ブラウザの中）</strong>にのみ保存されます。<br />
      Mass Driver のサーバーにあなたのデータが送られることはないため、安心してお使いいただけます。<br />
      <small>※ブラウザの履歴やデータを消去すると、自動的にログアウトされます。</small>
    </p>
  </section>

  <div class="info-cta">
    <a href="/" class="btn btn-primary">投稿画面へ</a>
    <p class="info-cta-note">未ログインの場合はログイン画面に移動します</p>
  </div>
</div>
