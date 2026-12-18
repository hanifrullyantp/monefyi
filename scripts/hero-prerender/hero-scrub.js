    (function () {
      'use strict';

      var FRAME_COUNT = window.__HERO_FRAME_COUNT__ || { desktop: 90, mobile: 54 };

      function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
      function seg(p, a, b) { return clamp((p - a) / (b - a), 0, 1); }
      function lerp(a, b, t) { return a + (b - a) * t; }
      function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
      function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

      var prefersReducedMotion = false;
      try {
        prefersReducedMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (e) {}

      var heroSection = document.getElementById('hero');
      var stickyStage = document.getElementById('heroStickyStage');
      var frameImg = document.getElementById('heroFrameImg');
      var heroEyebrowBar = document.getElementById('heroEyebrowBar');
      var stage1 = document.getElementById('heroStage1');
      var stage5 = document.getElementById('heroStage5');
      var heroHeadMotion = document.getElementById('heroHeadMotion');
      var heroChatMotion = document.getElementById('heroChatMotion');
      var heroTypedPrompt = document.getElementById('heroTypedPrompt');
      var heroAgentReplyWrap = document.getElementById('heroAgentReplyWrap');
      var heroStepCap2 = document.getElementById('heroStepCap2');
      var heroStepCap3 = document.getElementById('heroStepCap3');
      var heroStepCap4 = document.getElementById('heroStepCap4');
      var denahPctBadge = document.getElementById('denahPctBadge');
      var bimPctBadge = document.getElementById('bimPctBadge');
      var renderPctBadge = document.getElementById('renderPctBadge');
      var heroPhotoOverlayShade = document.getElementById('heroPhotoOverlayShade');
      var heroPhotoCopy = document.getElementById('heroPhotoCopy');
      var heroProgressFill = document.getElementById('heroProgressFill');
      var heroScrubTrack = document.getElementById('heroScrubTrack');
      var heroStepBtns = document.querySelectorAll('.hero-step-btn');
      var heroNextStepBtn = document.getElementById('heroNextStepBtn');
      var ctaTrialBtn = document.getElementById('ctaTrialBtn');
      var replayScrollBtn = document.getElementById('replayScrollBtn');
      var ctaToast = document.getElementById('ctaToast');
      var hudLayer = document.getElementById('hudLayer');
      var hudConnectorSvg = document.getElementById('hudConnectorSvg');

      // HUD pin 3D tidak dibakar ke frame; sembunyikan lapisan pin.
      if (hudLayer) hudLayer.style.display = 'none';
      if (hudConnectorSvg) hudConnectorSvg.style.display = 'none';

      var fullPromptText = 'Buat konsep rumah 8x15 m, 2 lantai, 3 kamar, lengkap dengan RAB.';
      var currentHeroStep = 0;
      var autoTypeIndex = 18;
      var pauseTicks = 0;

      if (!prefersReducedMotion) {
        setInterval(function () {
          if (document.hidden || (window.pageYOffset || 0) > 28) return;
          if (autoTypeIndex < fullPromptText.length) {
            autoTypeIndex += 1;
            if (heroTypedPrompt) heroTypedPrompt.textContent = fullPromptText.slice(0, autoTypeIndex);
            if (heroAgentReplyWrap) heroAgentReplyWrap.style.opacity = autoTypeIndex >= fullPromptText.length ? '1' : '0';
          } else {
            if (heroAgentReplyWrap) heroAgentReplyWrap.style.opacity = '1';
            pauseTicks += 1;
            if (pauseTicks > 46) {
              pauseTicks = 0;
              autoTypeIndex = 18;
            }
          }
        }, 52);
      } else {
        if (heroTypedPrompt) heroTypedPrompt.textContent = fullPromptText;
        if (heroAgentReplyWrap) heroAgentReplyWrap.style.opacity = '1';
      }

      // ------------------------------------------------------------------
      // FRAME SEQUENCE SCRUBBER (menggantikan WebGL live)
      // ------------------------------------------------------------------
      var frameSet = 'desktop';
      var frameTotal = FRAME_COUNT.desktop;
      var frameUrl = function (i) {
        return 'hero-frames/' + frameSet + '/' + String(i).padStart(3, '0') + '.webp';
      };
      var preloaded = [];
      var preloadedOk = [];
      var currentFrameIdx = -1;
      var started = false;
      var loadQueue = 0;

      function pickFrameSet() {
        return window.innerWidth <= 860 ? 'mobile' : 'desktop';
      }

      function showFrame(idx) {
        idx = clamp(idx, 0, frameTotal - 1);
        if (idx === currentFrameIdx || !frameImg) return;
        // Pilih frame terdekat yang sudah termuat agar tidak ada kotak kosong.
        var chosen = idx;
        if (!preloadedOk[idx]) {
          for (var d = 1; d < frameTotal; d++) {
            if (idx - d >= 0 && preloadedOk[idx - d]) { chosen = idx - d; break; }
            if (idx + d < frameTotal && preloadedOk[idx + d]) { chosen = idx + d; break; }
          }
        }
        currentFrameIdx = idx;
        if (chosen !== idx) {
          pendingIdx = idx;
          if (preloadedOk[chosen]) frameImg.src = frameUrl(chosen);
          return;
        }
        pendingIdx = -1;
        frameImg.src = frameUrl(idx);
      }
      var pendingIdx = -1;

      function loadNext() {
        if (loadQueue >= frameTotal) return;
        var i = loadQueue++;
        var im = new Image();
        im.decoding = 'async';
        im.onload = function () {
          preloadedOk[i] = true;
          if (pendingIdx >= 0 && preloadedOk[pendingIdx]) showFrame(pendingIdx);
          if (i === 0 && frameImg && currentFrameIdx < 0) { frameImg.src = frameUrl(0); currentFrameIdx = 0; }
          setTimeout(loadNext, 16);
        };
        im.onerror = function () { setTimeout(loadNext, 16); };
        im.src = frameUrl(i);
        preloaded[i] = im;
      }

      function startFrames() {
        if (started) return;
        started = true;
        loadNext();
      }

      if (frameImg) {
        frameSet = pickFrameSet();
        frameTotal = FRAME_COUNT[frameSet];
        showFrame(0);
        if (document.readyState === 'complete') setTimeout(startFrames, 300);
        else window.addEventListener('load', function () { setTimeout(startFrames, 300); });
      }

      // ------------------------------------------------------------------
      // VIEWPORT, SCROLL PROGRESS & NAVIGATION
      // ------------------------------------------------------------------
      var vpW = window.innerWidth || 1280;
      var vpH = window.innerHeight || 800;
      var isDesktop = vpW > 860;
      var cachedHeroTop = 0;
      var cachedHeroScrollable = 1;

      function handleResize() {
        vpW = stickyStage.clientWidth || window.innerWidth || 1280;
        vpH = stickyStage.clientHeight || window.innerHeight || 800;
        isDesktop = vpW > 860;
        cachedHeroTop = heroSection.offsetTop || 0;
        cachedHeroScrollable = Math.max(1, heroSection.offsetHeight - vpH);
      }
      window.addEventListener('resize', handleResize);
      handleResize();

      var targetScrollP = 0;
      var curScrollP = 0;

      function syncTargetScrollP() {
        var sy = window.pageYOffset || document.documentElement.scrollTop || 0;
        targetScrollP = clamp((sy - cachedHeroTop) / cachedHeroScrollable, 0, 1);
      }
      window.addEventListener('scroll', syncTargetScrollP, { passive: true });
      syncTargetScrollP();

      function jumpToStage(idx) {
        var anchors = [0.03, 0.36, 0.56, 0.76, 0.97];
        var destY = cachedHeroTop + cachedHeroScrollable * anchors[clamp(idx, 0, 4)];
        window.scrollTo({ top: destY, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      }

      for (var bi = 0; bi < heroStepBtns.length; bi++) {
        (function (idx) {
          heroStepBtns[idx].addEventListener('click', function () { jumpToStage(idx); });
        })(bi);
      }

      if (heroNextStepBtn) {
        heroNextStepBtn.addEventListener('click', function () {
          if (currentHeroStep < 4) jumpToStage(currentHeroStep + 1);
          else jumpToStage(0);
        });
      }

      if (heroScrubTrack) {
        heroScrubTrack.addEventListener('click', function (e) {
          var rect = heroScrubTrack.getBoundingClientRect();
          var ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
          window.scrollTo({
            top: cachedHeroTop + cachedHeroScrollable * ratio,
            behavior: prefersReducedMotion ? 'auto' : 'smooth'
          });
        });
      }

      if (replayScrollBtn) {
        replayScrollBtn.addEventListener('click', function () {
          window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
        });
      }

      var toastTimer = null;
      if (ctaTrialBtn && ctaToast) {
        ctaTrialBtn.addEventListener('click', function () {
          ctaToast.style.opacity = '1';
          ctaToast.style.transform = 'translate(-50%, 0)';
          if (toastTimer) clearTimeout(toastTimer);
          toastTimer = setTimeout(function () {
            ctaToast.style.opacity = '0';
            ctaToast.style.transform = 'translate(-50%, -8px)';
          }, 2800);
        });
      }

      // ------------------------------------------------------------------
      // CHOREOGRAFI OVERLAY 5 TAHAP (sama dengan versi WebGL, tanpa bab 3D)
      // ------------------------------------------------------------------
      function updateOverlayChoreography(p) {
        var out1 = easeInOutCubic(seg(p, 0.13, 0.21));
        if (heroHeadMotion) {
          heroHeadMotion.style.transform = 'translateY(' + (-64 * out1).toFixed(2) + 'px)';
          heroHeadMotion.style.opacity = String(1 - out1);
        }
        if (heroChatMotion) {
          heroChatMotion.style.transform = 'translateY(' + (out1 * vpH * 0.65).toFixed(2) + 'px) scale(' + (1 - 0.10 * out1).toFixed(4) + ')';
          heroChatMotion.style.opacity = String(1 - seg(p, 0.15, 0.21));
        }
        if (stage1) stage1.style.pointerEvents = out1 > 0.85 ? 'none' : 'auto';

        if ((window.pageYOffset || 0) > 28 && p < 0.20) {
          var tt = seg(p, 0.005, 0.10);
          var chars = Math.max(18, Math.min(fullPromptText.length, Math.round(tt * fullPromptText.length)));
          if (heroTypedPrompt) heroTypedPrompt.textContent = fullPromptText.slice(0, chars);
          if (heroAgentReplyWrap) heroAgentReplyWrap.style.opacity = String(seg(p, 0.10, 0.14));
        }

        var drawPlanP = seg(p, 0.22, 0.385);
        var extrudeP = easeInOutCubic(seg(p, 0.41, 0.57));
        var renderP = easeInOutCubic(seg(p, 0.61, 0.77));

        if (denahPctBadge) denahPctBadge.textContent = Math.round(drawPlanP * 100) + '%';
        if (bimPctBadge) bimPctBadge.textContent = extrudeP < 0.98 ? ('Ekstrusi ' + Math.round(extrudeP * 100) + '%') : 'BIM 100%';
        if (renderPctBadge) renderPctBadge.textContent = renderP < 0.98 ? ('Render ' + Math.round(renderP * 100) + '%') : 'PBR Selesai';

        var cap2 = seg(p, 0.21, 0.25) * (1 - seg(p, 0.38, 0.41));
        var cap3 = seg(p, 0.42, 0.46) * (1 - seg(p, 0.58, 0.61));
        var cap4 = seg(p, 0.62, 0.66) * (1 - seg(p, 0.78, 0.81));

        function applyCapStyle(el, val) {
          if (!el) return;
          el.style.opacity = String(val);
          el.style.transform = isDesktop
            ? 'translateY(calc(-50% + ' + ((1 - val) * 18).toFixed(1) + 'px))'
            : 'translateY(' + ((1 - val) * 12).toFixed(1) + 'px)';
        }
        applyCapStyle(heroStepCap2, cap2);
        applyCapStyle(heroStepCap3, cap3);
        applyCapStyle(heroStepCap4, cap4);

        var rabFade = easeInOutCubic(seg(p, 0.84, 0.94));
        if (stage5) {
          stage5.style.opacity = String(rabFade);
          stage5.style.pointerEvents = rabFade > 0.5 ? 'auto' : 'none';
        }
        if (heroPhotoOverlayShade) heroPhotoOverlayShade.style.opacity = String(rabFade);
        if (heroPhotoCopy) {
          heroPhotoCopy.style.opacity = String(rabFade);
          heroPhotoCopy.style.transform = 'translateY(' + ((1 - rabFade) * (isDesktop ? 24 : 14)).toFixed(2) + 'px)';
        }
        if (heroEyebrowBar) heroEyebrowBar.style.opacity = String(1 - rabFade * 0.78);

        var stepIdx = p < 0.18 ? 0 : (p < 0.40 ? 1 : (p < 0.60 ? 2 : (p < 0.80 ? 3 : 4)));
        if (stepIdx !== currentHeroStep) {
          currentHeroStep = stepIdx;
          for (var s = 0; s < heroStepBtns.length; s++) {
            var b = heroStepBtns[s];
            if (s === stepIdx) {
              b.classList.add('font-extrabold', 'text-white');
              b.classList.remove('font-semibold', 'text-white/60');
            } else {
              b.classList.remove('font-extrabold', 'text-white');
              b.classList.add('font-semibold', 'text-white/60');
            }
          }
          if (heroNextStepBtn) heroNextStepBtn.innerHTML = stepIdx < 4 ? 'Scroll &darr;' : 'Ke atas &uarr;';
        }
        if (heroProgressFill) heroProgressFill.style.width = Math.max(3, Math.min(100, p * 100)).toFixed(1) + '%';
      }

      function animate() {
        requestAnimationFrame(animate);
        if (document.hidden) return;
        var diff = targetScrollP - curScrollP;
        if (prefersReducedMotion || Math.abs(diff) < 0.0003) curScrollP = targetScrollP;
        else curScrollP += diff * 0.14;
        updateOverlayChoreography(curScrollP);
        showFrame(Math.round(curScrollP * (frameTotal - 1)));
      }

      updateOverlayChoreography(0);
      animate();
    })();
