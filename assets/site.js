(() => {
  const NAV_GROUPS = [
    {
      title: "Project",
      open: true,
      items: [
        { title: "Overview (README)", path: "README.md" },
        { title: "Documentation Hub", path: "docs/README.md" },
        { title: "Contributing Guide", path: "CONTRIBUTING.md" },
        { title: "MIT License", path: "LICENSE" },
      ],
    },
    {
      title: "Architecture",
      open: true,
      items: [
        { title: "Overview", path: "docs/architecture/overview.md" },
        { title: "3D Scene & Environments", path: "docs/architecture/3d-scene-and-environment-architecture.md" },
        { title: "Physics Engine (Unified)", path: "docs/architecture/physics-engine-architecture.md" },
        { title: "3D Viewport (R3F)", path: "docs/architecture/3d-viewport.md" },
        { title: "Rapier 3D Integration", path: "docs/architecture/rapier-integration.md" },
        { title: "Graphing Studio (/graphing)", path: "docs/architecture/graphing-studio.md" },
        { title: "Physics Adapters", path: "docs/architecture/physics-adapters.md" },
        { title: "Environment System", path: "docs/architecture/environment-system.md" },
        { title: "Simulation Data Flow", path: "docs/architecture/simulation-data-flow.md" },
        { title: "System Architecture", path: "docs/architecture/system-architecture.md" },
        { title: "Frontend Architecture", path: "docs/architecture/frontend-architecture.md" },
        { title: "Backend Architecture", path: "docs/architecture/backend-architecture.md" },
        { title: "Android Architecture", path: "docs/architecture/android-architecture.md" },
        { title: "Scientific Engine", path: "docs/architecture/scientific-engine-architecture.md" },
        { title: "AI Architecture", path: "docs/architecture/ai-architecture.md" },
        { title: "Deployment Architecture", path: "docs/architecture/deployment-architecture.md" },
      ],
    },
    {
      title: "Design & Schemas",
      open: false,
      items: [
        { title: "System Design", path: "docs/design/system-design.md" },
        { title: "Scene Schema", path: "docs/design/scene-schema.md" },
        { title: "Experiment Schema", path: "docs/design/experiment-schema.md" },
        { title: "Database Design", path: "docs/design/database-design.md" },
        { title: "API Design", path: "docs/design/api-design.md" },
        { title: "Simulation Execution Flow", path: "docs/design/simulation-execution-flow.md" },
      ],
    },
    {
      title: "Engineering",
      open: false,
      items: [
        { title: "Technology Stack", path: "docs/engineering/technology-stack.md" },
        { title: "Repository Structure", path: "docs/engineering/repository-structure.md" },
        { title: "Coding Conventions", path: "docs/engineering/coding-conventions.md" },
        { title: "Testing Strategy", path: "docs/engineering/testing-strategy.md" },
        { title: "Performance Strategy", path: "docs/engineering/performance-strategy.md" },
        { title: "Performance Optimization", path: "docs/engineering/performance-optimization.md" },
        { title: "Integration Decisions", path: "docs/engineering/integration-decisions.md" },
        { title: "Security", path: "docs/engineering/security.md" },
      ],
    },
    {
      title: "Scientific Computing",
      open: false,
      items: [
        { title: "Physics Domains", path: "docs/scientific/physics-domain-architecture.md" },
        { title: "Numerical Methods", path: "docs/scientific/numerical-methods.md" },
        { title: "Symbolic Mathematics", path: "docs/scientific/symbolic-mathematics.md" },
        { title: "Units & Dimensions", path: "docs/scientific/units-and-dimensional-analysis.md" },
        { title: "Scientific Validation", path: "docs/scientific/scientific-validation.md" },
        { title: "Physics Validation Matrix", path: "docs/scientific/physics-validation.md" },
        { title: "Fluid Simulation", path: "docs/scientific/fluid-simulation.md" },
      ],
    },
    {
      title: "Product",
      open: false,
      items: [
        { title: "Product Vision", path: "docs/product/product-vision.md" },
        { title: "Features", path: "docs/product/features.md" },
        { title: "User Workflows", path: "docs/product/user-workflows.md" },
        { title: "Roadmap", path: "docs/product/roadmap.md" },
      ],
    },
    {
      title: "Infrastructure",
      open: false,
      items: [
        { title: "Development Environment", path: "docs/infrastructure/development-environment.md" },
        { title: "Deployment", path: "docs/infrastructure/deployment.md" },
        { title: "Database Operations", path: "docs/infrastructure/database-operations.md" },
        { title: "Monitoring", path: "docs/infrastructure/monitoring.md" },
      ],
    },
    {
      title: "Research & Audits",
      open: false,
      items: [
        { title: "Repository Analysis", path: "docs/research/repository-analysis.md" },
        { title: "Algorithm Comparison", path: "docs/research/algorithm-comparison.md" },
        { title: "Mathematical Improvements", path: "docs/research/mathematical-improvements.md" },
        { title: "Benchmark Results", path: "docs/research/benchmark-results.md" },
        { title: "License Audit", path: "docs/research/license-audit.md" },
        { title: "Graphing Repos Audit", path: "docs/research/graphing-repos-audit.md" },
      ],
    },
    {
      title: "Decisions (ADRs)",
      open: false,
      items: [
        { title: "ADR Index", path: "docs/decisions/README.md" },
        { title: "Architecture Decisions", path: "docs/decisions/architecture-decisions.md" },
      ],
    },
  ];

  const FLAT_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((item) => ({ ...item, group: g.title })));

  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("backdrop");
  const menuToggle = document.getElementById("menuToggle");
  const themeToggle = document.getElementById("themeToggle");
  const themeIcon = document.getElementById("themeIcon");
  const navTree = document.getElementById("navTree");
  const navSearch = document.getElementById("navSearch");
  const docContent = document.getElementById("docContent");
  const breadcrumb = document.getElementById("breadcrumb");
  const pager = document.getElementById("pager");
  const toc = document.getElementById("toc");
  const mobileToc = document.getElementById("mobileToc");
  const mobileTocDetails = document.getElementById("mobileTocDetails");

  let currentPath = "README.md";
  let lastRawText = "";

  function slugify(text) {
    return String(text)
      .toLowerCase()
      .replace(/<[^>]*>/g, "")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-");
  }

  function normalizePath(p) {
    const clean = p.replace(/^\/+/, "").replace(/\\/g, "/");
    const parts = [];
    for (const seg of clean.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts.join("/") || "README.md";
  }

  function dirname(p) {
    const idx = p.lastIndexOf("/");
    return idx === -1 ? "" : p.slice(0, idx);
  }

  function resolveRelative(basePath, href) {
    if (!href) return href;
    if (/^(https?:|mailto:|data:)/i.test(href)) return href;
    if (href.startsWith("#")) return `#/${basePath}${href}`;
    const [rawFile, anchor] = href.split("#");
    const dir = dirname(basePath);
    const resolved = normalizePath(rawFile.startsWith("/") ? rawFile : `${dir}/${rawFile}`);
    return `#/${resolved}${anchor ? "#" + anchor : ""}`;
  }

  function parseRoute() {
    const hash = window.location.hash || "#/README.md";
    const stripped = hash.startsWith("#/") ? hash.slice(2) : hash.replace(/^#/, "");
    if (!stripped) return { path: "README.md", anchor: "" };
    const hashIdx = stripped.indexOf("#");
    if (hashIdx === -1) return { path: normalizePath(stripped), anchor: "" };
    return {
      path: normalizePath(stripped.slice(0, hashIdx)),
      anchor: stripped.slice(hashIdx + 1),
    };
  }

  function setMenuOpen(open) {
    sidebar.classList.toggle("open", open);
    backdrop.hidden = !open;
    document.body.classList.toggle("drawer-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
  }

  function getTheme() {
    return document.documentElement.getAttribute("data-theme") || "dark";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
    localStorage.setItem("physiqute-theme", theme);
    if (window.mermaid) {
      window.mermaid.initialize({
        startOnLoad: false,
        theme: theme === "dark" ? "dark" : "default",
        securityLevel: "loose",
      });
    }
  }

  function renderNav(filterText = "") {
    const q = filterText.trim().toLowerCase();
    navTree.innerHTML = "";
    for (const group of NAV_GROUPS) {
      const matches = group.items.filter(
        (item) =>
          !q ||
          item.title.toLowerCase().includes(q) ||
          group.title.toLowerCase().includes(q) ||
          item.path.toLowerCase().includes(q)
      );
      if (!matches.length) continue;

      const hasActive = matches.some((m) => m.path === currentPath);
      const details = document.createElement("details");
      details.className = "nav-group";
      details.open = Boolean(q || group.open || hasActive);

      const summary = document.createElement("summary");
      summary.textContent = group.title;
      details.appendChild(summary);

      const ul = document.createElement("ul");
      ul.className = "nav-list";
      for (const item of matches) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.className = "nav-link" + (item.path === currentPath ? " active" : "");
        a.href = `#/${item.path}`;
        a.textContent = item.title;
        a.addEventListener("click", () => {
          if (window.innerWidth <= 820) setMenuOpen(false);
        });
        li.appendChild(a);
        ul.appendChild(li);
      }
      details.appendChild(ul);
      navTree.appendChild(details);
    }
  }

  function renderBreadcrumb(path) {
    const item = FLAT_ITEMS.find((i) => i.path === path);
    const parts = [`<a href="#/README.md">Home</a>`];
    if (item && item.path !== "README.md") {
      parts.push(`<span>/</span><span>${item.group}</span>`);
      parts.push(`<span>/</span><strong>${item.title}</strong>`);
    } else if (path !== "README.md") {
      parts.push(`<span>/</span><strong>${path}</strong>`);
    }
    breadcrumb.innerHTML = parts.join(" ");
  }

  function renderPager(path) {
    const idx = FLAT_ITEMS.findIndex((i) => i.path === path);
    if (idx === -1) {
      pager.innerHTML = "";
      return;
    }
    const prev = FLAT_ITEMS[idx - 1];
    const next = FLAT_ITEMS[idx + 1];
    const html = [];
    if (prev) {
      html.push(
        `<a class="pager-link prev" href="#/${prev.path}">
          <span class="pager-label">← Previous</span>
          <span class="pager-title">${prev.title}</span>
        </a>`
      );
    } else {
      html.push("<span></span>");
    }
    if (next) {
      html.push(
        `<a class="pager-link next" href="#/${next.path}">
          <span class="pager-label">Next →</span>
          <span class="pager-title">${next.title}</span>
        </a>`
      );
    }
    pager.innerHTML = html.join("");
  }

  function buildToc() {
    toc.innerHTML = "";
    if (mobileToc) mobileToc.innerHTML = "";
    const headings = docContent.querySelectorAll("h2, h3");
    if (!headings.length) {
      const empty = `<span style="font-size:0.8rem;color:var(--text-muted)">No subheadings</span>`;
      toc.innerHTML = empty;
      if (mobileTocDetails) mobileTocDetails.style.display = "none";
      return;
    }
    if (mobileTocDetails) mobileTocDetails.style.display = "";
    headings.forEach((h) => {
      if (!h.id) h.id = slugify(h.textContent);
      const a = document.createElement("a");
      a.href = `#/${currentPath}#${h.id}`;
      a.textContent = h.textContent;
      if (h.tagName === "H3") a.className = "toc-h3";
      toc.appendChild(a);
      if (mobileToc) {
        const ma = a.cloneNode(true);
        ma.addEventListener("click", () => {
          if (mobileTocDetails) mobileTocDetails.open = false;
        });
        mobileToc.appendChild(ma);
      }
    });
  }

  async function renderMermaidBlocks() {
    const codeBlocks = docContent.querySelectorAll("pre > code.language-mermaid");
    if (!codeBlocks.length || !window.mermaid) return;

    codeBlocks.forEach((code, idx) => {
      const pre = code.parentElement;
      const box = document.createElement("div");
      box.className = "mermaid-box";
      const graphDef = code.textContent || "";
      const holder = document.createElement("div");
      holder.className = "mermaid";
      holder.id = `mermaid-${Date.now()}-${idx}`;
      holder.textContent = graphDef;
      box.appendChild(holder);
      pre.replaceWith(box);
    });

    try {
      await window.mermaid.run({ querySelector: ".mermaid" });
    } catch (err) {
      console.warn("Mermaid render warning:", err);
    }
  }

  function rewriteLinks(basePath) {
    docContent.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href");
      if (!href) return;
      if (/^(https?:|mailto:)/i.test(href)) {
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer");
        return;
      }
      a.setAttribute("href", resolveRelative(basePath, href));
    });
  }

  function assignHeadingIds() {
    docContent.querySelectorAll("h1, h2, h3, h4").forEach((h) => {
      if (!h.id) h.id = slugify(h.textContent);
    });
  }

  async function renderMarkdown(path, text, anchor) {
    lastRawText = text;
    if (path === "LICENSE") {
      const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      docContent.innerHTML = `<h1>MIT License</h1><pre><code>${escaped}</code></pre>`;
    } else if (window.marked) {
      docContent.innerHTML = window.marked.parse(text, { gfm: true, breaks: false });
    } else {
      docContent.innerHTML = `<pre>${text}</pre>`;
    }

    assignHeadingIds();
    rewriteLinks(path);
    buildToc();
    await renderMermaidBlocks();

    const firstHeading = docContent.querySelector("h1");
    document.title = firstHeading
      ? `${firstHeading.textContent} — Physiqute Docs`
      : "Physiqute Documentation";

    if (anchor) {
      const target = document.getElementById(anchor);
      if (target) target.scrollIntoView({ behavior: "smooth" });
      else window.scrollTo(0, 0);
    } else {
      window.scrollTo(0, 0);
    }
  }

  async function loadPage() {
    const { path, anchor } = parseRoute();
    currentPath = path;
    renderNav(navSearch.value);
    renderBreadcrumb(path);
    renderPager(path);

    if (window.location.protocol === "file:") {
      docContent.innerHTML = `<div class="error-box">
        <strong>Local <code>file://</code> preview cannot fetch Markdown files directly.</strong><br/>
        Serve this folder locally (e.g., <code>python -m http.server 8000</code> or <code>bunx serve</code>) or publish it on GitHub Pages.
      </div>`;
      return;
    }

    docContent.innerHTML = `<p class="loading">Loading <code>${path}</code>…</p>`;
    try {
      const res = await fetch(encodeURI(path));
      if (!res.ok) throw new Error(`HTTP ${res.status} — Could not load ${path}`);
      const text = await res.text();
      await renderMarkdown(path, text, anchor);
    } catch (err) {
      docContent.innerHTML = `<div class="error-box">
        <strong>Failed to load documentation page</strong><br/>
        <span>${err.message}</span><br/><br/>
        <a href="#/README.md">← Return to Home (README)</a>
      </div>`;
    }
  }

  // Events
  menuToggle.addEventListener("click", () => {
    setMenuOpen(!sidebar.classList.contains("open"));
  });
  backdrop.addEventListener("click", () => setMenuOpen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setMenuOpen(false);
  });
  document.querySelectorAll(".mobile-quick-links a").forEach((link) => {
    link.addEventListener("click", () => setMenuOpen(false));
  });
  navSearch.addEventListener("input", (e) => renderNav(e.target.value));
  themeToggle.addEventListener("click", async () => {
    applyTheme(getTheme() === "dark" ? "light" : "dark");
    if (lastRawText) await renderMarkdown(currentPath, lastRawText, "");
  });
  window.addEventListener("hashchange", loadPage);

  // Boot
  const savedTheme =
    localStorage.getItem("physiqute-theme") ||
    (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  applyTheme(savedTheme);
  loadPage();
})();
