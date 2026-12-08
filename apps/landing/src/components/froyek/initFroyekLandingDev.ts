"use client";

export interface FroyekDevLead {
  name: string;
  business: string;
  type: string;
  whatsapp: string;
  plan: "Standard" | "Pro";
  period: "monthly" | "yearly";
  total: number;
  createdAt: string;
}

export interface FroyekLandingDevOptions {
  getIsAdmin: () => boolean;
  getIsLoggedIn: () => boolean;
  onOpenLogin?: () => void;
  onLeadSubmit: (lead: FroyekDevLead) => Promise<void>;
  onNavigate?: (url: string) => void;
}

export interface FroyekLandingDevController {
  syncAuthState: () => void;
  destroy: () => void;
}

const STATUSES = ["Tersedia", "Beta", "Segera hadir"] as const;
const LS_CONTENT = "froyek_content";
const LS_LEADS = "froyek_leads";

interface SavedContentPayload {
  v?: number;
  exportedAt?: string;
  texts?: Record<string, string>;
  badges?: Record<string, string>;
  links?: Record<string, string>;
  lists?: Record<string, string>;
  meta?: {
    stdMonthly?: number;
    proMonthly?: number;
    billingPeriod?: "monthly" | "yearly";
    calcSalary?: string;
    calcRoles?: string;
  };
}

function parseIDR(text: string | null | undefined): number {
  const d = String(text || "").replace(/[^0-9]/g, "");
  return d ? parseInt(d, 10) : 0;
}

function formatIDR(n: number): string {
  return "Rp" + Math.round(Number(n) || 0).toLocaleString("id-ID");
}

function escapeHtml(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (m) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[m] ?? m;
  });
}

function uid(prefix: string): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

let charSeq = 0;

function charSVG(vest: string | undefined, pose: string | undefined): string {
  const pal: Record<string, { v: string; d: string; b: string; skin: string; shirt: string }> = {
    green: { v: "#157f5f", d: "#11654c", b: "#f5b82e", skin: "#ffcf9f", shirt: "#ffffff" },
    yellow: { v: "#f5b82e", d: "#d99a16", b: "#11654c", skin: "#b97a56", shirt: "#fff8e6" },
    red: { v: "#e5484d", d: "#c93338", b: "#ffd166", skin: "#8d5a3b", shirt: "#fdeefe" },
  };
  const p = pal[vest || "green"] || pal.green;
  const O = "#22352c";
  const F = "#101b16";
  const n = ++charSeq;
  const gid = `lens-g${n}`;
  const cid = `lens-c${n}`;

  const arm = (d: string, hx: number, hy: number, extra?: string) =>
    `<path d="${d}" fill="none" stroke="${O}" stroke-width="12.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${p.skin}" stroke-width="8.5" stroke-linecap="round"/><circle cx="${hx}" cy="${hy}" r="6" fill="${p.skin}" stroke="${O}" stroke-width="2"/>${extra || ""}`;

  const downL = arm("M28 96 Q14 102 12 116", 12, 117);
  const downR = arm("M92 96 Q106 102 108 116", 108, 117);
  const upL = arm("M28 96 Q12 86 9 66", 9, 64, `<path d="M8 60 L6 52" stroke="${O}" stroke-width="3" stroke-linecap="round"/>`);
  const upR = arm("M92 96 Q108 86 111 66", 111, 64, `<path d="M112 60 L114 52" stroke="${O}" stroke-width="3" stroke-linecap="round"/>`);
  const sideR = `<g class="gm-arm">${arm("M92 100 Q108 100 118 94", 119, 93, `<path d="M123 92 L128 90" stroke="${O}" stroke-width="3" stroke-linecap="round"/>`)}</g>`;
  const sideL = arm("M28 100 Q12 100 2 94", 1, 93, `<path d="M-3 92 L-8 90" stroke="${O}" stroke-width="3" stroke-linecap="round"/>`);

  const armsMap: Record<string, string> = {
    point: downL + upR,
    pointleft: downR + upL,
    cheer: upL + upR,
    pointright: downL + sideR,
    pointleftside: sideL + downR,
    hold: downL + downR,
  };
  const arms = armsMap[pose || ""] || downL + downR;

  const glasses =
    `<defs>` +
    `<linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34473d"/><stop offset=".48" stop-color="#101b16"/><stop offset="1" stop-color="#1e2c25"/></linearGradient>` +
    `<clipPath id="${cid}"><rect x="34" y="52" width="26" height="18" rx="7"/><rect x="60" y="52" width="26" height="18" rx="7"/></clipPath>` +
    `</defs>` +
    `<path d="M34 57 L27 56 M86 57 L93 56" stroke="${F}" stroke-width="3.6" stroke-linecap="round"/>` +
    `<rect x="34" y="52" width="26" height="18" rx="7" fill="url(#${gid})" stroke="${F}" stroke-width="2.4"/>` +
    `<rect x="60" y="52" width="26" height="18" rx="7" fill="url(#${gid})" stroke="${F}" stroke-width="2.4"/>` +
    `<rect x="58.5" y="55" width="3" height="4" rx="1.2" fill="${F}"/>` +
    `<g clip-path="url(#${cid})" class="lens-shine"><path d="M40 70 L51 50 M66 70 L77 50" stroke="rgba(255,255,255,.5)" stroke-width="3.4" stroke-linecap="round"/></g>` +
    `<circle cx="40" cy="56" r="1.4" fill="#fff" opacity=".55"/><circle cx="66" cy="56" r="1.4" fill="#fff" opacity=".42"/>`;

  return (
    `<svg viewBox="0 0 120 158" aria-hidden="true">` +
    arms +
    `<rect x="40" y="130" width="16" height="18" rx="6" fill="#3b4a40" stroke="${O}" stroke-width="2"/><rect x="64" y="130" width="16" height="18" rx="6" fill="#3b4a40" stroke="${O}" stroke-width="2"/>` +
    `<ellipse cx="46" cy="150" rx="12" ry="5.5" fill="${O}"/><ellipse cx="74" cy="150" rx="12" ry="5.5" fill="${O}"/>` +
    `<path d="M26 86 Q60 72 94 86 L100 128 Q100 136 92 136 H28 Q20 136 20 128 Z" fill="${p.shirt}" stroke="${O}" stroke-width="2.5"/>` +
    `<path d="M38 82 L57 78 V136 H28 Q20 136 20 128 L24 90 Z" fill="${p.v}" stroke="${O}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<path d="M82 82 L63 78 V136 H92 Q100 136 100 128 L96 90 Z" fill="${p.v}" stroke="${O}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<rect x="23" y="112" width="74" height="6" fill="${p.b}"/>` +
    `<circle cx="60" cy="102" r="7" fill="#fff" stroke="${O}" stroke-width="1.8"/><path d="M56.7 102 l2.3 2.3 4.4-4.6" fill="none" stroke="${p.d}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="29" cy="60" r="5.5" fill="${p.skin}" stroke="${O}" stroke-width="2"/><circle cx="91" cy="60" r="5.5" fill="${p.skin}" stroke="${O}" stroke-width="2"/>` +
    `<circle cx="60" cy="52" r="30" fill="${p.skin}" stroke="${O}" stroke-width="2.5"/>` +
    `<path d="M30 50 A30 30 0 0 1 90 50 Z" fill="${p.v}" stroke="${O}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<path d="M38 37 Q60 25 82 37" fill="none" stroke="rgba(255,255,255,.32)" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M31.7 40 L88.3 40 L89.7 46 L30.3 46 Z" fill="${p.b}"/>` +
    `<rect x="25" y="47" width="70" height="6.5" rx="3" fill="${p.d}" stroke="${O}" stroke-width="2"/>` +
    glasses +
    `<path d="M51 72 Q60 80 69 72" fill="none" stroke="${O}" stroke-width="2.6" stroke-linecap="round"/>` +
    `<path class="spark" d="M34 40 l1.5 3.2 3.2 1.5 -3.2 1.5 -1.5 3.2 -1.5 -3.2 -3.2 -1.5 3.2 -1.5 Z" fill="${p.b}" stroke="${O}" stroke-width=".8"/>` +
    `</svg>`
  );
}

