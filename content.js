function watchFeed(page) {
  const onFeed = () => page.origin === "https://github.com" && page.pathname === "/feed";
  if (!onFeed()) return;

  const selector =
    ':is(main, [role="main"]) form.ajax-pagination-form button.ajax-pagination-btn.color-bg-overlay';
  const outsideFeed =
    'article, aside, nav, header, dialog, [role="article"], [role="complementary"], [role="dialog"], [role="menu"]';
  const hidden = '[hidden], [inert], [aria-hidden="true"]';
  const unavailable =
    ':disabled, [aria-disabled="true"], [aria-busy="true"], [busy], ' +
    '[data-loading="true"], [data-loading=""], .is-loading, .loading';

  let button = null;
  let inView = false;
  let phase = "idle"; // A scroll arms the pager. A click locks it until it leaves view.
  let nextClick = 0;
  let retry = 0;

  function isPager(candidate) {
    return !candidate.closest(outsideFeed) && !candidate.closest(hidden) &&
      (candidate.getAttribute("aria-label") ?? "More").trim() === "More" &&
      candidate.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
      candidate.innerText.trim() === "More";
  }

  function tryClick() {
    if (phase !== "armed" || !inView || document.hidden || !onFeed()) return;
    if (!button?.isConnected || !button.matches(selector) || !isPager(button)) return;
    if (button.closest(unavailable)) return;

    // Intersection notifications are asynchronous. Confirm the button is still on screen.
    const { top, bottom, left, right } = button.getBoundingClientRect();
    if (top >= bottom || left >= right) return;
    if (top >= innerHeight || bottom <= 0 || left >= innerWidth || right <= 0) return;

    const wait = nextClick - performance.now();
    if (wait > 0) {
      retry ||= setTimeout(() => {
        retry = 0;
        tryClick();
      }, wait);
      return;
    }

    // Lock before dispatch. GitHub can replace the form inside the click handler.
    phase = "locked";
    nextClick = performance.now() + 1500;
    button.click();
  }

  const viewport = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target !== button) continue;
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.01;
      // Keep the lock across a spinner or a replacement in the same spot.
      if (!entry.isIntersecting && entry.boundingClientRect.height > 0) phase = "idle";
    }
    tryClick();
  }, { threshold: [0, 0.01] });

  function refresh() {
    const active = onFeed();
    if (!active) phase = "idle";
    const matches = active ? [...document.querySelectorAll(selector)].filter(isPager) : [];
    const next = matches.length === 1 ? matches[0] : null;
    if (next !== button) {
      viewport.disconnect();
      button = next;
      inView = false;
      if (button) viewport.observe(button);
    }
    tryClick();
  }

  window.addEventListener("scroll", () => {
    if (phase === "locked" || document.hidden || !onFeed()) return;
    phase = "armed";
    tryClick();
  }, { passive: true });

  new MutationObserver(refresh).observe(document, {
    childList: true,
    subtree: true,
    characterData: true,
    attributeFilter: [
      "class", "style", "role", "hidden", "inert", "disabled", "busy", "data-loading",
      "aria-label", "aria-disabled", "aria-busy", "aria-hidden"
    ]
  });
  refresh();
}

watchFeed(location);
