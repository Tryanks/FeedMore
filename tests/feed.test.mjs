import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const code = read("content.js");
const feed = "https://github.com/feed";

test("the manifest only injects one script on the HTTPS feed", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.name, "FeedMore");
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.content_scripts, [{
    matches: [feed, feed + "?*"], js: ["content.js"], run_at: "document_idle"
  }]);
  for (const key of ["permissions", "optional_permissions", "host_permissions",
    "optional_host_permissions", "background", "web_accessible_resources"]) {
    assert.equal(manifest[key], undefined);
  }
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required, ["none"]);
});

test("other hosts, schemes and lookalike paths do not even start observing", () => {
  for (const url of ["http://github.com/feed", "https://example.com/feed", "https://github.com/",
    feed + "back", feed + ".atom", feed + "/repo"]) {
    runInNewContext(code, { location: new URL(url) });
  }
});

// Drive observer delivery and time explicitly. The HTML test covers the actual DOM selectors.
function setup() {
  const location = new URL(feed + "?filter=all#latest");
  const document = { hidden: false, querySelectorAll: () => [state.button] };
  const state = { document, location, clicks: [], timers: [] };
  let now = 0;
  state.advance = ms => {
    now += ms;
    for (const timer of [...state.timers]) {
      if (timer.time > now) continue;
      state.timers.splice(state.timers.indexOf(timer), 1);
      timer.callback();
    }
  };
  state.replace = () => {
    if (state.button) state.button.isConnected = false;
    state.button = {
      isConnected: true, innerText: " More ", busy: false, top: 400,
      matches: () => true, getAttribute: () => null, checkVisibility: () => true,
      closest(selector) { return selector.includes("disabled") && this.busy; },
      getBoundingClientRect() {
        return { top: this.top, bottom: this.top + 32, height: 32, left: 20, right: 200 };
      },
      click() { state.clicks.push(this); }
    };
    state.mutate?.();
    return state.button;
  };
  state.intersect = (visible, target = state.button) => {
    target.top = visible ? 400 : 1000;
    state.notify([{ target, isIntersecting: visible, intersectionRatio: visible ? 1 : 0,
      boundingClientRect: target.getBoundingClientRect() }]);
  };
  state.replace();
  runInNewContext(code, {
    location, document, innerHeight: 600, innerWidth: 800, performance: { now: () => now },
    window: { addEventListener(name, callback) { state[name] = callback; } },
    setTimeout(callback, delay) { return state.timers.push({ callback, time: now + delay }); },
    IntersectionObserver: class {
      constructor(callback) { state.notify = callback; }
      observe(element) { state.observed = element; }
      disconnect() { state.observed = null; }
    },
    MutationObserver: class {
      constructor(callback) { state.mutate = callback; }
      observe() {}
    }
  });
  return state;
}

test("waits for a scroll and actual visibility, including a late replacement", () => {
  const s = setup();
  const old = s.button;
  s.intersect(true);
  assert.equal(s.clicks.length, 0);
  s.intersect(false);
  s.scroll();
  const fresh = s.replace();
  assert.equal(s.observed, fresh);
  s.intersect(true, old);
  assert.equal(s.clicks.length, 0);
  s.intersect(true);
  assert.deepEqual(s.clicks, [fresh]);
});

test("busy buttons wait, and a visible replacement cannot start a click loop", () => {
  const s = setup();
  const first = s.button;
  first.busy = true;
  s.scroll();
  s.intersect(true);
  assert.equal(s.clicks.length, 0);
  first.busy = false;
  s.mutate();
  for (let i = 0; i < 5; i++) {
    s.replace();
    s.intersect(true);
    s.scroll();
    s.mutate();
    s.advance(2000);
  }
  assert.deepEqual(s.clicks, [first]);
});

test("rapid re-entry queues at most one retry and checks the current target again", () => {
  const s = setup();
  s.intersect(true);
  s.scroll();
  s.intersect(false);
  s.scroll();
  s.intersect(true);
  s.scroll();
  s.mutate();
  assert.equal(s.timers.length, 1);
  s.advance(1000);
  assert.equal(s.clicks.length, 1);
  s.intersect(false);
  s.advance(1000);
  assert.equal(s.clicks.length, 1);
  s.scroll();
  s.intersect(true);
  assert.equal(s.clicks.length, 2);
});

test("a page change or a background tab blocks a pending click", () => {
  for (const block of [s => { s.location.pathname = "/issues"; }, s => { s.document.hidden = true; }]) {
    const s = setup();
    s.scroll();
    block(s);
    s.intersect(true);
    assert.equal(s.clicks.length, 0);
  }
});

test("rechecks the label even before a pending mutation is delivered", () => {
  for (const label of ["Read more", "Show more", "More options", "Loading…"]) {
    const s = setup();
    s.intersect(true);
    s.button.innerText = label;
    s.scroll();
    assert.equal(s.clicks.length, 0, label);
  }
});

test("returning to the feed after in-page navigation requires a new scroll", () => {
  const s = setup();
  s.scroll();
  s.location.pathname = "/explore";
  s.mutate();
  assert.equal(s.observed, null);
  s.location.pathname = "/feed";
  s.mutate();
  s.intersect(true);
  assert.equal(s.clicks.length, 0);
  s.scroll();
  assert.deepEqual(s.clicks, [s.button]);
});

test("a cooldown retry uses the current button and respects loading", () => {
  const s = setup();
  const first = s.button;
  s.scroll();
  s.intersect(true);
  s.intersect(false);
  s.scroll();
  s.intersect(true);
  const next = s.replace();
  next.busy = true;
  s.intersect(true);
  s.advance(1500);
  assert.deepEqual(s.clicks, [first]);
  next.busy = false;
  s.mutate();
  assert.deepEqual(s.clicks, [first, next]);
});