const NAV_ICO: Record<string, string> = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-5h4v5"/>',
  proyek: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  estim: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  fin: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14h2"/>',
  spark: '<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z"/>',
};

const APP_TOP =
  '<div class="app-top"><span class="menu"><i></i><i></i><i></i></span>' +
  '<span class="app-logo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4l18 5-8.5 3.5L9 21z" fill="#11654c"/></svg><span>froyek<b>● Online · tersinkron</b></span></span>' +
  '<span class="pill-auto"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>Auto</span>' +
  '<span class="bell"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20h4"/></svg><b>9+</b></span>' +
  '<span class="avatar-h">H</span></div>';

function appNav(active: string | undefined): string {
  const items: Array<[string, string]> = [
    ["home", "Home"],
    ["proyek", "Proyek"],
    ["froyek", "Froyek"],
    ["estim", "Estimator"],
    ["fin", "Finance"],
  ];
  return (
    '<div class="app-nav">' +
    items
      .map(([k, l]) =>
        k === "froyek"
          ? `<span class="nav-fab"><svg viewBox="0 0 24 24" aria-hidden="true">${NAV_ICO.spark}</svg><b>Froyek</b></span>`
          : `<span class="nav-it${k === active ? " on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true">${NAV_ICO[k]}</svg><b>${l}</b></span>`,
      )
      .join("") +
    "</div>"
  );
}

