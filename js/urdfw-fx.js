/**
 * Upper Room DFW — Interactive Motion, 3D Tilt, Perspective Tunnel,
 * Warp Carousel, Global Network Globe, Scroll Text, Lazy-Load & Live Link Preview Engine
 */
(function (global) {
  const reduceMotion = global.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ─── 1. 3D PERSPECTIVE TILT CARDS (Testimonials & Highlights) ─── */
  function initTiltCards() {
    if (reduceMotion) return;
    document.querySelectorAll('.urdfw-3d-tilt-card').forEach((card) => {
      if (card.dataset.tiltBound === '1') return;
      card.dataset.tiltBound = '1';
      let glare = card.querySelector('.urdfw-tilt-glare');
      if (!glare) {
        glare = document.createElement('div');
        glare.className = 'urdfw-tilt-glare';
        glare.setAttribute('aria-hidden', 'true');
        card.appendChild(glare);
      }
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        const px = (e.clientX - rect.left) / Math.max(1, rect.width);
        const py = (e.clientY - rect.top) / Math.max(1, rect.height);
        const rx = (0.5 - py) * 12;
        const ry = (px - 0.5) * 14;
        card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(8px)`;
        card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
      card.addEventListener('pointerleave', () => {
        card.style.transform = '';
      });
    });
  }

  /* ─── 2. PERSPECTIVE TUNNEL + KINETIC TEXT SCROLL ANIMATION ─── */
  function initScrollMotion() {
    const tunnels = Array.from(document.querySelectorAll('[data-urdfw-tunnel]'));
    const textLines = Array.from(document.querySelectorAll('[data-urdfw-scroll-text]'));
    if (!tunnels.length && !textLines.length) return;

    let raf = null;
    let ambientPhase = 0;

    function updateTunnels(extraPhase) {
      const vh = global.innerHeight || 800;
      tunnels.forEach((sec) => {
        const rect = sec.getBoundingClientRect();
        if (rect.bottom < -120 || rect.top > vh + 120) return;
        const prog = Math.max(0, Math.min(1, (vh - rect.top) / Math.max(1, vh + rect.height)));
        const rings = sec.querySelectorAll('.urdfw-tunnel-ring');
        const total = rings.length || 1;
        rings.forEach((r, idx) => {
          const phase = ((idx / total) + prog * 1.4 + extraPhase) % 1;
          const scale = 0.2 + phase * 1.24;
          const op = Math.sin(phase * Math.PI) * 0.72;
          r.style.setProperty('--ring-scale', scale.toFixed(3));
          r.style.setProperty('--ring-op', op.toFixed(3));
        });
      });
    }

    function tickScroll() {
      raf = null;
      const vh = global.innerHeight || 800;
      updateTunnels(ambientPhase);

      if (!reduceMotion) {
        textLines.forEach((el) => {
          const rect = el.getBoundingClientRect();
          const prog = (vh - rect.top) / Math.max(1, vh + rect.height);
          const dir = Number(el.dataset.urdfwScrollText) || 1;
          const shift = (prog - 0.5) * 145 * dir;
          el.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0)`;
        });
      }
    }

    function onScroll() {
      if (!raf) raf = requestAnimationFrame(tickScroll);
    }

    global.addEventListener('scroll', onScroll, { passive: true });
    global.addEventListener('resize', onScroll, { passive: true });
    tickScroll();

    // Gentle continuous breathing depth flow for visible perspective tunnels
    if (!reduceMotion && tunnels.length) {
      function ambientLoop() {
        ambientPhase = (ambientPhase + 0.0014) % 1;
        updateTunnels(ambientPhase);
        requestAnimationFrame(ambientLoop);
      }
      requestAnimationFrame(ambientLoop);
    }
  }

  /* ─── 3. ANIMATED 3D WARP CAROUSEL (Featured DFW Churches Coverflow) ─── */
  function initWarpCarousels() {
    const tracks = Array.from(document.querySelectorAll('#urdfw-warp-track, [data-urdfw-warp-track]'));
    if (!tracks.length) return;

    let sharedPool = null;
    async function getPool() {
      if (sharedPool) return sharedPool;
      let featured = [];
      try {
        const res = await fetch('/api/listings/featured?limit=9');
        const data = await res.json();
        if (data && Array.isArray(data.listings)) featured = data.listings;
      } catch { /* fallback below */ }

      // Ensure at least 5 cards so the 3D curved coverflow warp always has deep left/right wings
      if (featured.length < 5) {
        try {
          const res = await fetch('data/churches.json');
          const all = await res.json();
          if (Array.isArray(all)) {
            const seen = new Set(featured.map((c) => c.slug || c.name));
            for (const c of all) {
              const k = c.slug || c.name;
              if (!seen.has(k)) {
                featured.push(c);
                seen.add(k);
              }
              if (featured.length >= 7) break;
            }
          }
        } catch { /* silent */ }
      }
      sharedPool = featured.slice(0, 9);
      return sharedPool;
    }

    tracks.forEach((track) => {
      if (track.dataset.warpBound === '1') return;
      track.dataset.warpBound = '1';
      const section = track.closest('section') || document;
      const prevBtn = section.querySelector('#urdfw-warp-prev, [data-warp-prev]');
      const nextBtn = section.querySelector('#urdfw-warp-next, [data-warp-next]');

      let progressWrap = section.querySelector('.urdfw-warp-progress');
      if (!progressWrap) {
        progressWrap = document.createElement('div');
        progressWrap.className = 'urdfw-warp-progress';
        progressWrap.innerHTML = '<div class="urdfw-warp-progress-fill"></div>';
        track.parentNode?.appendChild(progressWrap);
      }
      const progressFill = progressWrap.querySelector('.urdfw-warp-progress-fill');

      let dotsWrap = section.querySelector('.urdfw-warp-dots');
      if (!dotsWrap) {
        dotsWrap = document.createElement('div');
        dotsWrap.className = 'urdfw-warp-dots';
        track.parentNode?.appendChild(dotsWrap);
      }

      let pool = [];
      let cardEls = [];
      let activeIdx = 0;
      let paused = false;
      let dragDeltaX = 0;
      let dragStartX = 0;
      let dragging = false;
      let elapsed = 0;
      const INTERVAL_MS = 3800;

      function circularDelta(idx, center, len) {
        let d = (idx - center) % len;
        if (d > len / 2) d -= len;
        if (d < -len / 2) d += len;
        return d;
      }

      function layoutCards(extraShiftPx = 0) {
        const len = cardEls.length;
        if (!len) return;
        const isNarrow = (track.clientWidth || global.innerWidth) < 760;
        const stepX = isNarrow ? Math.min(255, (track.clientWidth || 360) * 0.72) : 290;

        cardEls.forEach((el, idx) => {
          const d = circularDelta(idx, activeIdx, len);
          const absD = Math.abs(d);
          const dragShift = extraShiftPx * 0.45;

          let tx = d * stepX + dragShift;
          let tz = 0;
          let ry = 0;
          let sc = 1;
          let op = 1;
          let zIdx = 10;

          if (absD === 0) {
            tz = 90;
            ry = -extraShiftPx * 0.04;
            sc = 1.04;
            op = 1;
            zIdx = 30;
          } else if (absD === 1) {
            tx = d * (isNarrow ? stepX * 0.88 : 285) + dragShift;
            tz = -40;
            ry = -d * 27;
            sc = 0.87;
            op = isNarrow ? 0.45 : 0.9;
            zIdx = 20;
          } else if (absD === 2) {
            tx = d * (isNarrow ? stepX * 1.45 : 495) + dragShift;
            tz = -155;
            ry = -d * 44;
            sc = 0.72;
            op = isNarrow ? 0 : 0.46;
            zIdx = 10;
          } else {
            tx = Math.sign(d) * 620;
            tz = -260;
            ry = -Math.sign(d) * 58;
            sc = 0.56;
            op = 0;
            zIdx = 1;
          }

          el.style.transform = `translate3d(calc(-50% + ${tx.toFixed(1)}px), -50%, ${tz}px) rotateY(${ry.toFixed(1)}deg) scale(${sc})`;
          el.style.opacity = String(op);
          el.style.zIndex = String(zIdx);
          el.style.pointerEvents = op > 0.15 ? 'auto' : 'none';
          el.classList.toggle('is-center', absD === 0);
          el.classList.toggle('is-side', absD === 1);
          el.classList.toggle('is-far', absD >= 2);
          el.dataset.slot = String(d);
        });

        dotsWrap.querySelectorAll('.urdfw-warp-dot').forEach((dot, idx) => {
          dot.classList.toggle('active', idx === activeIdx);
        });
      }

      function goTo(nextIdx) {
        if (!pool.length) return;
        activeIdx = ((nextIdx % pool.length) + pool.length) % pool.length;
        elapsed = 0;
        if (progressFill) progressFill.style.width = '0%';
        layoutCards(0);
      }

      function mount(list) {
        pool = list;
        track.innerHTML = '';
        cardEls = pool.map((ch, idx) => {
          const href = ch.slug ? 'churches/' + encodeURIComponent(ch.slug) + '.html' : 'directory.html';
          const img = esc(ch.image || 'images/10.jpg');
          const a = document.createElement('a');
          a.href = href;
          a.setAttribute('data-urdfw-preview', href);
          a.className = 'urdfw-warp-card bg-white border-2 border-amber-200/90 rounded-3xl overflow-hidden flex flex-col shadow-lg';
          a.innerHTML =
            `<div class="relative h-44 bg-slate-100 shrink-0">`
            + `<img src="${img}" alt="${esc(ch.name)}" width="355" height="176" class="w-full h-full object-cover" loading="lazy" decoding="async">`
            + `<span class="absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500 text-white shadow"><i class="fa-solid fa-crown mr-1" aria-hidden="true"></i>Featured</span>`
            + `</div>`
            + `<div class="p-5 flex-1 flex flex-col">`
            + `<div class="font-bold text-base text-slate-900 line-clamp-1">${esc(ch.name)}</div>`
            + `<div class="text-xs text-[#0369a1] font-semibold mt-0.5">${esc(ch.area || 'DFW')} · ${esc(ch.category || 'Church')}</div>`
            + `<p class="text-xs text-slate-600 mt-2 line-clamp-2 flex-1">${esc(ch.description || '')}</p>`
            + `<div class="text-xs font-semibold text-[#0369a1] mt-3 flex items-center justify-between"><span>Explore Church Profile →</span><span class="text-[10px] text-amber-600 font-bold uppercase">Featured</span></div>`
            + `</div>`;

          // Clicking a flanking card smoothly warps it into the center spotlight first!
          a.addEventListener('click', (e) => {
            if (Math.abs(dragDeltaX) > 12) {
              e.preventDefault();
              return;
            }
            if (idx !== activeIdx) {
              e.preventDefault();
              goTo(idx);
            }
          });
          track.appendChild(a);
          return a;
        });

        dotsWrap.innerHTML = pool.map((_, idx) =>
          `<button type="button" class="urdfw-warp-dot${idx === activeIdx ? ' active' : ''}" data-dot="${idx}" aria-label="Show featured church ${idx + 1}"></button>`
        ).join('');
        dotsWrap.querySelectorAll('.urdfw-warp-dot').forEach((dot) => {
          dot.addEventListener('click', () => goTo(Number(dot.dataset.dot) || 0));
        });

        layoutCards(0);
      }

      prevBtn?.addEventListener('click', () => goTo(activeIdx - 1));
      nextBtn?.addEventListener('click', () => goTo(activeIdx + 1));

      // Pause auto-warp while hovering, interacting, or keyboard-focused (WCAG 2.2 AA auto-rotation-controls)
      track.addEventListener('pointerenter', () => { paused = true; });
      track.addEventListener('pointerleave', () => { if (!dragging) paused = false; });
      section.addEventListener('focusin', () => { paused = true; });
      section.addEventListener('focusout', () => { if (!dragging) paused = false; });
      section.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(activeIdx - 1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(activeIdx + 1); }
      });

      // Interactive drag / touch swipe with real-time 3D warp bend
      track.addEventListener('pointerdown', (e) => {
        dragging = true;
        paused = true;
        dragStartX = e.clientX;
        dragDeltaX = 0;
      });
      global.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        dragDeltaX = Math.max(-180, Math.min(180, e.clientX - dragStartX));
        layoutCards(dragDeltaX);
      });
      global.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        paused = false;
        if (dragDeltaX < -45) goTo(activeIdx + 1);
        else if (dragDeltaX > 45) goTo(activeIdx - 1);
        else layoutCards(0);
        setTimeout(() => { dragDeltaX = 0; }, 50);
      });

      global.addEventListener('resize', () => layoutCards(0));

      getPool().then((list) => {
        if (list.length) mount(list);
      });

      // Smooth continuous auto-rotation + live progress bar
      if (!reduceMotion) {
        let lastTs = performance.now();
        function autoLoop(now) {
          requestAnimationFrame(autoLoop);
          const dt = Math.min(80, now - lastTs);
          lastTs = now;
          if (!pool.length || pool.length < 2 || paused) return;
          elapsed += dt;
          if (progressFill) {
            progressFill.style.width = Math.min(100, (elapsed / INTERVAL_MS) * 100).toFixed(1) + '%';
          }
          if (elapsed >= INTERVAL_MS) {
            goTo(activeIdx + 1);
          }
        }
        requestAnimationFrame(autoLoop);
      }
    });
  }

  /* ─── 4. INTERACTIVE GLOBAL / DFW CONNECTED FAITH NETWORK GLOBE ─── */
  function initNetworkGlobes() {
    document.querySelectorAll('canvas[data-urdfw-network-globe]').forEach((canvas) => {
      if (canvas.dataset.globeBound === '1') return;
      canvas.dataset.globeBound = '1';
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let rotY = 0.65;
      let dragging = false;
      let lastX = 0;
      let hoverPos = null;

      const nodes = [
        { name: 'Dallas–Fort Worth Hub', lat: 0.57, lng: -1.69, hub: true },
        { name: 'Arlington', lat: 0.56, lng: -1.70, hub: false },
        { name: 'Plano & Frisco', lat: 0.58, lng: -1.68, hub: false },
        { name: 'Houston', lat: 0.52, lng: -1.66, hub: false },
        { name: 'Austin', lat: 0.53, lng: -1.71, hub: false },
        { name: 'New York', lat: 0.71, lng: -1.29, hub: false },
        { name: 'London', lat: 0.90, lng: -0.002, hub: false },
        { name: 'São Paulo', lat: -0.41, lng: -0.81, hub: false },
        { name: 'Lagos', lat: 0.11, lng: 0.06, hub: false },
        { name: 'Seoul', lat: 0.65, lng: 2.21, hub: false },
        { name: 'Sydney', lat: -0.59, lng: 2.64, hub: false },
      ];

      const dots = [];
      for (let i = 0; i < 180; i++) {
        const phi = Math.acos(1 - 2 * ((i + 0.5) / 180));
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        dots.push({
          x: Math.sin(phi) * Math.cos(theta),
          y: Math.cos(phi),
          z: Math.sin(phi) * Math.sin(theta),
        });
      }

      function resize() {
        const dpr = Math.min(global.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, canvas.clientWidth) * dpr;
        canvas.height = Math.max(1, canvas.clientHeight) * dpr;
      }
      resize();
      global.addEventListener('resize', resize);

      canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; });
      canvas.addEventListener('pointermove', (e) => {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(global.devicePixelRatio || 1, 2);
        hoverPos = { x: (e.clientX - rect.left) * dpr, y: (e.clientY - rect.top) * dpr };
      });
      canvas.addEventListener('pointerleave', () => { hoverPos = null; });
      global.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        rotY += (e.clientX - lastX) * 0.007;
        lastX = e.clientX;
      });
      global.addEventListener('pointerup', () => { dragging = false; });

      function latLngTo3D(lat, lng) {
        return {
          x: Math.cos(lat) * Math.cos(lng),
          y: Math.sin(lat),
          z: Math.cos(lat) * Math.sin(lng),
        };
      }

      function project(p, cx, cy, R) {
        const cos = Math.cos(rotY);
        const sin = Math.sin(rotY);
        const rx = p.x * cos - p.z * sin;
        const rz = p.x * sin + p.z * cos;
        const tilt = 0.28;
        const ry = p.y * Math.cos(tilt) - rz * Math.sin(tilt);
        const tz = p.y * Math.sin(tilt) + rz * Math.cos(tilt);
        return { sx: cx + rx * R, sy: cy - ry * R, z: tz };
      }

      let t = 0;
      function draw() {
        const w = canvas.width;
        const h = canvas.height;
        const cx = w / 2;
        const cy = h / 2;
        const R = Math.min(w, h) * 0.39;
        ctx.clearRect(0, 0, w, h);

        // Outer atmospheric halo
        const halo = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R * 1.24);
        halo.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
        halo.addColorStop(0.6, 'rgba(14, 165, 233, 0.08)');
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, R * 1.24, 0, Math.PI * 2);
        ctx.fill();

        // Globe rim & faint meridian ellipse
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, R, R * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Sphere constellation dots
        dots.forEach((d) => {
          const pr = project(d, cx, cy, R);
          if (pr.z < -0.15) return;
          const alpha = 0.14 + Math.max(0, pr.z) * 0.56;
          ctx.fillStyle = `rgba(125, 211, 252, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pr.sx, pr.sy, 1.4 + Math.max(0, pr.z) * 1.2, 0, Math.PI * 2);
          ctx.fill();
        });

        // Hub & sweeping arcs
        const hub3 = latLngTo3D(nodes[0].lat, nodes[0].lng);
        const hubP = project(hub3, cx, cy, R);
        let hoveredNode = null;

        nodes.slice(1).forEach((n, idx) => {
          const n3 = latLngTo3D(n.lat, n.lng);
          const nP = project(n3, cx, cy, R);
          if (hubP.z > -0.25 && nP.z > -0.25) {
            const mx = (hubP.sx + nP.sx) / 2;
            const my = (hubP.sy + nP.sy) / 2 - R * 0.26;
            ctx.strokeStyle = idx < 4 ? 'rgba(251, 191, 36, 0.48)' : 'rgba(56, 189, 248, 0.34)';
            ctx.lineWidth = idx < 4 ? 1.8 : 1.2;
            ctx.beginPath();
            ctx.moveTo(hubP.sx, hubP.sy);
            ctx.quadraticCurveTo(mx, my, nP.sx, nP.sy);
            ctx.stroke();

            const u = (t * 0.35 + idx * 0.14) % 1;
            const px = (1 - u) * (1 - u) * hubP.sx + 2 * (1 - u) * u * mx + u * u * nP.sx;
            const py = (1 - u) * (1 - u) * hubP.sy + 2 * (1 - u) * u * my + u * u * nP.sy;
            ctx.fillStyle = idx < 4 ? '#fde68a' : '#7dd3fc';
            ctx.beginPath();
            ctx.arc(px, py, 2.8, 0, Math.PI * 2);
            ctx.fill();
          }
          if (nP.z > -0.1) {
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(nP.sx, nP.sy, 3.2, 0, Math.PI * 2);
            ctx.fill();
            if (hoverPos && Math.hypot(hoverPos.x - nP.sx, hoverPos.y - nP.sy) < 22) {
              hoveredNode = { name: n.name, x: nP.sx, y: nP.sy };
            }
          }
        });

        // Glowing DFW Hub Node
        if (hubP.z > -0.2) {
          const pulseR = 6 + Math.sin(t * 3.5) * 3;
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.68)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(hubP.sx, hubP.sy, pulseR * 1.6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(hubP.sx, hubP.sy, 5.2, 0, Math.PI * 2);
          ctx.fill();
          if (hoverPos && Math.hypot(hoverPos.x - hubP.sx, hoverPos.y - hubP.sy) < 26) {
            hoveredNode = { name: nodes[0].name, x: hubP.sx, y: hubP.sy };
          }
        }

        // Crisp tooltip badge when hovering a node on the globe
        if (hoveredNode) {
          const dpr = Math.min(global.devicePixelRatio || 1, 2);
          ctx.font = `600 ${11 * dpr}px system-ui, -apple-system, sans-serif`;
          const tw = ctx.measureText(hoveredNode.name).width + 16 * dpr;
          const th = 22 * dpr;
          const bx = Math.min(w - tw - 8, Math.max(8, hoveredNode.x - tw / 2));
          const by = Math.max(8, hoveredNode.y - th - 10 * dpr);
          ctx.fillStyle = 'rgba(5, 22, 46, 0.92)';
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
          ctx.lineWidth = 1 * dpr;
          ctx.beginPath();
          ctx.roundRect?.(bx, by, tw, th, 8 * dpr) || ctx.rect(bx, by, tw, th);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(hoveredNode.name, bx + 8 * dpr, by + 15 * dpr);
        }

        if (!dragging && !reduceMotion) rotY += 0.0045;
        t += 0.016;
        requestAnimationFrame(draw);
      }
      draw();
    });
  }

  /* ─── 5. LIVE INTERACTIVE LINK PREVIEW POPOVER (/api/platform/link-preview) ─── */
  function initLinkPreviews() {
    if (global.matchMedia?.('(pointer: coarse)')?.matches) return;
    let card = document.getElementById('urdfw-link-preview-card');
    if (!card) {
      card = document.createElement('div');
      card.id = 'urdfw-link-preview-card';
      card.setAttribute('aria-hidden', 'true');
      document.body.appendChild(card);
    }

    const PREVIEWABLE_PAGES = /^(?:\/?)(directory|events|features|pricing|about|training|contact|register|blog|member-dashboard)\.html(?:\?.*)?$/i;
    const cache = new Map();
    let timer = null;
    let activeLink = null;

    function isPreviewEligible(link) {
      if (!link) return false;
      if (link.hasAttribute('data-urdfw-preview')) return true;
      const href = link.getAttribute('href') || '';
      if (/^(?:\/?)(churches|blog)\//i.test(href)) return true;
      // Also preview rich content/CTA links to core pages (skip compact top nav bar links to keep nav clean)
      if (!link.closest('nav') && PREVIEWABLE_PAGES.test(href)) return true;
      return false;
    }

    function positionCard(x, y) {
      const pad = 16;
      const vw = global.innerWidth;
      const vh = global.innerHeight;
      const left = Math.min(vw - 316, Math.max(pad, x + 16));
      const top = y + 200 > vh ? Math.max(pad, y - 210) : y + 18;
      card.style.left = left + 'px';
      card.style.top = top + 'px';
    }

    function hide() {
      clearTimeout(timer);
      activeLink = null;
      card.classList.remove('is-visible');
    }

    async function showFor(link, x, y) {
      const href = link.getAttribute('data-urdfw-preview') || link.getAttribute('href') || '';
      if (!href || /^https?:\/\//i.test(href) || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
      let data = cache.get(href);
      if (!data) {
        try {
          const res = await fetch('/api/platform/link-preview?href=' + encodeURIComponent(href));
          if (!res.ok) return;
          data = await res.json();
          if (data?.ok) cache.set(href, data);
        } catch {
          return;
        }
      }
      if (!data?.ok || activeLink !== link) return;
      card.innerHTML =
        `<div style="position:relative;height:112px;background:#071a33">`
        + `<img src="${esc(data.image || 'images/10.jpg')}" alt="" style="width:100%;height:100%;object-fit:cover;opacity:0.9">`
        + `<span style="position:absolute;top:8px;left:8px;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;background:rgba(3,105,161,0.9);color:#fff">${esc(data.badge || 'Upper Room DFW')}</span>`
        + `</div>`
        + `<div style="padding:10px 12px">`
        + `<div style="font-weight:700;font-size:13px;line-height:1.25;color:#fff">${esc(data.title)}</div>`
        + `<div style="font-size:11px;color:#7dd3fc;margin-top:2px">${esc(data.subtitle || '')}</div>`
        + `<div style="font-size:11px;color:#cbd5e1;margin-top:5px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(data.description || '')}</div>`
        + `</div>`;
      positionCard(x, y);
      card.classList.add('is-visible');
    }

    document.addEventListener('pointerover', (e) => {
      const link = e.target.closest('a[href], a[data-urdfw-preview]');
      if (!link || link === activeLink || !isPreviewEligible(link)) return;
      activeLink = link;
      clearTimeout(timer);
      const x = e.clientX;
      const y = e.clientY;
      timer = setTimeout(() => showFor(link, x, y), 240);
    });

    document.addEventListener('pointermove', (e) => {
      if (activeLink && card.classList.contains('is-visible')) {
        positionCard(e.clientX, e.clientY);
      }
    });

    document.addEventListener('pointerout', (e) => {
      if (activeLink && !e.relatedTarget?.closest?.('a[href], a[data-urdfw-preview]')) {
        hide();
      }
    });
    global.addEventListener('scroll', hide, { passive: true });
  }

  /* ─── 6. AUTOMATIC IMAGE & IFRAME LAZY-LOADING + ASYNC DECODING ─── */
  function enhanceLazyLoading() {
    document.querySelectorAll('img').forEach((img, idx) => {
      if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
      if (!img.hasAttribute('loading') && idx > 2) img.setAttribute('loading', 'lazy');
    });
    document.querySelectorAll('iframe').forEach((fr) => {
      if (!fr.hasAttribute('loading')) fr.setAttribute('loading', 'lazy');
    });
  }

  /* ─── 7. INTERACTIVE HALFTONE WORDMARK CANVAS FOOTER ─── */
  function initHalftoneFooters() {
    document.querySelectorAll('.urdfw-halftone-footer-banner').forEach((banner) => {
      if (banner.dataset.halftoneBound === '1') return;
      banner.dataset.halftoneBound = '1';

      const wordEl = banner.querySelector('.urdfw-halftone-footer-word');
      const label = (wordEl?.textContent || 'UPPER ROOM DFW').trim();
      const canvas = document.createElement('canvas');
      canvas.className = 'urdfw-halftone-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      banner.insertBefore(canvas, banner.firstChild);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let dots = [];
      let cw = 0;
      let ch = 0;
      let dpr = 1;
      let pointer = null;
      let inView = false;
      let reveal = 1;

      function buildMatrix() {
        dpr = Math.min(global.devicePixelRatio || 1, 2);
        cw = Math.max(300, banner.clientWidth || 960);
        ch = Math.max(115, banner.clientHeight || 160);
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);

        const off = document.createElement('canvas');
        off.width = cw;
        off.height = ch;
        const octx = off.getContext('2d');
        if (!octx) return;

        // Auto-fit bold uppercase typography cleanly edge-to-edge
        let fontSize = Math.min(ch * 0.78, cw * 0.125);
        octx.font = `900 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        const measured = octx.measureText(label).width || 1;
        if (measured > cw * 0.90) {
          fontSize = fontSize * ((cw * 0.90) / measured);
        }
        octx.clearRect(0, 0, cw, ch);
        octx.font = `900 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillStyle = '#ffffff';
        octx.fillText(label, cw / 2, ch / 2 + fontSize * 0.04);

        const imgData = octx.getImageData(0, 0, cw, ch).data;
        const step = cw < 560 ? 6 : 7;
        dots = [];
        for (let y = Math.floor(step / 2); y < ch; y += step) {
          for (let x = Math.floor(step / 2); x < cw; x += step) {
            const idx = (y * cw + x) * 4;
            const alpha = imgData[idx + 3] / 255;
            if (alpha > 0.14) {
              dots.push({
                x,
                y,
                nx: x / cw,
                baseR: (step * 0.43) * (0.45 + alpha * 0.62),
                alpha,
              });
            }
          }
        }
        banner.classList.add('is-canvas-ready');
      }

      buildMatrix();
      let resizeT = null;
      global.addEventListener('resize', () => {
        clearTimeout(resizeT);
        resizeT = setTimeout(buildMatrix, 140);
      });

      banner.addEventListener('pointermove', (e) => {
        const rect = banner.getBoundingClientRect();
        pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      });
      banner.addEventListener('pointerleave', () => { pointer = null; });
      banner.addEventListener('click', () => {
        global.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
      banner.title = 'Upper Room DFW — Click to scroll back to top';

      if ('IntersectionObserver' in global) {
        const io = new IntersectionObserver((entries) => {
          entries.forEach((entry) => { inView = entry.isIntersecting; });
        }, { threshold: 0.05 });
        io.observe(banner);
      } else {
        inView = true;
      }

      let t = 0;
      function render() {
        requestAnimationFrame(render);
        if (!inView && reveal >= 1) return;

        if (inView && reveal < 1) {
          reveal = Math.min(1, reveal + 0.035);
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cw, ch);

        // Subtle ambient horizontal wave sweep across the halftone wordmark
        const sweepX = ((t * 0.22) % 1.6) - 0.3;

        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          const dotReveal = Math.max(0, Math.min(1, (reveal * 1.45) - d.nx * 0.45));
          if (dotReveal <= 0.01) continue;

          let boost = 0;
          if (pointer) {
            const dist = Math.hypot(d.x - pointer.x, d.y - pointer.y);
            if (dist < 115) {
              boost = Math.pow(1 - dist / 115, 1.6);
            }
          }

          const waveDist = Math.abs(d.nx - sweepX);
          const wave = (!reduceMotion && waveDist < 0.14) ? (1 - waveDist / 0.14) * 0.45 : 0;

          const r = d.baseR * dotReveal * (1 + boost * 0.62 + wave * 0.25);
          if (boost > 0.25) {
            ctx.fillStyle = `rgba(251, 191, 36, ${(0.78 + boost * 0.22).toFixed(2)})`;
          } else if (wave > 0.15) {
            ctx.fillStyle = `rgba(224, 242, 254, ${(0.82 + wave * 0.18).toFixed(2)})`;
          } else {
            const op = (0.64 + d.alpha * 0.34) * dotReveal;
            ctx.fillStyle = `rgba(125, 211, 252, ${op.toFixed(2)})`;
          }

          ctx.beginPath();
          ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
          ctx.fill();
        }

        if (!reduceMotion) t += 0.016;
      }
      render();
    });
  }

  /* ─── 8. FOOTER EMAIL ALERTS FORM & BACK-TO-TOP CONTROLS ─── */
  function initFooterControls() {
    document.querySelectorAll('[data-urdfw-back-to-top]').forEach((btn) => {
      if (btn.dataset.bttBound === '1') return;
      btn.dataset.bttBound = '1';
      btn.addEventListener('click', () => {
        global.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });

    document.querySelectorAll('form[data-urdfw-footer-subscribe]').forEach((form) => {
      if (form.dataset.subBound === '1') return;
      form.dataset.subBound = '1';
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = form.querySelector('input[type="email"]');
        const btn = form.querySelector('button[type="submit"]');
        const status = form.querySelector('[data-sub-status]');
        const email = (input?.value || '').trim();
        if (!email) return;

        const origText = btn ? btn.innerHTML : 'Subscribe';
        if (btn) { btn.disabled = true; btn.textContent = 'Joining…'; }
        if (status) { status.textContent = ''; status.className = 'text-[11px] mt-2'; }

        try {
          const res = await fetch('/api/integrations/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.ok === false) {
            throw new Error(data.error || 'Could not subscribe right now.');
          }
          if (status) {
            status.textContent = 'Subscribed! You will receive DFW church & event updates.';
            status.className = 'text-[11px] mt-2 text-emerald-400 font-medium';
          }
          if (input) input.value = '';
          global.showToast?.('Subscribed to Upper Room DFW alerts!');
        } catch (err) {
          if (status) {
            status.textContent = err.message || 'Please enter a valid email address.';
            status.className = 'text-[11px] mt-2 text-amber-300';
          }
        } finally {
          if (btn) { btn.disabled = false; btn.innerHTML = origText; }
        }
      });
    });
  }

  function initFooterSocialLinks() {
    const footers = document.querySelectorAll('.urdfw-footer-shell');
    if (!footers.length) return;
    fetch('/api/platform/social', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = data?.connected || [];
        if (!list.length) return;
        footers.forEach((footer) => {
          const brandCol = footer.querySelector('.lg\\:col-span-4');
          if (!brandCol || brandCol.querySelector('[data-urdfw-footer-socials]')) return;
          const wrap = document.createElement('div');
          wrap.setAttribute('data-urdfw-footer-socials', '1');
          wrap.setAttribute('aria-label', 'Upper Room DFW Social Media Profiles');
          wrap.className = 'flex flex-wrap items-center gap-2 pt-1';
          list.forEach((item) => {
            const a = document.createElement('a');
            a.href = item.url;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.setAttribute('aria-label', `Upper Room DFW on ${item.label}`);
            a.title = item.label;
            a.className = 'inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-800/90 border border-slate-700 text-slate-200 hover:bg-sky-600 hover:border-sky-400 hover:text-white transition-colors';
            const icon = document.createElement('i');
            icon.className = item.icon + ' text-sm';
            icon.setAttribute('aria-hidden', 'true');
            a.appendChild(icon);
            wrap.appendChild(a);
          });
          brandCol.appendChild(wrap);
        });
      })
      .catch(() => {});
  }

  function bootAll() {
    enhanceLazyLoading();
    initTiltCards();
    initScrollMotion();
    initWarpCarousels();
    initNetworkGlobes();
    initLinkPreviews();
    initHalftoneFooters();
    initFooterControls();
    initFooterSocialLinks();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootAll);
  } else {
    bootAll();
  }
})(window);
