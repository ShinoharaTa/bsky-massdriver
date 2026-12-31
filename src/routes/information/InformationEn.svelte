<div class="info-wrapper">
  <div class="info-brand">
    <img src="/massdriver-icon.svg" alt="Mass Driver" width="30" height="30" />
    <h1>User Guide</h1>
  </div>

  <section class="info-section">
    <h2>What is Mass Driver?</h2>
    <p>
      An app that makes posting to Bluesky / Nostr / ActivityPub easier.<br />
      It is packed with features for everyday posting, such as posting to multiple accounts at once and automatic image resizing.
    </p>
  </section>

  <section class="info-quick-start">
    <h2>Getting started with Bluesky (3 steps)</h2>
    <ol class="info-steps">
      <li>
        <strong>Create an app password</strong>
        <span>For safety, create a dedicated password in Bluesky's <a href="https://bsky.app/settings/app-passwords" target="_blank" rel="noreferrer">settings</a> instead of using your regular password.</span>
      </li>
      <li>
        <strong>Log in</strong>
        <span>Enter the password you created and your handle (e.g. <code>shino3.bsky.social</code>) to log in.</span>
      </li>
      <li>
        <strong>Pick accounts and post</strong>
        <span>Just choose the accounts to post to and tap Post (Ctrl + Enter works on a computer). You can also post to multiple accounts at the same time.</span>
      </li>
    </ol>
    <div class="info-quick-start-cta">
      <a href="/login" class="btn btn-primary">Go to login</a>
    </div>
  </section>

  <section class="info-section">
    <h2>Handy features</h2>

    <h3>Post to multiple accounts at once</h3>
    <p>
      You can register multiple accounts on the "Account" screen. Just check the accounts when posting, and the same content is posted to all of them.
    </p>

    <h3>Add an ActivityPub account (Mastodon and others)</h3>
    <ol>
      <li>Open the "ActivityPub" tab on the login or "Account" screen, enter your server (e.g. <code>mastodon.social</code>), and tap "Continue to login".</li>
      <li>Log in on your server and allow posting. You will come back to Mass Driver with the account added.</li>
    </ol>
    <p>
      It works with servers that have a Mastodon-compatible API, such as Mastodon, Pleroma, Akkoma, and GoToSocial (Misskey is not supported).<br />
      Posts use the default visibility set in your account on the server.
    </p>

    <h3>Automatic image resizing</h3>
    <p>
      You can attach up to 20 images. They are resized and compressed on your device to fit each service: Bluesky (2MB / 2000px, up to 10 per post), Nostr, and ActivityPub. Images that don't fit in one post continue in a thread.
    </p>

    <h3>Rich text</h3>
    <ul>
      <li>Start with <code>@</code> to mention a user</li>
      <li>Enter a URL to create a link card automatically (attached images take priority)</li>
      <li>Start with <code>#</code> to make it a hashtag</li>
    </ul>

    <h3>Hashtag history &amp; templates</h3>
    <p>
      Hashtags you have used are remembered below the post box, and you can insert them with one tap.<br />
      Save greetings and phrases you use often with the "Templates and tags" button on the compose screen, and call them up any time.
    </p>

    <h3>All notifications in one place</h3>
    <p>
      Check notifications for all your registered accounts on a single screen. You can also filter by replies, likes, and more.
    </p>
  </section>

  <section class="info-section">
    <h2>Sharing from your phone and other apps</h2>
    <p>
      Choose "Add to Home Screen" or "Install app" from your browser menu to use it like a smartphone app.
    </p>
    <ul>
      <li><strong>Android and PC (Chrome / Edge):</strong> Pick "Mass Driver" from the OS share menu to send the URL or text of the page you are viewing straight to the compose screen. You can also send images directly from the share menu of your photo or camera app (up to 20).</li>
      <li><strong>iOS (Safari):</strong> Sending directly from the share menu (text or images) is not supported. Add images with the camera button or the image button on the compose screen. For text, you can use the "share URL" feature (a link with <code>?intent=</code>) to open the compose screen from things like a blog's share button.</li>
    </ul>
  </section>

  <section class="info-section">
    <h2>Your data stays with you</h2>
    <p>
      Login information such as passwords, and saved templates, are all stored <strong>only on your device (in your browser)</strong>.<br />
      Your data is never sent to a Mass Driver server, so you can use it with peace of mind.<br />
      <small>* Clearing your browser history or data will log you out automatically.</small>
    </p>
  </section>

  <div class="info-cta">
    <a href="/" class="btn btn-primary">Go to compose</a>
    <p class="info-cta-note">If you are not logged in, you will be taken to the login screen</p>
  </div>
</div>