export function initFroyekLandingDev(
  root: HTMLElement,
  opts: FroyekLandingDevOptions,
): FroyekLandingDevController {
  const ac = new AbortController();
  const { signal } = ac;
  const activeTimers = new Set<ReturnType<typeof setTimeout>>();

  const trackTimeout = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, ms);
    activeTimers.add(id);
    return id;
  };

  const $ = <T extends HTMLElement = HTMLElement>(s: string, c?: ParentNode | null): T | null =>
    (c || root).querySelector<T>(s);
  const $$ = <T extends HTMLElement = HTMLElement>(s: string, c?: ParentNode | null): T[] =>
    Array.from((c || root).querySelectorAll<T>(s));
  const byId = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
    root.querySelector<T>(`#${id}`);

  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mobileMQ = window.matchMedia("(max-width: 640px)");

  const navigate = (url: string) => {
    if (opts.onNavigate) {
      opts.onNavigate(url);
    } else {
      window.location.assign(url);
    }
  };

  function toast(msg: string, type?: "success" | "error") {
    const wrap = byId("toastWrap");
    if (!wrap) return;
    const t = document.createElement("div");
    t.className = "toast" + (type ? ` ${type}` : "");
    t.setAttribute("role", "status");
    t.innerHTML = `<span>${escapeHtml(msg)}</span>`;
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", "Tutup notifikasi");
    b.textContent = "×";
    b.addEventListener("click", () => t.remove(), { signal });
    t.appendChild(b);
    wrap.appendChild(t);
    trackTimeout(() => {
      if (t.isConnected) t.remove();
    }, 3000);
  }

  /* ---------- Render karakter doodle & app chrome mockup ---------- */
  $$(".char-slot").forEach((slot) => {
    if (slot.dataset.rendered) return;
    slot.dataset.rendered = "1";
    slot.innerHTML = charSVG(slot.dataset.vest, slot.dataset.pose);
  });

  $$(".chrome-top").forEach((el) => {
    el.outerHTML = APP_TOP;
  });
  $$(".chrome-nav").forEach((el) => {
    el.outerHTML = appNav(el.dataset.active);
  });

  /* ---------- Panggung hero: skala & slider HP ---------- */
  const heroStage = byId("heroStage");
  const heroVisual = $(".hero-visual");
  const pws = $$(".pw");
  const heroDots = $$<HTMLButtonElement>("#heroDots button");

  function fitStage() {
    if (!heroStage || !heroVisual) return;
    const mobile = mobileMQ.matches;
    const dw = mobile ? 360 : 600;
    const w = heroVisual.clientWidth || dw;
    const s = Math.min(w / dw, mobile ? 1.15 : 1);
    heroStage.style.setProperty("--stage-scale", s.toFixed(4));
  }

  let heroVisible = true;
  let active = 0;
  let sliderTimer: ReturnType<typeof setInterval> | null = null;

  function setActive(i: number) {
    if (!heroStage || pws.length === 0) return;
    active = ((i % pws.length) + pws.length) % pws.length;
    heroStage.style.setProperty("--active", String(active));
    pws.forEach((p, k) => {
      if (k === active) p.removeAttribute("data-off");
      else p.setAttribute("data-off", "");
    });
    heroDots.forEach((d, k) => {
      d.classList.toggle("on", k === active);
      d.setAttribute("aria-selected", k === active ? "true" : "false");
    });
  }

  function stopSlider() {
    if (sliderTimer) {
      clearInterval(sliderTimer);
      sliderTimer = null;
    }
  }

  function startSlider() {
    stopSlider();
    if (!mobileMQ.matches || REDUCED || !heroVisible) return;
    sliderTimer = setInterval(() => setActive(active + 1), 5000);
  }

  heroDots.forEach((d, k) =>
    d.addEventListener(
      "click",
      () => {
        setActive(k);
        startSlider();
      },
      { signal },
    ),
  );

  let touchX: number | null = null;
  if (heroStage) {
    heroStage.addEventListener(
      "touchstart",
      (e) => {
        touchX = e.touches[0]?.clientX ?? null;
      },
      { passive: true, signal },
    );
    heroStage.addEventListener(
      "touchend",
      (e) => {
        if (touchX === null) return;
        const endX = e.changedTouches[0]?.clientX ?? touchX;
        const dx = endX - touchX;
        if (Math.abs(dx) > 40) {
          setActive(active + (dx < 0 ? 1 : -1));
          startSlider();
        }
        touchX = null;
      },
      { passive: true, signal },
    );
    heroStage.addEventListener("pointerenter", stopSlider, { signal });
    heroStage.addEventListener("pointerleave", startSlider, { signal });
  }

  function syncToolbarHeight() {
    const tb = byId("adminToolbar");
    if (!tb || tb.hidden) return;
    root.style.setProperty("--tb-h", tb.offsetHeight + "px");
  }

  function onBreakpoint() {
    fitStage();
    if (mobileMQ.matches) {
      startSlider();
    } else {
      stopSlider();
      setActive(0);
    }
    syncToolbarHeight();
  }

  mobileMQ.addEventListener?.("change", onBreakpoint, { signal });
  window.addEventListener("resize", onBreakpoint, { signal });

  let heroResizeObs: ResizeObserver | null = null;
  if (window.ResizeObserver && heroVisual) {
    heroResizeObs = new ResizeObserver(fitStage);
    heroResizeObs.observe(heroVisual);
  }

  let heroInterObs: IntersectionObserver | null = null;
  if (window.IntersectionObserver && heroVisual && heroStage) {
    heroInterObs = new IntersectionObserver(
      (entries) => {
        heroVisible = entries[0]?.isIntersecting ?? true;
        heroStage.classList.toggle("paused", !heroVisible);
        if (heroVisible) startSlider();
        else stopSlider();
      },
      { threshold: 0.05 },
    );
    heroInterObs.observe(heroVisual);
  }

  fitStage();
  setActive(0);
  startSlider();

  /* ---------- Navbar mobile ---------- */
  const header = byId("siteHeader");
  const navToggle = byId("navToggle");
  if (header && navToggle) {
    navToggle.addEventListener(
      "click",
      () => {
        const open = header.classList.toggle("nav-open");
        navToggle.setAttribute("aria-expanded", open ? "true" : "false");
        navToggle.setAttribute("aria-label", open ? "Tutup menu navigasi" : "Buka menu navigasi");
      },
      { signal },
    );
    $$("#navLinks a, #navLinks button.nav-panel-cta").forEach((el) =>
      el.addEventListener(
        "click",
        () => {
          header.classList.remove("nav-open");
          navToggle.setAttribute("aria-expanded", "false");
        },
        { signal },
      ),
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && header.classList.contains("nav-open")) {
          header.classList.remove("nav-open");
          navToggle.setAttribute("aria-expanded", "false");
          navToggle.focus();
        }
      },
      { signal },
    );
  }

  window.addEventListener("resize", syncToolbarHeight, { signal });

  /* ---------- State harga & kalkulator ---------- */
  const priceStdEl = byId("priceStandard");
  const priceProEl = byId("pricePro");
  const hematProEl = byId("hematProPrice");
  let stdMonthly = parseIDR(priceStdEl?.textContent) || 299000;
  let proMonthly = parseIDR(priceProEl?.textContent) || 499000;
  let billingPeriod: "monthly" | "yearly" = "monthly";
  let barsVisible = false;

  function recalcMiniCalc() {
    const calcSalaryEl = byId<HTMLInputElement>("calcSalary");
    const calcRolesEl = byId<HTMLInputElement>("calcRoles");
    const calcOutEl = byId("calcOut");
    if (!calcSalaryEl || !calcRolesEl || !calcOutEl) return;
    const gaji = parseIDR(calcSalaryEl.value);
    let roles = parseInt(calcRolesEl.value, 10);
    if (isNaN(roles)) roles = 0;
    roles = Math.max(0, Math.min(4, roles));
    const total = gaji * roles;
    const pro = proMonthly;
    const hemat = total - pro;
    calcOutEl.innerHTML =
      `Total gaji ${roles} peran: <strong>${formatIDR(total)}</strong> − Froyek Pro <strong>${formatIDR(pro)}</strong> = hemat <strong>${formatIDR(hemat)}</strong> per bulan.`;
  }

  function recalcHemat() {
    const sum = $$('[data-edit^="salary-"]').reduce((a, el) => a + parseIDR(el.textContent), 0);
    const pro = proMonthly;
    const hemat = sum - pro;
    const humanTotalEl = byId("humanTotal");
    const barHumanValEl = byId("barHumanVal");
    const barProValEl = byId("barProVal");
    const hematResultEl = byId("hematResult");
    const barHumanEl = byId("barHuman");
    const barProEl = byId("barPro");

    if (humanTotalEl) humanTotalEl.textContent = formatIDR(sum);
    if (barHumanValEl) barHumanValEl.textContent = formatIDR(sum);
    if (barProValEl) barProValEl.textContent = formatIDR(pro);
    if (hematResultEl) hematResultEl.textContent = "±" + formatIDR(hemat);
    const pct = sum > 0 ? Math.max((pro / sum) * 100, pro > 0 ? 2 : 0) : 0;
    if (barHumanEl) barHumanEl.style.width = barsVisible ? "100%" : "0%";
    if (barProEl) barProEl.style.width = barsVisible ? `${pct}%` : "0%";
    recalcMiniCalc();
  }

  function recalcQuota() {
    const fEl = byId("quotaFilled");
    const tEl = byId("quotaTotal");
    const fillEl = byId("quotaFill");
    const wrap = byId("quotaBarWrap");
    if (!fEl || !tEl || !fillEl || !wrap) return;
    const filledRaw = fEl.textContent?.trim() || "";
    const filled = parseIDR(filledRaw);
    const total = parseIDR(tEl.textContent);
    const pct = total > 0 ? Math.min((filled / total) * 100, 100) : 0;
    fillEl.style.width = `${pct}%`;
    wrap.setAttribute("aria-valuenow", String(Math.round(pct)));
    wrap.style.display = filledRaw === "" ? "none" : "";
  }

  function updateWizardPrices() {
    const mult = billingPeriod === "yearly" ? 10 : 1;
    const note = billingPeriod === "yearly" ? "per tahun" : "per bulan";
    const pairs: Array<[string, number]> = [
      ["wizPriceStandard", stdMonthly * mult],
      ["wizPricePro", proMonthly * mult],
    ];
    pairs.forEach(([id, val]) => {
      const el = byId(id);
      if (!el) return;
      if (el.childNodes[0]) {
        el.childNodes[0].textContent = formatIDR(val);
      }
      const small = el.querySelector("small");
      if (small) small.textContent = note;
    });
  }

  function updatePricingDisplay() {
    const yearly = billingPeriod === "yearly";
    const mult = yearly ? 10 : 1;
    if (priceStdEl) priceStdEl.textContent = formatIDR(stdMonthly * mult);
    if (priceProEl) priceProEl.textContent = formatIDR(proMonthly * mult);
    if (hematProEl) hematProEl.textContent = formatIDR(proMonthly);
    $$(".price-period-label").forEach((el) => {
      el.textContent = yearly ? "/ tahun" : "/ bulan";
    });
    const saveStdEl = byId("saveStandard");
    const saveProEl = byId("savePro");
    if (saveStdEl) saveStdEl.textContent = yearly ? `Hemat ${formatIDR(stdMonthly * 2)} / tahun` : "";
    if (saveProEl) saveProEl.textContent = yearly ? `Hemat ${formatIDR(proMonthly * 2)} / tahun` : "";

    root.classList.toggle("yearly", yearly);
    const toggleMonthly = byId("toggleMonthly");
    const toggleYearly = byId("toggleYearly");
    toggleMonthly?.classList.toggle("active", !yearly);
    toggleYearly?.classList.toggle("active", yearly);
    toggleMonthly?.setAttribute("aria-pressed", !yearly ? "true" : "false");
    toggleYearly?.setAttribute("aria-pressed", yearly ? "true" : "false");

    const rM = $<HTMLInputElement>('input[name="wizPeriod"][value="monthly"]');
    const rY = $<HTMLInputElement>('input[name="wizPeriod"][value="yearly"]');
    if (rM) rM.checked = !yearly;
    if (rY) rY.checked = yearly;
    updateWizardPrices();
    recalcHemat();
  }

  /* ---------- Badge status ---------- */
  function badgeClass(status: string): string {
    return status === "Tersedia" ? "badge-available" : status === "Beta" ? "badge-beta" : "badge-soon";
  }

  function setBadge(el: HTMLElement, status: string) {
    const normalized = (STATUSES as readonly string[]).includes(status) ? status : "Segera hadir";
    el.textContent = normalized;
    el.classList.remove("badge-available", "badge-beta", "badge-soon");
    el.classList.add(badgeClass(normalized));
    const card = el.closest<HTMLElement>("[data-status]");
    if (card) card.dataset.status = normalized;
  }

  function normalizeBadges() {
    $$("[data-badge-key]").forEach((el) => setBadge(el, (el.textContent || "").trim()));
  }

  /* ---------- Checklist masalah & Filter peran ---------- */
  function updateProblemCount() {
    const items = $$("#problemList .problem-item");
    const checks = $$<HTMLInputElement>("#problemList .problem-check");
    const total = items.length;
    const checked = checks.filter((c) => c.checked).length;
    items.forEach((it) => {
      const c = it.querySelector<HTMLInputElement>(".problem-check");
      it.classList.toggle("checked", !!(c && c.checked));
    });
    const cnt = byId("problemCount");
    if (cnt) cnt.textContent = `${checked} dari ${total}`;
    const msg = byId("problemMsg");
    if (msg) msg.classList.toggle("show", checked >= 3);
  }

  let currentFilter = "all";
  function applyRoleFilter(f: string) {
    currentFilter = f;
    $$(".filter-chip").forEach((c) => {
      const on = c.dataset.filter === f;
      c.classList.toggle("active", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#roleGrid > *").forEach((card) => {
      card.classList.toggle("hide", !(f === "all" || card.dataset.status === f));
    });
  }

  /* ---------- Kumpul & terapkan konten ---------- */
  const LIST_IDS = [
    "faqList",
    "featuresStandard",
    "featuresPro",
    "compareBody",
    "agentsRow",
    "roleGrid",
    "segmentGrid",
    "problemList",
    "stepsGrid",
  ];

  function cleanListHTML(container: HTMLElement): string {
    const clone = container.cloneNode(true) as HTMLElement;
    clone.querySelectorAll(".edit-control").forEach((n) => n.remove());
    clone.querySelectorAll("[data-edit]").forEach((n) => n.removeAttribute("contenteditable"));
    clone.querySelectorAll<HTMLInputElement>("input.problem-check").forEach((i) => {
      i.removeAttribute("checked");
      i.checked = false;
    });
    return clone.innerHTML;
  }

  function collectContent(): SavedContentPayload {
    const texts: Record<string, string> = {};
    $$("[data-edit]").forEach((el) => {
      if (el.dataset.edit) texts[el.dataset.edit] = el.textContent || "";
    });
    const badges: Record<string, string> = {};
    $$("[data-badge-key]").forEach((el) => {
      if (el.dataset.badgeKey) badges[el.dataset.badgeKey] = (el.textContent || "").trim();
    });
    const links: Record<string, string> = {};
    $$("[data-link-key]").forEach((el) => {
      if (el.dataset.linkKey) links[el.dataset.linkKey] = el.getAttribute("href") || "";
    });
    const lists: Record<string, string> = {};
    LIST_IDS.forEach((id) => {
      const c = byId(id);
      if (c) lists[id] = cleanListHTML(c);
    });
    return {
      v: 1,
      exportedAt: new Date().toISOString(),
      texts,
      badges,
      links,
      lists,
      meta: {
        stdMonthly,
        proMonthly,
        billingPeriod,
        calcSalary: byId<HTMLInputElement>("calcSalary")?.value || "",
        calcRoles: byId<HTMLInputElement>("calcRoles")?.value || "",
      },
    };
  }

  function applyContent(data: SavedContentPayload): boolean {
    if (!data || typeof data !== "object") return false;
    if (data.lists) {
      LIST_IDS.forEach((id) => {
        const c = byId(id);
        const rawHtml = data.lists?.[id];
        if (c && typeof rawHtml === "string" && rawHtml.trim()) {
          c.innerHTML = rawHtml;
        }
      });
    }
    if (data.texts) {
      Object.entries(data.texts).forEach(([k, v]) => {
        const el = $(`[data-edit="${k}"]`);
        if (el) el.textContent = v;
      });
    }
    if (data.badges) {
      Object.entries(data.badges).forEach(([k, v]) => {
        const el = $(`[data-badge-key="${k}"]`);
        if (el) setBadge(el, v);
      });
    }
    if (data.links) {
      Object.entries(data.links).forEach(([k, v]) => {
        const el = $(`[data-link-key="${k}"]`);
        if (el && v) el.setAttribute("href", v);
      });
    }
    if (data.meta) {
      if (data.meta.stdMonthly && data.meta.stdMonthly > 0) stdMonthly = data.meta.stdMonthly;
      if (data.meta.proMonthly && data.meta.proMonthly > 0) proMonthly = data.meta.proMonthly;
      const calcSalaryEl = byId<HTMLInputElement>("calcSalary");
      const calcRolesEl = byId<HTMLInputElement>("calcRoles");
      if (data.meta.calcSalary !== undefined && calcSalaryEl) calcSalaryEl.value = data.meta.calcSalary;
      if (data.meta.calcRoles !== undefined && calcRolesEl) calcRolesEl.value = data.meta.calcRoles;
      if (data.meta.billingPeriod === "yearly" || data.meta.billingPeriod === "monthly") {
        billingPeriod = data.meta.billingPeriod;
      }
    }
    normalizeBadges();
    updatePricingDisplay();
    recalcQuota();
    updateProblemCount();
    applyRoleFilter(currentFilter);
    return true;
  }

  /* ---------- Auth + Admin & Mode Edit (real Supabase session, NO localStorage admin bypass) ---------- */
  let editMode = false;
  let dirty = false;
  let editSnapshot: SavedContentPayload | null = null;

  const loginBtn = byId<HTMLButtonElement>("loginBtn");
  const adminPanelBtn = byId<HTMLAnchorElement>("adminPanelBtn");
  const toolbar = byId("adminToolbar");
  const editToggleBtn = byId<HTMLButtonElement>("editToggleBtn");
  const saveBtn = byId<HTMLButtonElement>("saveBtn");

  function markDirty() {
    dirty = true;
    saveBtn?.classList.add("dirty");
  }
  function markClean() {
    dirty = false;
    saveBtn?.classList.remove("dirty");
  }

  function prepareEditable() {
    const canEdit = opts.getIsAdmin() && editMode;
    $$("[data-edit]").forEach((el) => {
      el.contentEditable = canEdit ? "true" : "false";
      el.spellcheck = false;
    });
  }

  function removeEditControls() {
    $$(".edit-control").forEach((n) => n.remove());
    $$(".deletable").forEach((n) => n.classList.remove("deletable"));
  }

  function injectEditControls() {
    const itemSel =
      "#problemList > *, #agentsRow > *, #roleGrid > *, #segmentGrid > *, #faqList > *, #featuresStandard > *, #featuresPro > *, #compareBody > *, #stepsGrid > *";
    $$(itemSel).forEach((item) => {
      item.classList.add("deletable");
      if (!item.querySelector(":scope > .del-btn")) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "del-btn edit-control";
        b.textContent = "× Hapus";
        b.setAttribute("aria-label", "Hapus item ini");
        item.appendChild(b);
      }
    });
    $$("[data-badge-key]").forEach((badge) => {
      if (badge.nextElementSibling?.classList.contains("badge-select")) return;
      const sel = document.createElement("select");
      sel.className = "badge-select edit-control";
      sel.setAttribute("aria-label", "Ganti status: " + (badge.textContent || "").trim());
      STATUSES.forEach((s) => {
        const o = document.createElement("option");
        o.value = s;
        o.textContent = s;
        sel.appendChild(o);
      });
      const cur = (badge.textContent || "").trim();
      sel.value = (STATUSES as readonly string[]).includes(cur) ? cur : "Segera hadir";
      sel.dataset.badgeKey = badge.dataset.badgeKey;
      badge.after(sel);
    });
    $$("[data-link-key]").forEach((el) => {
      if (el.nextElementSibling?.classList.contains("link-edit-btn")) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "link-edit-btn edit-control";
      b.textContent = "Ubah tautan";
      b.dataset.linkKey = el.dataset.linkKey;
      b.setAttribute("aria-label", "Ubah tautan tombol ini");
      el.after(b);
    });
  }

  function setEditMode(on: boolean, silent?: boolean) {
    if (on && !opts.getIsAdmin()) return;
    editMode = on;
    root.classList.toggle("edit-mode", on);
    if (editToggleBtn) {
      editToggleBtn.classList.toggle("active", on);
      editToggleBtn.setAttribute("aria-pressed", on ? "true" : "false");
      editToggleBtn.textContent = on ? "Mode Edit: Aktif" : "Mode Edit";
    }
    prepareEditable();
    if (on) {
      editSnapshot = collectContent();
      injectEditControls();
      if (!silent) toast("Mode edit aktif. Klik teks untuk mengubahnya.", "success");
    } else {
      removeEditControls();
      if (!silent) {
        toast("Mode edit nonaktif." + (dirty ? " Perubahan belum disimpan — klik Simpan di toolbar." : ""));
      }
    }
  }

  function applyAuthUI() {
    const isAdmin = opts.getIsAdmin();
    const isLoggedIn = opts.getIsLoggedIn();

    if (!isAdmin && editMode) {
      setEditMode(false, true);
    }

    root.classList.toggle("admin-active", isAdmin);
    if (toolbar) toolbar.hidden = !isAdmin;
    if (adminPanelBtn) adminPanelBtn.hidden = !isAdmin;

    if (loginBtn) {
      loginBtn.textContent = isLoggedIn ? "Buka Aplikasi" : "Masuk";
      loginBtn.classList.toggle("admin-on", isAdmin);
      loginBtn.setAttribute("aria-pressed", "false");
    }
    if (isAdmin) {
      requestAnimationFrame(syncToolbarHeight);
    }
  }

  loginBtn?.addEventListener(
    "click",
    () => {
      if (opts.getIsLoggedIn()) {
        navigate("/app");
      } else if (opts.onOpenLogin) {
        opts.onOpenLogin();
      } else {
        navigate("/login");
      }
    },
    { signal },
  );

  editToggleBtn?.addEventListener("click", () => setEditMode(!editMode), { signal });
  saveBtn?.addEventListener(
    "click",
    () => {
      if (!opts.getIsAdmin()) return;
      try {
        const data = collectContent();
        localStorage.setItem(LS_CONTENT, JSON.stringify(data));
        editSnapshot = data;
        markClean();
        recalcHemat();
        recalcQuota();
        toast("Perubahan berhasil disimpan secara lokal.", "success");
      } catch (e) {
        console.error(e);
        toast("Gagal menyimpan perubahan.", "error");
      }
    },
    { signal },
  );

  byId("cancelBtn")?.addEventListener(
    "click",
    () => {
      if (!dirty) {
        toast("Tidak ada perubahan yang perlu dibatalkan.");
        return;
      }
      if (editSnapshot) applyContent(editSnapshot);
      markClean();
      setEditMode(false, true);
      toast("Perubahan dibatalkan. Konten kembali seperti terakhir disimpan.");
    },
    { signal },
  );

  byId("resetBtn")?.addEventListener(
    "click",
    () => {
      if (!confirm("Reset ke bawaan? Semua konten yang kamu simpan akan dihapus dan halaman kembali seperti semula.")) {
        return;
      }
      try {
        localStorage.removeItem(LS_CONTENT);
        sessionStorage.setItem("froyek_toast", "Konten berhasil direset ke bawaan.");
      } catch {
        // ignore storage error
      }
      window.location.reload();
    },
    { signal },
  );

  window.addEventListener(
    "beforeunload",
    (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    },
    { signal },
  );

  byId("exportBtn")?.addEventListener(
    "click",
    () => {
      try {
        const blob = new Blob([JSON.stringify(collectContent(), null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "froyek-content.json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        trackTimeout(() => URL.revokeObjectURL(url), 800);
        toast("Ekspor JSON berhasil.", "success");
      } catch (e) {
        console.error(e);
        toast("Ekspor JSON gagal.", "error");
      }
    },
    { signal },
  );

  const importFile = byId<HTMLInputElement>("importFile");
  byId("importBtn")?.addEventListener("click", () => importFile?.click(), { signal });
  importFile?.addEventListener(
    "change",
    () => {
      const file = importFile.files?.[0];
      if (!file) return;
      file
        .text()
        .then((txt) => {
          try {
            const data = JSON.parse(txt) as SavedContentPayload;
            if (!data || typeof data !== "object" || (!data.texts && !data.lists && !data.badges)) {
              throw new Error("Format JSON tidak dikenal");
            }
            if (editMode) setEditMode(false, true);
            applyContent(data);
            localStorage.setItem(LS_CONTENT, JSON.stringify(collectContent()));
            editSnapshot = collectContent();
            markClean();
            toast("Impor JSON berhasil.", "success");
          } catch (e) {
            console.error(e);
            toast("Impor JSON gagal. Pastikan file-nya JSON ekspor Froyek yang valid.", "error");
          }
        })
        .catch((e) => {
          console.error(e);
          toast("Impor JSON gagal membaca file.", "error");
        });
      importFile.value = "";
    },
    { signal },
  );

  function regenKeys(targetRoot: HTMLElement) {
    targetRoot.querySelectorAll(".edit-control").forEach((n) => n.remove());
    targetRoot.querySelectorAll<HTMLElement>("[data-edit]").forEach((el) => {
      el.dataset.edit = uid("edit-");
    });
    targetRoot.querySelectorAll<HTMLElement>("[data-badge-key]").forEach((el) => {
      el.dataset.badgeKey = uid("badge-");
    });
  }

  function addItem(type: string | undefined) {
    if (!type || !opts.getIsAdmin()) return;
    let container: HTMLElement | null = null;
    let newEl: HTMLElement | null = null;
    const makeFromHTML = (html: string): HTMLElement | null => {
      const t = document.createElement("template");
      t.innerHTML = html.trim();
      return t.content.firstElementChild as HTMLElement | null;
    };
    if (type === "faq") {
      container = byId("faqList");
      newEl = makeFromHTML(
        `<div class="faq-item"><h3><button type="button" class="faq-q" aria-expanded="false"><span data-edit="${uid("faq-q-")}">Pertanyaan baru?</span><span class="chev" aria-hidden="true">⌄</span></button></h3><div class="faq-a"><p data-edit="${uid("faq-a-")}">Jawaban baru. Edit teks ini selagi mode edit aktif, lalu klik Simpan.</p></div></div>`,
      );
    } else if (type === "featuresStandard" || type === "featuresPro") {
      container = byId(type);
      newEl = makeFromHTML(
        `<li><span class="feat-check" aria-hidden="true">✓</span><span data-edit="${uid("feat-")}">Fitur baru — edit teks ini</span><span class="badge badge-beta" data-badge-key="${uid("badge-feat-")}">Beta</span></li>`,
      );
    } else if (type === "problem") {
      container = byId("problemList");
      newEl = makeFromHTML(
        `<label class="problem-item"><input type="checkbox" class="problem-check"><span data-edit="${uid("problem-")}">Hal yang dirasakan baru — edit teks ini</span></label>`,
      );
    } else {
      const map: Record<string, string> = {
        agents: "#agentsRow",
        roles: "#roleGrid",
        segments: "#segmentGrid",
        steps: "#stepsGrid",
        compare: "#compareBody",
      };
      const sel = map[type];
      container = sel ? $(sel) : null;
      const first = container?.firstElementChild as HTMLElement | null;
      if (first) {
        newEl = first.cloneNode(true) as HTMLElement;
        newEl.classList.remove("in-view", "hide");
        newEl.classList.add("in-view");
        regenKeys(newEl);
        const cb = newEl.querySelector<HTMLInputElement>("input.problem-check");
        if (cb) cb.checked = false;
      }
    }
    if (!container || !newEl) return;
    container.appendChild(newEl);
    prepareEditable();
    injectEditControls();
    if (editMode) markDirty();
    updateProblemCount();
    const focusEl = newEl.querySelector<HTMLElement>("[data-edit]");
    if (focusEl && editMode) focusEl.focus();
    newEl.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "center" });
    toast("Item baru ditambahkan. Klik Simpan untuk menyimpan.", "success");
  }

  /* ---------- Delegasi event interaktif di dalam root ---------- */
  root.addEventListener(
    "input",
    (e) => {
      const target = e.target as HTMLElement | null;
      const el = target?.closest?.<HTMLElement>("[data-edit]");
      if (!el) return;
      if (editMode) markDirty();
      const key = el.dataset.edit || "";
      if (key === "price-standard") {
        const v = parseIDR(el.textContent);
        if (v > 0) {
          stdMonthly = billingPeriod === "yearly" ? Math.round(v / 10) : v;
          updateWizardPrices();
        }
      }
      if (key === "price-pro" || key === "hemat-pro-price") {
        const v = parseIDR(el.textContent);
        if (v > 0) {
          if (key === "price-pro") proMonthly = billingPeriod === "yearly" ? Math.round(v / 10) : v;
          else proMonthly = v;
          if (key === "hemat-pro-price" && priceProEl) {
            priceProEl.textContent = formatIDR(billingPeriod === "yearly" ? proMonthly * 10 : proMonthly);
          }
          updateWizardPrices();
          recalcHemat();
        }
      }
      if (key.startsWith("salary-")) recalcHemat();
      if (key === "quota-filled" || key === "quota-total") recalcQuota();
    },
    { signal },
  );

  root.addEventListener(
    "change",
    (e) => {
      const target = e.target as HTMLElement | null;
      const sel = target?.closest?.<HTMLSelectElement>(".badge-select");
      if (sel) {
        const badge = $(`[data-badge-key="${sel.dataset.badgeKey}"]`);
        if (badge) {
          setBadge(badge, sel.value);
          if (editMode) markDirty();
          toast(`Status diganti menjadi ${sel.value}. Klik Simpan untuk menyimpan.`);
        }
        return;
      }
      if (target?.classList?.contains("problem-check")) {
        updateProblemCount();
      }
    },
    { signal },
  );

  root.addEventListener(
    "click",
    (e) => {
      if (!editMode) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("a[data-link-key]")) e.preventDefault();
      if (target?.closest?.(".problem-item") && target?.closest?.("[data-edit]")) e.preventDefault();
    },
    { capture: true, signal },
  );

  root.addEventListener(
    "click",
    (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const linkBtn = target.closest?.<HTMLElement>(".link-edit-btn");
      if (linkBtn && opts.getIsAdmin()) {
        const el = $(`[data-link-key="${linkBtn.dataset.linkKey}"]`);
        if (el) {
          const url = prompt("Masukkan URL tujuan tombol ini:", el.getAttribute("href") || "");
          if (url !== null && url.trim()) {
            el.setAttribute("href", url.trim());
            if (editMode) markDirty();
            toast("Tautan diperbarui. Klik Simpan untuk menyimpan.", "success");
          }
        }
        return;
      }

      const del = target.closest?.<HTMLElement>(".del-btn");
      if (del && opts.getIsAdmin()) {
        const item = del.closest("li,.faq-item,.agent-card,.role-card,.segment-card,.problem-item,.step-card,tr");
        if (item) {
          item.remove();
          if (editMode) markDirty();
          updateProblemCount();
          toast("Item dihapus. Klik Simpan untuk menyimpan.");
        }
        return;
      }

      const add = target.closest?.<HTMLElement>("[data-add]");
      if (add && opts.getIsAdmin()) {
        addItem(add.dataset.add);
        return;
      }

      const faqBtn = target.closest?.<HTMLButtonElement>(".faq-q");
      if (faqBtn && !editMode) {
        const item = faqBtn.closest<HTMLElement>(".faq-item");
        const panel = item?.querySelector<HTMLElement>(".faq-a");
        if (!item || !panel) return;
        const open = item.classList.contains("open");
        $$(".faq-item.open").forEach((o) => {
          if (o !== item) {
            o.classList.remove("open");
            const oa = o.querySelector<HTMLElement>(".faq-a");
            if (oa) oa.style.maxHeight = "0px";
            const b = o.querySelector<HTMLButtonElement>(".faq-q");
            if (b) b.setAttribute("aria-expanded", "false");
          }
        });
        item.classList.toggle("open", !open);
        faqBtn.setAttribute("aria-expanded", open ? "false" : "true");
        panel.style.maxHeight = open ? "0px" : `${panel.scrollHeight}px`;
        return;
      }

      const chip = target.closest?.<HTMLElement>(".filter-chip");
      if (chip) {
        applyRoleFilter(chip.dataset.filter || "all");
        return;
      }

      const checkoutTrigger = target.closest?.<HTMLElement>(".open-checkout");
      if (checkoutTrigger && !editMode) {
        openWizard(checkoutTrigger.dataset.plan || "Pro");
      }
    },
    { signal },
  );

  byId("toggleMonthly")?.addEventListener(
    "click",
    () => {
      billingPeriod = "monthly";
      updatePricingDisplay();
    },
    { signal },
  );
  byId("toggleYearly")?.addEventListener(
    "click",
    () => {
      billingPeriod = "yearly";
      updatePricingDisplay();
    },
    { signal },
  );

  byId<HTMLInputElement>("calcSalary")?.addEventListener(
    "input",
    (e) => {
      const target = e.target as HTMLInputElement;
      const v = parseIDR(target.value);
      $$('[data-edit^="salary-"]').forEach((el) => {
        el.textContent = formatIDR(v);
      });
      recalcHemat();
    },
    { signal },
  );
  byId<HTMLInputElement>("calcRoles")?.addEventListener("input", recalcMiniCalc, { signal });
  byId<HTMLInputElement>("calcRoles")?.addEventListener(
    "change",
    (e) => {
      const target = e.target as HTMLInputElement;
      let v = parseInt(target.value, 10);
      if (isNaN(v)) v = 4;
      v = Math.max(1, Math.min(4, v));
      target.value = String(v);
      recalcMiniCalc();
    },
    { signal },
  );

  /* ---------- Animasi 3D "Caranya mudah" ---------- */
  const animStage = byId("animStage");
  let animTimers: Array<ReturnType<typeof setTimeout>> = [];
  let animRaf: number | null = null;

  function clearAnimTimers() {
    animTimers.forEach(clearTimeout);
    animTimers = [];
    if (animRaf !== null) {
      cancelAnimationFrame(animRaf);
      animRaf = null;
    }
  }

  function animateTotal() {
    const el = byId("animTotal");
    if (!el) return;
    const from = 450000;
    const to = 555000;
    const dur = REDUCED ? 0 : 950;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = dur ? Math.min((t - t0) / dur, 1) : 1;
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = formatIDR(from + (to - from) * eased);
      if (p < 1) {
        animRaf = requestAnimationFrame(tick);
      } else {
        animRaf = null;
      }
    };
    animRaf = requestAnimationFrame(tick);
  }

  function playAnim() {
    if (!animStage) return;
    clearAnimTimers();
    animStage.classList.remove("step1", "step2", "step3", "step4", "step5");
    const totalEl = byId("animTotal");
    if (totalEl) totalEl.textContent = formatIDR(450000);
    void animStage.offsetWidth;
    if (REDUCED) {
      ["step1", "step2", "step3", "step4", "step5"].forEach((s) => animStage.classList.add(s));
      if (totalEl) totalEl.textContent = formatIDR(555000);
      return;
    }
    const seq: Array<[string, number]> = [
      ["step1", 150],
      ["step2", 1250],
      ["step3", 2350],
      ["step4", 3450],
      ["step5", 4750],
    ];
    seq.forEach(([cls, delay]) => {
      const id = setTimeout(() => {
        animStage.classList.add(cls);
        if (cls === "step4") animateTotal();
      }, delay);
      animTimers.push(id);
    });
  }

  byId("replayAnim")?.addEventListener("click", playAnim, { signal });

  /* ---------- Checkout wizard (terhubung ke API CRM nyata) ---------- */
  const wizDialog = byId<HTMLDialogElement>("checkoutDialog");
  let wizStep = 1;

  function wizPriceFor(plan: "Standard" | "Pro", period: "monthly" | "yearly"): number {
    const base = plan === "Standard" ? stdMonthly : proMonthly;
    return period === "yearly" ? base * 10 : base;
  }

  function wizPeriodLabel(p: "monthly" | "yearly"): string {
    return p === "yearly" ? "Tahunan (bayar 10 bulan, gratis 2 bulan)" : "Bulanan";
  }

  function showStep(n: number) {
    wizStep = n;
    void wizStep;
    $$(".wiz-step").forEach((s) => s.classList.toggle("show", parseInt(s.dataset.wizstep || "0", 10) === n));
    $$(".wiz-steps li").forEach((li) => {
      const i = parseInt(li.dataset.ind || "0", 10);
      li.classList.toggle("active", i === n);
      li.classList.toggle("done", i < n);
    });
    const labelEl = byId("wizStepLabel");
    if (labelEl) labelEl.textContent = `${n} dari 3`;
  }

  function openWizard(plan: string) {
    if (!wizDialog) return;
    if (plan === "Standard" || plan === "Pro") {
      const r = $<HTMLInputElement>(`input[name="wizPlan"][value="${plan}"]`);
      if (r) r.checked = true;
    }
    updateWizardPrices();
    showStep(1);
    if (typeof wizDialog.showModal === "function" && !wizDialog.open) {
      wizDialog.showModal();
    }
  }

  byId("wizClose")?.addEventListener("click", () => wizDialog?.close(), { signal });
  wizDialog?.addEventListener(
    "click",
    (e) => {
      if (e.target === wizDialog) wizDialog.close();
    },
    { signal },
  );

  $$<HTMLInputElement>('input[name="wizPlan"], input[name="wizPeriod"]').forEach((r) =>
    r.addEventListener(
      "change",
      () => {
        const p = $<HTMLInputElement>('input[name="wizPeriod"]:checked');
        if (p && (p.value === "monthly" || p.value === "yearly")) {
          billingPeriod = p.value;
          updatePricingDisplay();
        }
      },
      { signal },
    ),
  );

  byId("wizDownsellBtn")?.addEventListener(
    "click",
    () => {
      wizDialog?.close();
      byId("harga")?.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
    },
    { signal },
  );

  byId("wizNext1")?.addEventListener("click", () => showStep(2), { signal });
  byId("wizBack2")?.addEventListener("click", () => showStep(1), { signal });
  byId("wizBack3")?.addEventListener("click", () => showStep(2), { signal });

  function setErr(inputId: string, errId: string, bad: boolean): boolean {
    const inp = byId<HTMLInputElement>(inputId);
    const err = byId(errId);
    inp?.setAttribute("aria-invalid", bad ? "true" : "false");
    err?.classList.toggle("show", bad);
    return !bad;
  }

  byId("wizNext2")?.addEventListener(
    "click",
    () => {
      const name = (byId<HTMLInputElement>("leadName")?.value || "").trim();
      const biz = (byId<HTMLInputElement>("leadBusiness")?.value || "").trim();
      const waRaw = (byId<HTMLInputElement>("leadWa")?.value || "").trim();
      const waDigits = waRaw.replace(/[\s\-()]/g, "");
      let ok = true;
      ok = setErr("leadName", "errName", name.length < 2) && ok;
      ok = setErr("leadBusiness", "errBusiness", biz.length < 2) && ok;
      ok = setErr("leadWa", "errWa", !/^\+?[0-9]{9,15}$/.test(waDigits)) && ok;
      if (!ok) {
        $<HTMLInputElement>(".form-field input[aria-invalid='true']")?.focus();
        return;
      }
      const plan = ($<HTMLInputElement>('input[name="wizPlan"]:checked')?.value === "Standard"
        ? "Standard"
        : "Pro") as "Standard" | "Pro";
      const period = ($<HTMLInputElement>('input[name="wizPeriod"]:checked')?.value === "yearly"
        ? "yearly"
        : "monthly") as "monthly" | "yearly";

      const setTxt = (id: string, val: string) => {
        const el = byId(id);
        if (el) el.textContent = val;
      };
      setTxt("sumPlan", plan);
      setTxt("sumPeriod", wizPeriodLabel(period));
      setTxt("sumName", name);
      setTxt("sumBusiness", biz);
      setTxt("sumType", byId<HTMLSelectElement>("leadType")?.value || "Kontraktor Rumah");
      setTxt("sumWa", waRaw);
      setTxt("sumPrice", formatIDR(wizPriceFor(plan, period)) + (period === "yearly" ? " / tahun" : " / bulan"));
      showStep(3);
    },
    { signal },
  );

  const wizSubmitBtn = byId<HTMLButtonElement>("wizSubmit");
  wizSubmitBtn?.addEventListener(
    "click",
    async () => {
      if (wizSubmitBtn.disabled) return;
      const plan = ($<HTMLInputElement>('input[name="wizPlan"]:checked')?.value === "Standard"
        ? "Standard"
        : "Pro") as "Standard" | "Pro";
      const period = ($<HTMLInputElement>('input[name="wizPeriod"]:checked')?.value === "yearly"
        ? "yearly"
        : "monthly") as "monthly" | "yearly";
      const lead: FroyekDevLead = {
        name: (byId<HTMLInputElement>("leadName")?.value || "").trim(),
        business: (byId<HTMLInputElement>("leadBusiness")?.value || "").trim(),
        type: byId<HTMLSelectElement>("leadType")?.value || "Kontraktor Rumah",
        whatsapp: (byId<HTMLInputElement>("leadWa")?.value || "").trim(),
        plan,
        period,
        total: wizPriceFor(plan, period),
        createdAt: new Date().toISOString(),
      };

      const origText = wizSubmitBtn.textContent || "Kirim";
      wizSubmitBtn.disabled = true;
      wizSubmitBtn.textContent = "Mengirim...";

      let remoteOk = true;
      try {
        await opts.onLeadSubmit(lead);
      } catch (err) {
        remoteOk = false;
        console.error("[froyek-landing] Gagal kirim lead ke CRM:", err);
      }

      try {
        const raw = JSON.parse(localStorage.getItem(LS_LEADS) || "[]");
        const leads = Array.isArray(raw) ? raw : [];
        leads.push(lead);
        localStorage.setItem(LS_LEADS, JSON.stringify(leads));
      } catch {
        // ignore storage error
      }

      wizSubmitBtn.disabled = false;
      wizSubmitBtn.textContent = origText;

      if (remoteOk) {
        wizDialog?.close();
        byId<HTMLFormElement>("wizForm2")?.reset();
        updatePricingDisplay();
        toast(
          `Pendaftar tersimpan. Terima kasih, ${lead.name} — tim kami akan menghubungimu lewat WhatsApp.`,
          "success",
        );
      } else {
        toast(
          "Pendaftaran tercatat di perangkat Anda, namun koneksi server terganggu. Silakan coba kirim ulang sebentar lagi.",
          "error",
        );
      }
    },
    { signal },
  );

  /* ---------- Pendaftar (admin) ---------- */
  function getLeads(): FroyekDevLead[] {
    try {
      const v = JSON.parse(localStorage.getItem(LS_LEADS) || "[]");
      return Array.isArray(v) ? (v as FroyekDevLead[]) : [];
    } catch {
      return [];
    }
  }

  function renderLeads() {
    const leads = getLeads();
    const body = byId("leadsBody");
    if (!body) return;
    if (!leads.length) {
      body.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted)">Belum ada pendaftar.</td></tr>';
      return;
    }
    body.innerHTML = leads
      .map(
        (l) =>
          `<tr><td>${escapeHtml(l.name)}</td><td>${escapeHtml(l.business)}</td><td>${escapeHtml(l.type)}</td><td>${escapeHtml(l.whatsapp)}</td><td>${escapeHtml(l.plan)}</td><td>${escapeHtml(l.period === "yearly" ? "Tahunan" : "Bulanan")}</td><td>${escapeHtml(new Date(l.createdAt).toLocaleString("id-ID"))}</td></tr>`,
      )
      .join("");
  }

  const leadsDialog = byId<HTMLDialogElement>("leadsDialog");
  byId("leadsBtn")?.addEventListener(
    "click",
    () => {
      if (!opts.getIsAdmin() || !leadsDialog) return;
      renderLeads();
      if (typeof leadsDialog.showModal === "function" && !leadsDialog.open) leadsDialog.showModal();
    },
    { signal },
  );
  byId("leadsClose")?.addEventListener("click", () => leadsDialog?.close(), { signal });
  byId("leadsDone")?.addEventListener("click", () => leadsDialog?.close(), { signal });
  leadsDialog?.addEventListener(
    "click",
    (e) => {
      if (e.target === leadsDialog) leadsDialog.close();
    },
    { signal },
  );
  byId("leadsExport")?.addEventListener(
    "click",
    () => {
      const leads = getLeads();
      if (!leads.length) {
        toast("Belum ada pendaftar untuk diekspor.");
        return;
      }
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const rows = [["Nama", "Bisnis", "Jenis", "WhatsApp", "Paket", "Periode", "Total", "Tanggal"].join(",")];
      leads.forEach((l) =>
        rows.push([l.name, l.business, l.type, l.whatsapp, l.plan, l.period, l.total, l.createdAt].map(esc).join(",")),
      );
      try {
        const blob = new Blob(["\ufeff" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "froyek-pendaftar.csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        trackTimeout(() => URL.revokeObjectURL(url), 800);
        toast("Ekspor CSV berhasil.", "success");
      } catch (e) {
        console.error(e);
        toast("Ekspor CSV gagal.", "error");
      }
    },
    { signal },
  );

  /* ---------- Reveal & observer ---------- */
  const revealObs = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("in-view");
          revealObs.unobserve(en.target);
        }
      });
    },
    { threshold: 0.12 },
  );
  $$(".reveal").forEach((el) => revealObs.observe(el));

  const barsCard = byId("barsCard");
  const barsObs = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          barsVisible = true;
          recalcHemat();
          barsObs.disconnect();
        }
      });
    },
    { threshold: 0.35 },
  );
  if (barsCard) barsObs.observe(barsCard);

  const animObs = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          playAnim();
          animObs.disconnect();
        }
      });
    },
    { threshold: 0.3 },
  );
  if (animStage) animObs.observe(animStage);

  /* ---------- Muat konten lokal admin (bila ada) & inisialisasi ---------- */
  try {
    const saved = localStorage.getItem(LS_CONTENT);
    if (saved) {
      const data = JSON.parse(saved) as SavedContentPayload;
      if (data && data.texts) {
        const t = data.texts;
        const obsolete = [
          "hero-subtitle",
          "hero-visual-caption",
          "hero-point-1",
          "hero-point-2",
          "hero-point-3",
          "anim-gm-label",
          "anim-finance-label",
        ];
        obsolete.forEach((k) => delete t[k]);
        if (t["hero-title-a"] === "Fokus Produksi dan Jualan,") t["hero-title-a"] = "Fokus Jualan.";
        if (t["hero-title-b"] === "Sisanya Froyek") t["hero-title-b"] = "Sisanya,";
        if (!t["hero-title-c"]) t["hero-title-c"] = "Froyek.";
        ["nav-estimator", "nav-estimator-m", "hero-cta-estimator", "closing-cta-estimator", "footer-estimator"].forEach(
          (k) => {
            if (t[k] && /Estimator/i.test(t[k])) t[k] = "Coba Gratis";
          },
        );
        if (t["wiz-downsell"] && /Estimator/i.test(t["wiz-downsell"])) {
          t["wiz-downsell"] = "Belum siap? Lihat dulu perbandingan paketnya.";
        }
        localStorage.setItem(LS_CONTENT, JSON.stringify(data));
      }
      if (data && data.links) {
        [
          "nav-estimator",
          "nav-estimator-m",
          "hero-cta-estimator",
          "closing-estimator",
          "footer-estimator",
          "wiz-downsell-link",
        ].forEach((k) => delete data.links?.[k]);
        localStorage.setItem(LS_CONTENT, JSON.stringify(data));
      }
      applyContent(data);
    }
  } catch (e) {
    console.error("Gagal memuat konten tersimpan:", e);
  }

  normalizeBadges();
  updatePricingDisplay();
  recalcQuota();
  updateProblemCount();
  applyRoleFilter("all");
  prepareEditable();
  applyAuthUI();

  try {
    const msg = sessionStorage.getItem("froyek_toast");
    if (msg) {
      sessionStorage.removeItem("froyek_toast");
      trackTimeout(() => toast(msg, "success"), 350);
    }
  } catch {
    // ignore storage error
  }

  return {
    syncAuthState: applyAuthUI,
    destroy() {
      ac.abort();
      stopSlider();
      clearAnimTimers();
      activeTimers.forEach(clearTimeout);
      activeTimers.clear();
      heroResizeObs?.disconnect();
      heroInterObs?.disconnect();
      revealObs.disconnect();
      barsObs.disconnect();
      animObs.disconnect();
    },
  };
}
