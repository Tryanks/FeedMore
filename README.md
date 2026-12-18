# FeedMore

FeedMore is a small Zen and Firefox extension that clicks **More** when you
scroll to it on [your GitHub feed](https://github.com/feed). You control the
scrolling. GitHub loads the next page just as it would after a manual click.

## Temporary installation in Zen or Firefox

1. Save a local copy of the project. No build or package installation is needed.
2. Open `about:debugging#/runtime/this-firefox` in Zen or Firefox.
3. Choose **Load Temporary Add-on…** and select the project's `manifest.json`.
4. Open [GitHub Feed](https://github.com/feed) while signed in, or refresh an
   existing feed tab. Scroll toward the **More** button.

**A temporary add-on is removed when you restart the browser.** To use it
again, repeat the loading step. To pick up local edits during the same session,
choose **Reload** beside the extension on the debugging page, then refresh
the feed. Editing the files alone does not update the running copy.
[Mozilla's temporary installation guide](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)
describes this workflow.

## When FeedMore clicks

- Loading the page alone never triggers a click. After a scroll, the tab must
  be visible and at least 1% of the button must be in view.
- There must be exactly one visible match in the main content for
  `form.ajax-pagination-form button.ajax-pagination-btn.color-bg-overlay`.
  Its text and any `aria-label` must read exactly **More** after trimming
  whitespace. FeedMore skips articles, sidebars, menus, **Read more**, and
  **Show more**. Other languages and changed markup may require a manual click.
- A disabled or busy button waits. FeedMore watches for changes and checks
  the current button again before clicking, even if GitHub replaced it.
- After a click, replacing the button in the same visible spot cannot trigger
  another click. The pager must leave the viewport and you must scroll again.
  Automatic clicks are at least 1.5 seconds apart. If loading fails or a short
  page leaves the button in place, you can still click it yourself.

## Access and privacy

The Manifest V3 content script runs only in the top-level document at
`https://github.com/feed`, including query strings and fragments. If GitHub
switches to the feed from another page without loading a new document,
refresh the feed once.

FeedMore requests no additional permissions. It has no background process,
storage, analytics, or network requests of its own. It never scrolls the page
or moves focus.

## Offline tests

- **Node.js 22 or newer** — Run `node --test` from the project directory.
  The tests use built-in modules, simulated observer events, and a controlled
  clock to check scope, loading, replacement, and click timing.
- **Browser** — Open `tests/feed.html` as a local file and keep the tab
  visible until the result appears. It runs the same content script against
  a sample feed, moves the test form, and dispatches scroll events. It
  intercepts clicks locally and never connects to GitHub.
