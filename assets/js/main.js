/* =====================================================
   Avijit Roy — Main JS v2
   ===================================================== */

(function () {
  // Mobile nav
  const hamburger = document.getElementById("hamburger");
  const nav = document.getElementById("navLinks");
  
  if (hamburger) {
    hamburger.addEventListener("click", () => {
      const isOpen = nav?.classList.toggle("show");
      if (isOpen) {
        const firstLink = nav?.querySelector('a');
        firstLink && firstLink.focus();
        if (firstLink) firstLink.setAttribute("tabindex", "-1");
      }
      hamburger.setAttribute("aria-expanded", isOpen ? "true" : "false");
      hamburger.setAttribute("aria-label", isOpen ? "Close Menu" : "Open Menu");
    });
  }

  // Close on Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav?.classList.contains("show")) {
      nav.classList.remove("show");
      if (hamburger) {
        hamburger.setAttribute("aria-expanded", "false");
        hamburger.setAttribute("aria-label", "Open Menu");
        hamburger.focus();
      }
    }
  });

  // Theme toggle logic (OS preference aware)
  const root = document.documentElement;
  let savedTheme = null;
  try {
    savedTheme = localStorage.getItem("theme");
  } catch (error) {
    // Storage can be unavailable in restricted browsing contexts.
  }
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  
  // The pre-paint initializer wins, with storage and OS preference as fallbacks.
  const theme = root.getAttribute("data-theme") || savedTheme || (prefersDark ? "dark" : "light");
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
  
  // Initial dom ready logic
  document.addEventListener('DOMContentLoaded', () => {
    updateThemeIcon(theme);
    
    // Theme Status Announcer
    const themeStatus = document.createElement("span");
    themeStatus.setAttribute("id", "themeStatus");
    themeStatus.setAttribute("aria-live", "polite");
    themeStatus.classList.add("sr-only");
    document.body.appendChild(themeStatus);

    const themeToggleBtn = document.getElementById("themeToggle");
    if (themeToggleBtn) {
      themeToggleBtn.addEventListener("click", () => {
        const currentTheme = root.getAttribute("data-theme");
        const nextTheme = currentTheme === "dark" ? "light" : "dark";
        
        root.setAttribute("data-theme", nextTheme);
        root.style.colorScheme = nextTheme;
        try {
          localStorage.setItem("theme", nextTheme);
        } catch (error) {
          // Keep the active theme even when storage is unavailable.
        }
        updateThemeIcon(nextTheme);
        themeStatus.textContent = nextTheme === "dark" ? "Dark mode enabled" : "Light mode enabled";
      });
    }

    // Set current year in footer
    const yearSpan = document.getElementById("currentYear");
    if (yearSpan) {
      yearSpan.textContent = new Date().getFullYear();
    }
  });

  function updateThemeIcon(mode) {
    const icon = document.getElementById("themeIcon");
    const toggle = document.getElementById("themeToggle");
    if (!icon || !toggle) return;
    
    if (mode === "light") {
      icon.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M21.64 13a8.5 8.5 0 11-9.64-9.64 7 7 0 109.64 9.64z"/></svg>`;
      toggle.setAttribute("aria-pressed", "true");
      toggle.setAttribute("aria-label", "Switch to dark mode");
    } else {
      icon.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6.995 12c0-2.761 2.246-5.005 5.005-5.005S17.005 9.239 17.005 12 14.759 17.005 12 17.005 6.995 14.761 6.995 12zm13.005-.5h2a1 1 0 110 2h-2a1 1 0 110-2zM2 11.5h2a1 1 0 110 2H2a1 1 0 110-2zm16.95-6.364l1.414 1.414a1 1 0 11-1.414 1.414L17.536 6.55a1 1 0 011.414-1.414zM6.05 17.95l1.414 1.414a1 1 0 11-1.414 1.414L4.636 19.364a1 1 0 011.414-1.414zM12 2.5a1 1 0 011 1V6a1 1 0 11-2 0V3.5a1 1 0 011-1zM12 17a1 1 0 011 1v2.5a1 1 0 11-2 0V18a1 1 0 011-1z"/></svg>`;
      toggle.setAttribute("aria-pressed", "false");
      toggle.setAttribute("aria-label", "Switch to light mode");
    }
  }

  // Project filters (manual cards only)
  const search = document.getElementById("projectSearch");
  const clearBtn = document.getElementById("clearSearch");
  const projectCount = document.getElementById("projectCount");
  const category = document.getElementById("projectCategory");
  const chips = document.querySelectorAll(".chip");
  const cards = () => Array.from(document.querySelectorAll("#projectGrid .card"));

  function applyFilter() {
    const q = (search?.value || "").toLowerCase().trim();
    const activeChip = document.querySelector(".chip.active");
    const tag = activeChip ? activeChip.getAttribute("data-tag").toLowerCase() : "all";
    if (category) category.value = tag;

    let count = 0;
    cards().forEach((el) => {
      const content = el.textContent.toLowerCase().replace(/\s+/g, " ");
      const tags = (el.getAttribute("data-tags") || "").toLowerCase();
      const tagOk = tag === "all" || tags.split(/\s+/).includes(tag);
      const textOk = !q || content.includes(q) || tags.includes(q);
      el.hidden = !(tagOk && textOk);
      if (!el.hidden) count++;
    });
    if (projectCount) {
      projectCount.textContent = count ? count + (count === 1 ? " project" : " projects") : "No matches. Try another filter.";
    }
  }

  if (category) {
    chips.forEach((chip) => {
      const label = chip.dataset.tag === "all" ? "All categories" : chip.textContent.trim();
      category.add(new Option(label, chip.dataset.tag));
    });
    category.addEventListener("change", () => chips[category.selectedIndex].click());
  }

  if (search && projectCount) {
    search.closest(".project-search").hidden = false;
    applyFilter();
  }
  search?.addEventListener("input", applyFilter);
  clearBtn?.addEventListener("click", () => {
    search.value = "";
    setTimeout(() => search.focus(), 0);
    applyFilter();
  });
  
  // Initialize ARIA states
  chips.forEach((c) => {
    c.setAttribute("aria-pressed", c.classList.contains("active") ? "true" : "false");
  });

  chips.forEach((c) =>
    c.addEventListener("click", () => {
      chips.forEach((x) => {
        x.classList.remove("active");
        x.setAttribute("aria-pressed", "false");
      });
      c.classList.add("active");
      c.setAttribute("aria-pressed", "true");
      applyFilter();
    })
  );

  // make project inline tags clickable
  function wireInlineTags() {
    const inline = document.querySelectorAll(".tags li.clickable");
    inline.forEach((t) => {
      t.setAttribute("tabindex", "0");
      t.addEventListener("click", () => {
        const tag = t.getAttribute("data-tag");
        if (!tag) return;
        chips.forEach((x) => {
          x.classList.remove("active");
          x.setAttribute("aria-pressed", "false");
        });
        const match = Array.from(chips).find((x) => x.getAttribute("data-tag").toLowerCase() === tag.toLowerCase());
        if (match) {
          match.classList.add("active");
          match.setAttribute("aria-pressed", "true");
        }
        else {
          const allChip = document.querySelector('.chip[data-tag="all"]');
          if (allChip) {
            allChip.classList.add('active');
            allChip.setAttribute("aria-pressed", "true");
          }
        }
        if (search) search.value = "";
        applyFilter();
      });
      t.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); }
      });
    });
  }

  // initial wire
  wireInlineTags();

  const roleToggle = document.getElementById("roleDetailsToggle");
  const employment = document.getElementById("employment-roles");
  if (roleToggle && employment) {
    roleToggle.hidden = false;
    roleToggle.addEventListener("click", () => {
      const compact = employment.classList.toggle("is-compact");
      roleToggle.setAttribute("aria-expanded", String(!compact));
      roleToggle.textContent = compact ? "Show responsibility lists" : "Hide responsibility lists";
    });
  }

  // Only the visual copy changes. The accessible text always holds the award total.
  function animateAllocations() {
    const band = document.querySelector(".compute-band");
    if (!band || !("IntersectionObserver" in window)) return;
    const format = new Intl.NumberFormat("en-US");
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      band.querySelectorAll("[data-count-ms]").forEach((number) => {
        const finalText = number.textContent;
        const total = Number(finalText.replaceAll(",", ""));
        const accessible = document.createElement("span");
        accessible.className = "sr-only";
        accessible.textContent = finalText;
        const animated = document.createElement("span");
        animated.setAttribute("aria-hidden", "true");
        number.replaceChildren(accessible, animated);
        const duration = Number(number.dataset.countMs);
        const start = performance.now();
        function render(now) {
          const progress = Math.max(0, Math.min(1, (now - start) / duration));
          const eased = 1 - (1 - progress) ** 3;
          if (progress === 1) {
            number.textContent = finalText;
            return;
          }
          animated.textContent = format.format(Math.round(total * eased));
          requestAnimationFrame(render);
        }
        requestAnimationFrame(render);
      });
    }, { threshold: 0.15 });
    observer.observe(band);
  }

  // Editorial motion and long-form reading feedback
  function initReadingExperience() {
    const body = document.body;
    if (!body?.classList.contains("main-site")) return;

    const progress = document.createElement("div");
    progress.className = "reading-progress";
    progress.setAttribute("aria-hidden", "true");
    body.appendChild(progress);

    const header = document.querySelector(".site-header");
    let scrollTicking = false;

    function updateScrollState() {
      const root = document.documentElement;
      const scrollable = Math.max(root.scrollHeight - window.innerHeight, 1);
      const fraction = Math.min(Math.max(window.scrollY / scrollable, 0), 1);
      progress.style.transform = `scaleX(${fraction})`;
      header?.classList.toggle("is-scrolled", window.scrollY > 12);
      scrollTicking = false;
    }

    window.addEventListener("scroll", () => {
      if (scrollTicking) return;
      scrollTicking = true;
      window.requestAnimationFrame(updateScrollState);
    }, { passive: true });

    window.addEventListener("resize", updateScrollState, { passive: true });
    updateScrollState();

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Long records should be readable immediately, including on anchor jumps and fast scrolls.
    if (reduceMotion || body.matches(".page-experience, .page-engagement")) return;
    animateAllocations();

    const revealSelectors = [
      ".hero-content",
      ".avatar-wrapper",
      ".index-hero-copy",
      ".identity-snapshot",
      ".section-block > h2",
      ".section-block > .muted:first-of-type",
      ".section-block > .editorial-card",
      ".grid-2x2 > *",
      ".editorial-list > *",
      ".page-research #publications .card-list > .card",
      ".page-projects #projectGrid > .card",
      ".page-teaching .course-card",
      ".page-book .book-hero-cover",
      ".page-book .overview-item",
      ".page-book #author > .card",
      ".page-book #faq > details"
    ];

    // Keep the first course-content heading visible on initial load. On wide
    // viewports it can sit inside the observer's bottom margin, leaving only
    // an invisible heading-sized gap until the user scrolls.
    const firstCourseSectionHeading = document.querySelector(".course-site .section-block > h2");
    const targets = Array.from(new Set(document.querySelectorAll(revealSelectors.join(","))))
      .filter((target) => target !== firstCourseSectionHeading);
    targets.forEach((target) => {
      const siblings = Array.from(target.parentElement?.children || []);
      const siblingIndex = Math.max(siblings.indexOf(target), 0);
      target.dataset.reveal = "";
      target.style.setProperty("--reveal-delay", `${Math.min(siblingIndex % 4, 3) * 55}ms`);
    });

    document.documentElement.classList.add("motion-enabled");

    if (!("IntersectionObserver" in window)) {
      targets.forEach((target) => target.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    }, {
      threshold: 0.12,
      rootMargin: "0px 0px -8% 0px"
    });

    targets.forEach((target) => observer.observe(target));
  }

  // Dynamic "Back to Top" Button
  function initBackToTop() {
    const btn = document.createElement("button");
    btn.className = "back-to-top";
    btn.setAttribute("aria-label", "Back to top");
    btn.setAttribute("title", "Back to top");
    btn.innerHTML = '<i class="fa-solid fa-arrow-up" aria-hidden="true"></i>';
    document.body.appendChild(btn);

    // Toggle visibility based on scroll depth
    window.addEventListener("scroll", () => {
      if (window.scrollY > 300) {
        btn.classList.add("visible");
      } else {
        btn.classList.remove("visible");
      }
    });

    // Smooth scroll to top on click
    btn.addEventListener("click", () => {
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
      btn.blur();
    });
  }

  function initDoiCopy() {
    if (!navigator.clipboard?.writeText) return;
    document.querySelectorAll(".arxiv-doi").forEach((row) => {
      const identifier = row.querySelector("code");
      const button = document.createElement("button");
      button.type = "button";
      button.title = "Copy DOI";
      button.setAttribute("aria-label", "Copy DOI " + identifier.textContent);
      const status = document.createElement("span");
      status.setAttribute("role", "status");
      button.append(row.querySelector(".doi-content"));
      row.append(button, status);
      let timer;
      button.addEventListener("click", async () => {
        clearTimeout(timer);
        try {
          await navigator.clipboard.writeText(identifier.textContent);
          status.textContent = "Copied";
        } catch {
          window.getSelection()?.selectAllChildren(identifier);
          status.textContent = "Copy the selected DOI manually.";
        }
        timer = setTimeout(() => { status.textContent = ""; }, 3000);
      });
    });
  }

  function initTeachingHistory() {
    const summary = document.querySelector(".teaching-load-summary");
    if (!summary) return;

    // Calendar buckets for the portfolio, independent of the visitor's time zone.
    const today = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", year: "numeric", month: "numeric"
    }).formatToParts(new Date());
    const part = type => Number(today.find(item => item.type === type).value);
    const current = part("year") * 2 + Number(part("month") >= 8);
    const totals = new Map();
    document.querySelectorAll(".teaching-institution-group").forEach(group => {
      const list = group.querySelector(".teaching-load-list");
      let history = group.querySelector(".teaching-history");
      const cards = [...group.querySelectorAll(".teaching-load[data-term]")];
      cards.sort((a, b) => a.dataset.term.localeCompare(b.dataset.term));
      cards.forEach(card => {
        const [year, month] = card.dataset.term.split("-").map(Number);
        const term = year * 2 + Number(month >= 8);
        const offset = term - current;
        const status = offset < -1 ? "Completed" : offset === -1 ? "Previous" :
          offset === 0 ? "Current" : "Scheduled";
        card.querySelector("small").textContent = status;
        card.classList.toggle("is-current", offset === 0);
        card.classList.toggle("is-previous", offset === -1);
        if (offset < -1) {
          if (!history) {
            history = document.createElement("details");
            history.className = "teaching-history";
            history.innerHTML = '<summary>Earlier semesters</summary><div class="teaching-load-list"></div>';
            list.after(history);
          }
          history.querySelector(".teaching-load-list").prepend(card);
        } else {
          list.append(card);
        }
        const count = Number(card.querySelector(".teaching-load-total strong").textContent);
        totals.set(term, (totals.get(term) || 0) + count);
      });
      const previous = list.querySelector(".is-previous");
      if (previous) list.append(previous);
      if (history && !history.querySelector(".teaching-load")) history.remove();
      if (!list.children.length) list.remove();
    });

    const terms = [...totals.keys()].sort((a, b) => a - b);
    const shown = [...terms.filter(term => term >= current),
      ...terms.filter(term => term < current).reverse()].slice(0, 2);
    summary.replaceChildren("Across both institutions, ");
    shown.forEach((term, i) => {
      const label = document.createElement("strong");
      const name = (term % 2 ? "Fall " : "Spring ") + Math.floor(term / 2);
      const count = totals.get(term);
      label.textContent = count + (count === 1 ? " section" : " sections") + " in " + name;
      if (i) summary.append(term < current ? " and previously " : " and ");
      summary.append(term > current ? (i ? "am scheduled to teach " : "I am scheduled to teach ") :
        term === current ? "I teach " : (i ? "taught " : "I taught "));
      summary.append(label);
    });
    summary.append(".");
  }

  function initPageSectionNav() {
    const sectionNav = document.querySelector(".page-section-nav");
    if (!sectionNav) return;

    const mobileMenuToggle = sectionNav.querySelector(".page-section-menu-toggle");
    const currentLabel = sectionNav.querySelector(".page-section-menu-current");
    const linksScroller = sectionNav.querySelector(".page-section-nav-links");
    const allLinks = Array.from(sectionNav.querySelectorAll('a[href^="#"]'));
    const entries = allLinks
      .map((link) => {
        const id = link.getAttribute("href")?.slice(1);
        return id ? { link, section: document.getElementById(id) } : null;
      })
      .filter((entry) => entry?.section);

    if (!entries.length || !mobileMenuToggle || !linksScroller) return;
    sectionNav.classList.add("is-ready");
    let activeId = "";
    let ticking = false;
    let navigationTimer;

    function setMobileMenuOpen(isOpen) {
      mobileMenuToggle.setAttribute("aria-expanded", String(isOpen));
      if (isOpen) {
        const selected = linksScroller.querySelector('[aria-current]');
        linksScroller.scrollTop = selected ? selected.offsetTop - linksScroller.clientHeight / 2 : 0;
      }
    }

    function setActive(id) {
      if (!id || id === activeId) return;
      activeId = id;

      allLinks.forEach((link) => {
        const linkId = link.getAttribute("href")?.slice(1);
        if (linkId === id) {
          link.setAttribute("aria-current", "location");
        } else {
          link.removeAttribute("aria-current");
        }
      });

      const activeEntry = entries.find(({ section }) => section.id === id);
      if (currentLabel && activeEntry) currentLabel.textContent = activeEntry.link.textContent.trim();

      if (!mobileMenuToggle.offsetWidth && activeEntry) {
        const { link } = activeEntry;
        const targetLeft = link.offsetLeft - ((linksScroller.clientWidth - link.clientWidth) / 2);
        linksScroller.scrollTo({ left: Math.max(targetLeft, 0) });
      }
    }

    function updateActiveSection() {
      ticking = false;
      if (navigationTimer) return;
      // Use the browser's anchor position, allowing for fractional pixel rounding.
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(entries[0].section).scrollMarginTop) || 0;
      const stickyOffset = padding + margin + 1;
      let current = entries[0];

      entries.forEach((entry) => {
        if (entry.section.getBoundingClientRect().top <= stickyOffset) current = entry;
      });

      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      setActive(atEnd ? entries[entries.length - 1].section.id : current.section.id);
    }

    // Keep the clicked link active until smooth scrolling settles or is interrupted.
    function resumeAfterScroll() {
      clearTimeout(navigationTimer);
      navigationTimer = setTimeout(() => {
        navigationTimer = undefined;
        updateActiveSection();
      }, 150);
    }

    allLinks.forEach((link) => {
      link.addEventListener("click", (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        resumeAfterScroll();
        const id = link.getAttribute("href")?.slice(1);
        if (id) setActive(id);
        setMobileMenuOpen(false);
      });
    });

    mobileMenuToggle?.addEventListener("click", () => {
      const isOpen = mobileMenuToggle.getAttribute("aria-expanded") === "true";
      setMobileMenuOpen(!isOpen);
    });

    document.addEventListener("click", (event) => {
      const isOpen = mobileMenuToggle?.getAttribute("aria-expanded") === "true";
      if (isOpen && !sectionNav.contains(event.target)) setMobileMenuOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      const isOpen = mobileMenuToggle?.getAttribute("aria-expanded") === "true";
      if (event.key !== "Escape" || !isOpen) return;
      setMobileMenuOpen(false);
      mobileMenuToggle?.focus();
    });

    window.addEventListener("scroll", () => {
      if (navigationTimer) {
        resumeAfterScroll();
        return;
      }
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateActiveSection);
    }, { passive: true });

    sectionNav.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !sectionNav.contains(event.relatedTarget)) setMobileMenuOpen(false);
    });
    window.addEventListener("resize", () => {
      if (!mobileMenuToggle.offsetWidth) setMobileMenuOpen(false);
      activeId = "";
      updateActiveSection();
    }, { passive: true });
    updateActiveSection();
  }

  function initCourseSectionNav() {
    const sectionNav = document.querySelector(".course-section-nav");
    if (!sectionNav) return;

    const mobileMenu = document.querySelector(".course-section-menu");
    const mobileMenuToggle = mobileMenu?.querySelector(".course-section-menu-toggle");
    const mobileMenuLinks = mobileMenu?.querySelector(".course-section-menu-links");
    const currentLabel = mobileMenu?.querySelector(".course-section-menu-current");
    const desktopLinks = Array.from(sectionNav.querySelectorAll('a[href^="#"]'));
    const allLinks = Array.from(document.querySelectorAll(
      '.course-section-nav a[href^="#"], .course-section-menu a[href^="#"]'
    ));
    const entries = desktopLinks
      .map((link) => {
        const id = link.getAttribute("href")?.slice(1);
        return id ? { link, section: document.getElementById(id) } : null;
      })
      .filter((entry) => entry?.section);

    if (!entries.length) return;

    let activeId = "";
    let ticking = false;

    function setMobileMenuOpen(isOpen) {
      if (!mobileMenuToggle || !mobileMenuLinks) return;
      mobileMenuToggle.setAttribute("aria-expanded", String(isOpen));
      mobileMenuLinks.hidden = !isOpen;
    }

    function setActive(id) {
      if (!id || id === activeId) return;
      activeId = id;

      allLinks.forEach((link) => {
        const linkId = link.getAttribute("href")?.slice(1);
        if (linkId === id) {
          link.setAttribute("aria-current", "location");
        } else {
          link.removeAttribute("aria-current");
        }
      });

      const activeEntry = entries.find(({ section }) => section.id === id);
      if (currentLabel && activeEntry) currentLabel.textContent = activeEntry.link.textContent.trim();

      if (sectionNav.clientWidth > 0 && activeEntry) {
        const { link } = activeEntry;
        const targetLeft = link.offsetLeft - ((sectionNav.clientWidth - link.clientWidth) / 2);
        sectionNav.scrollTo({ left: Math.max(targetLeft, 0), behavior: "smooth" });
      }
    }

    function updateActiveSection() {
      const sectionOffset = window.innerWidth > 768 ? 112 : 128;
      let current = entries[0];

      entries.forEach((entry) => {
        if (entry.section.getBoundingClientRect().top <= sectionOffset) current = entry;
      });

      setActive(current.section.id);
      ticking = false;
    }

    allLinks.forEach((link) => {
      link.addEventListener("click", () => {
        const id = link.getAttribute("href")?.slice(1);
        if (id) setActive(id);
        if (mobileMenu?.contains(link)) setMobileMenuOpen(false);
      });
    });

    mobileMenuToggle?.addEventListener("click", () => {
      const isOpen = mobileMenuToggle.getAttribute("aria-expanded") === "true";
      setMobileMenuOpen(!isOpen);
    });

    document.addEventListener("click", (event) => {
      const isOpen = mobileMenuToggle?.getAttribute("aria-expanded") === "true";
      if (isOpen && !mobileMenu?.contains(event.target)) setMobileMenuOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      const isOpen = mobileMenuToggle?.getAttribute("aria-expanded") === "true";
      if (event.key !== "Escape" || !isOpen) return;
      setMobileMenuOpen(false);
      mobileMenuToggle?.focus();
    });

    window.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateActiveSection);
    }, { passive: true });

    window.addEventListener("resize", updateActiveSection, { passive: true });
    updateActiveSection();
  }

  function initCourseTimelineTitles() {
    document.querySelectorAll(".course-site .timeline-title").forEach((title) => {
      if (title.querySelector(".timeline-key")) return;

      const fullTitle = title.textContent.trim();
      if (!fullTitle) return;

      const separatorIndex = fullTitle.indexOf("|");
      const keyText = separatorIndex >= 0 ? fullTitle.slice(0, separatorIndex).trim() : fullTitle;
      const labelText = separatorIndex >= 0 ? fullTitle.slice(separatorIndex + 1).trim() : "";
      const key = document.createElement("span");
      key.className = "timeline-key";
      key.textContent = keyText;
      title.replaceChildren(key);

      if (!labelText) return;

      const divider = document.createElement("span");
      divider.className = "timeline-divider";
      divider.textContent = " | ";

      const label = document.createElement("span");
      label.className = "timeline-label";
      label.textContent = labelText;
      title.append(divider, label);
    });
  }

  // Opt in on any page with data-figure-preview on an image link.
  // Optional data-figure-title and data-figure-caption customize the preview.
  function initFigurePreview() {
    const links = document.querySelectorAll("[data-figure-preview]");
    if (!links.length || typeof HTMLDialogElement === "undefined" ||
        typeof HTMLDialogElement.prototype.showModal !== "function") return;

    const dialog = document.createElement("dialog");
    dialog.id = "figurePreviewDialog";
    dialog.className = "figure-preview-dialog";
    dialog.setAttribute("aria-labelledby", "figurePreviewTitle");
    dialog.setAttribute("aria-describedby", "figurePreviewCaption");
    dialog.innerHTML = `
      <div class="figure-preview-header">
        <h2 id="figurePreviewTitle">Figure preview</h2>
        <button class="button small" type="button" data-figure-preview-close autofocus aria-label="Close figure preview">Close</button>
      </div>
      <p id="figurePreviewCaption" class="muted"></p>
      <img alt="Figure preview" />`;
    document.body.appendChild(dialog);
    const title = dialog.querySelector("h2");
    const caption = dialog.querySelector("p");
    const image = dialog.querySelector("img");
    let opener = null;

    links.forEach((link) => {
      link.setAttribute("aria-haspopup", "dialog");
      link.setAttribute("aria-controls", dialog.id);
      link.addEventListener("click", (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        opener = link;
        title.textContent = link.dataset.figureTitle || "Figure preview";
        caption.textContent = link.dataset.figureCaption ||
          link.closest("figure")?.querySelector("figcaption")?.textContent.trim() || "";
        caption.hidden = !caption.textContent;
        image.src = link.href;
        image.alt = link.querySelector("img")?.alt || title.textContent;
        dialog.showModal();
      });
    });

    dialog.querySelector("[data-figure-preview-close]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) {
        dialog.close();
      }
    });
    dialog.addEventListener("close", () => opener?.focus({ preventScroll: true }));
  }

  function initBusinessCardDownload() {
    document.querySelectorAll("[data-vcard-download]").forEach((link) => {
      link.addEventListener("click", () => {
        if (typeof window.gtag === "function") {
          window.gtag("event", "business_card_download", {
            source: link.dataset.downloadSource || "site"
          });
        }
      });
    });

    const dialog = document.getElementById("businessCardDialog");
    if (!dialog) return;

    const source = new URLSearchParams(window.location.search).get("s");
    if (source !== "bc") return;

    const closeDialog = () => {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    };

    dialog.querySelectorAll("[data-business-card-close]").forEach((button) => {
      button.addEventListener("click", closeDialog);
    });

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeDialog();
    });

    dialog.querySelector("[data-vcard-download]")?.addEventListener("click", closeDialog);

    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  // Initialize
  initReadingExperience();
  initBackToTop();
  initTeachingHistory();
  initPageSectionNav();
  initDoiCopy();
  initCourseSectionNav();
  initCourseTimelineTitles();
  initBusinessCardDownload();
  initFigurePreview();

})();
