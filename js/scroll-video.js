/**
 * Upper Room DFW — Scroll-Driven Animated Video Showcase Controller
 *
 * Smoothly animates video parallax, scroll progress ribbon, milestone cards,
 * and automatic play/pause as each showcase enters and moves through the viewport.
 */
(function (global) {
  function initScrollVideos() {
    const sections = Array.from(document.querySelectorAll('[data-urdfw-scroll-video]'));
    if (!sections.length) return;

    const reduceMotion = global.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const stateList = sections.map((sec) => {
      const video = sec.querySelector('video');
      const toggleBtn = sec.querySelector('[data-sv-toggle]');
      const steps = Array.from(sec.querySelectorAll('.urdfw-sv-step'));
      const item = { sec, video, toggleBtn, steps, userPaused: false, inView: false };

      if (video) {
        video.muted = true;
        video.playsInline = true;
      }

      if (toggleBtn && video) {
        toggleBtn.addEventListener('click', () => {
          if (video.paused) {
            item.userPaused = false;
            video.play().catch(() => {});
            toggleBtn.innerHTML = '<i class="fa-solid fa-pause"></i><span>Pause</span>';
          } else {
            item.userPaused = true;
            video.pause();
            toggleBtn.innerHTML = '<i class="fa-solid fa-play"></i><span>Play</span>';
          }
        });
      }
      return item;
    });

    // Auto play/pause strictly when in viewport to stay lightweight & smooth
    if ('IntersectionObserver' in global) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const item = stateList.find((s) => s.sec === entry.target);
          if (!item || !item.video) return;
          item.inView = entry.isIntersecting;
          if (entry.isIntersecting && !item.userPaused && !reduceMotion) {
            item.video.play().catch(() => {});
            if (item.toggleBtn) item.toggleBtn.innerHTML = '<i class="fa-solid fa-pause"></i><span>Pause</span>';
          } else if (!entry.isIntersecting) {
            item.video.pause();
          }
        });
      }, { threshold: 0.18 });
      stateList.forEach((item) => io.observe(item.sec));
    }

    let rafId = null;
    function updateOnScroll() {
      rafId = null;
      const vh = global.innerHeight || 800;
      stateList.forEach((item) => {
        const rect = item.sec.getBoundingClientRect();
        const total = vh + rect.height;
        const progress = Math.max(0, Math.min(1, (vh - rect.top) / Math.max(1, total)));

        item.sec.style.setProperty('--sv-progress', progress.toFixed(4));
        if (!reduceMotion) {
          const scale = 1.0 + progress * 0.085;
          const parallax = (progress - 0.5) * -28;
          item.sec.style.setProperty('--sv-scale', scale.toFixed(4));
          item.sec.style.setProperty('--sv-parallax', parallax.toFixed(1) + 'px');
        }

        if (item.steps.length) {
          const activeIdx = Math.min(item.steps.length - 1, Math.floor(progress * item.steps.length * 1.15));
          item.steps.forEach((el, idx) => {
            el.classList.toggle('is-active', idx <= activeIdx);
          });
        }
      });
    }

    function onScroll() {
      if (!rafId) rafId = requestAnimationFrame(updateOnScroll);
    }

    global.addEventListener('scroll', onScroll, { passive: true });
    global.addEventListener('resize', onScroll, { passive: true });
    updateOnScroll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initScrollVideos);
  } else {
    initScrollVideos();
  }
})(window);
