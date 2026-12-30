/**
 * Upper Room DFW — Photorealistic Animated 3D Downtown DFW Diorama Hero
 *
 * Interactive WebGL/Three.js architectural diorama of Downtown Dallas–Fort Worth:
 *  - Procedural nighttime DFW street-map & Klyde Warren Park surface texture
 *  - Sculpted DFW landmarks: Reunion Tower (twinkling LED dome), Bank of America Plaza
 *    (emerald perimeter light tubes + FAA beacon), Omni Dallas Hotel (color-shifting LED facade),
 *    Fountain Place, Renaissance Tower, Margaret Hunt Hill Bridge & Fort Worth Sundance Square
 *  - Living city animations: two-way highway headlights & taillights, DFW flight corridor aircraft
 *    with blinking nav lights, shimmering Trinity River, rising worship-light motes, sweeping
 *    holographic connection arcs, expanding spatial radar & floating starlight particles
 *  - Interactive 3D churches hydrated from /api/listings with hover lift, click-to-fly inspector,
 *    live AI search bar, and quick DFW city jump pills
 */
(function (global) {
  const AREA_ZONES = {
    'Dallas':     { x: 0.8,  z: -0.2, spreadX: 3.8, spreadZ: 2.8, label: 'Downtown Dallas' },
    'Fort Worth': { x: -8.6, z: 0.8,  spreadX: 2.8, spreadZ: 2.8, label: 'Fort Worth' },
    'Arlington':  { x: -4.2, z: 2.3,  spreadX: 2.4, spreadZ: 2.0, label: 'Arlington' },
    'Irving':     { x: -3.2, z: -2.2, spreadX: 2.0, spreadZ: 1.6, label: 'Irving' },
    'Plano':      { x: 5.4,  z: -4.4, spreadX: 2.4, spreadZ: 1.6, label: 'Plano' },
    'Frisco':     { x: 1.8,  z: -5.4, spreadX: 2.2, spreadZ: 1.4, label: 'Frisco' },
    'Garland':    { x: 7.4,  z: -1.1, spreadX: 2.0, spreadZ: 1.8, label: 'Garland' },
    'Mesquite':   { x: 7.6,  z: 2.4,  spreadX: 2.0, spreadZ: 1.8, label: 'Mesquite' },
    'Richardson': { x: 4.4,  z: -2.5, spreadX: 1.6, spreadZ: 1.4, label: 'Richardson' },
    'Carrollton': { x: -0.8, z: -4.8, spreadX: 1.8, spreadZ: 1.4, label: 'Carrollton' },
  };

  const CAMERA_PRESETS = {
    overview: { theta: 0.52, phi: 1.04, radius: 26.2, tx: 1.2, ty: 1.1, tz: 0.0 },
    downtown: { theta: 0.34, phi: 1.16, radius: 12.6, tx: 1.4, ty: 2.2, tz: -0.2 },
    top:      { theta: 0.02, phi: 0.24, radius: 25.0, tx: 0.0, ty: 0.0, tz: 0.0 },
    street:   { theta: -0.42, phi: 1.30, radius: 10.6, tx: -1.6, ty: 1.5, tz: 1.4 },
    flight:   { theta: 0.85, phi: 1.10, radius: 17.4, tx: 0.5, ty: 1.6, tz: 0.0 },
  };

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hashNum(str) {
    let h = 2166136261;
    const s = String(str || 'church');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 10000;
  }

  async function loadLiveChurches() {
    let list = [];
    try {
      const res = await fetch('/api/listings');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length) list = data;
      }
    } catch { /* fallback to static JSON */ }

    if (!list.length) {
      try {
        const res = await fetch('data/churches.json');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) list = data;
        }
      } catch { /* fallback below */ }
    }

    if (!list.length) {
      list = [
        { id: '1', slug: 'the-grove-community-church', name: 'The Grove Community Church', area: 'Arlington', category: 'Church', featured: true, times: 'Sundays 9am & 11am', description: 'Vibrant multi-generational church in Arlington.' },
        { id: '2', slug: 'the-sanctuary-worship-center', name: 'The Sanctuary Worship Center', area: 'Dallas', category: 'Church', featured: true, times: 'Sundays 10am', description: 'Historic Dallas congregation known for worship and prayer.' },
        { id: '3', slug: 'grace-community-church-plano', name: 'Grace Community Church Plano', area: 'Plano', category: 'Church', featured: true, times: 'Sundays 9:30am & 11am', description: 'Contemporary biblical teaching and young adult ministries in Plano.' },
        { id: '4', slug: 'grace-city-church', name: 'Grace City Church', area: 'Frisco', category: 'Church', featured: true, times: 'Sundays 10am', description: 'Spirit-filled next-gen church in Frisco.' },
        { id: '5', slug: 'covenant-church-dallas', name: 'Covenant Church Dallas', area: 'Dallas', category: 'Church', featured: false, times: 'Sundays 9am & 11am', description: 'Multi-campus Dallas congregation with extensive outreach.' },
        { id: '6', slug: 'new-life-fellowship-irving', name: 'New Life Fellowship Irving', area: 'Irving', category: 'Church', featured: false, times: 'Sundays 10:30am', description: 'Bilingual English/Spanish church for diverse DFW families.' },
      ];
    }

    const featured = list.filter((c) => c.featured || c.sticky || c.level === 'premium');
    const rest = list.filter((c) => !(c.featured || c.sticky || c.level === 'premium'));
    const chosen = [];
    const seen = new Set();
    const areaCounts = {};

    const addChurch = (c) => {
      const key = c.slug || c.id || c.name;
      if (seen.has(key) || chosen.length >= 24) return;
      const area = AREA_ZONES[c.area] ? c.area : 'Dallas';
      if ((areaCounts[area] || 0) >= 4 && chosen.length > 12) return;
      seen.add(key);
      areaCounts[area] = (areaCounts[area] || 0) + 1;
      chosen.push(c);
    };

    featured.forEach(addChurch);
    Object.keys(AREA_ZONES).forEach((areaName) => {
      const match = rest.find((c) => c.area === areaName && !seen.has(c.slug || c.id || c.name));
      if (match) addChurch(match);
    });
    rest.forEach(addChurch);
    return chosen;
  }

  /* Procedural realistic nighttime DFW city street grid + Klyde Warren Park texture */
  function makeCityGroundTexture() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 660;
    const ctx = c.getContext('2d');

    // Deep midnight sapphire asphalt base
    const grad = ctx.createRadialGradient(540, 310, 40, 520, 330, 560);
    grad.addColorStop(0, '#102847');
    grad.addColorStop(0.55, '#0a1c34');
    grad.addColorStop(1, '#061325');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 660);

    // Fine city blocks & street avenues
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1.5;
    for (let x = 28; x < 1000; x += 36) {
      ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, 642); ctx.stroke();
    }
    for (let y = 24; y < 640; y += 34) {
      ctx.beginPath(); ctx.moveTo(18, y); ctx.lineTo(1006, y); ctx.stroke();
    }

    // Major illuminated DFW arterial avenues (I-30, I-35E, US-75, Woodall Rodgers)
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
    ctx.lineWidth = 3;
    [[0, 355, 1024, 340], [545, 0, 575, 660], [640, 0, 690, 420], [180, 150, 180, 580]].forEach(([x1, y1, x2, y2]) => {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    });

    // Illuminated urban streetlamp dots at downtown intersections
    for (let x = 440; x <= 740; x += 36) {
      for (let y = 180; y <= 460; y += 34) {
        ctx.fillStyle = Math.random() > 0.35 ? 'rgba(253, 224, 71, 0.42)' : 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Klyde Warren Park emerald green belt (Arts District / Downtown Dallas)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.34)';
    ctx.fillRect(555, 225, 108, 30);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(555, 225, 108, 30);

    // Fort Worth Trinity Park green patch
    ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
    ctx.fillRect(110, 290, 72, 46);

    const tex = new global.THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  /* High-detail realistic glass skyscraper window curtain wall */
  function makeWindowTexture(accentColor) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, '#0d2542');
    bg.addColorStop(0.5, '#081a30');
    bg.addColorStop(1, '#061224');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 512);

    // Horizontal architectural spandrel bands
    for (let y = 6; y < 504; y += 16) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.08)';
      ctx.fillRect(0, y + 10, 256, 3);
      for (let x = 8; x < 248; x += 14) {
        const r = Math.random();
        if (r > 0.32) {
          if (r > 0.88) {
            ctx.fillStyle = accentColor || '#fde68a';
            ctx.globalAlpha = 0.92;
          } else if (r > 0.62) {
            ctx.fillStyle = '#bae6fd';
            ctx.globalAlpha = 0.56;
          } else {
            ctx.fillStyle = '#38bdf8';
            ctx.globalAlpha = 0.28;
          }
          ctx.fillRect(x, y, 9, 8);
        }
      }
    }
    ctx.globalAlpha = 1;
    const tex = new global.THREE.CanvasTexture(c);
    tex.wrapS = global.THREE.RepeatWrapping;
    tex.wrapT = global.THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  function makePlinthPlateTexture() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 96;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, '#071c36');
    grad.addColorStop(0.5, '#0b2b52');
    grad.addColorStop(1, '#071c36');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 96);
    ctx.strokeStyle = 'rgba(56,189,248,0.72)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, 1020, 92);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 29px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('UPPER ROOM DFW', 34, 56);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '500 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('·  AI CHURCH DISCOVERY  ·  DALLAS – FORT WORTH', 332, 55);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('LIVE 3D', 916, 55);

    const tex = new global.THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  function initFallback2D(root, churches, onSelect) {
    const wrap = root.querySelector('#urdfw-3d-canvas-wrap');
    if (!wrap) return;
    const canvas = document.createElement('canvas');
    wrap.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let zoom = 1;
    let angle = 0;

    function resize() {
      canvas.width = wrap.clientWidth * Math.min(window.devicePixelRatio || 1, 2);
      canvas.height = wrap.clientHeight * Math.min(window.devicePixelRatio || 1, 2);
    }
    resize();
    window.addEventListener('resize', resize);

    function draw() {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.58;
      const cy = h * 0.54;
      const sx = Math.min(w, h) * 0.032 * zoom;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, -8 * sx);
      ctx.lineTo(14 * sx, 0);
      ctx.lineTo(0, 8 * sx);
      ctx.lineTo(-14 * sx, 0);
      ctx.closePath();
      ctx.fillStyle = '#0a2240';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56,189,248,0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();

      churches.slice(0, 12).forEach((ch, idx) => {
        const a = (idx / 12) * Math.PI * 2 + angle * 0.1;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 7.5 * sx, Math.sin(a) * 3.8 * sx, ch.featured ? 7 : 5, 0, Math.PI * 2);
        ctx.fillStyle = ch.featured ? '#fbbf24' : '#38bdf8';
        ctx.fill();
      });
      ctx.restore();
      angle += 0.008;
      requestAnimationFrame(draw);
    }
    draw();
    root.querySelector('#urdfw-zoom-in')?.addEventListener('click', () => { zoom = Math.min(1.8, zoom + 0.2); });
    root.querySelector('#urdfw-zoom-out')?.addEventListener('click', () => { zoom = Math.max(0.7, zoom - 0.2); });
    if (churches[0]) onSelect(churches[0]);
  }

  async function initHero3D() {
    const root = document.getElementById('hero-dfw-3d');
    if (!root) return;

    const wrap = root.querySelector('#urdfw-3d-canvas-wrap');
    const labelsLayer = root.querySelector('#urdfw-3d-labels-layer');
    const inspector = root.querySelector('#urdfw-3d-inspector');
    const churches = await loadLiveChurches();

    let selectedChurch = null;
    let hoveredChurchObj = null;
    let activeMode = 'skyline';
    let activeView = 'overview';
    let paused = false;
    let tourTimer = 0;
    let tourIndex = 0;
    let matchedSet = new Set();

    function showInspector(ch, aiSummary) {
      selectedChurch = ch;
      if (!inspector || !ch) return;
      const isFeat = !!(ch.featured || ch.sticky || ch.level === 'premium');
      const href = ch.slug ? 'churches/' + encodeURIComponent(ch.slug) + '.html' : 'directory.html';
      const badge = inspector.querySelector('#urdfw-insp-badge');
      const title = inspector.querySelector('#urdfw-insp-title');
      const meta = inspector.querySelector('#urdfw-insp-meta');
      const desc = inspector.querySelector('#urdfw-insp-desc');
      const link = inspector.querySelector('#urdfw-insp-link');

      if (badge) {
        badge.className = 'urdfw-3d-inspector-badge' + (isFeat ? ' is-featured' : '');
        badge.innerHTML = aiSummary
          ? '<i class="fa-solid fa-wand-magic-sparkles"></i> Upper Room DFW AI Match'
          : (isFeat ? '<i class="fa-solid fa-crown"></i> Featured DFW Church' : '<i class="fa-solid fa-church"></i> Verified DFW Church');
      }
      if (title) title.textContent = ch.name || 'DFW Church';
      if (meta) {
        meta.textContent = [ch.area || 'Dallas–Fort Worth', ch.category || 'Church', ch.times || ''].filter(Boolean).join(' · ');
      }
      if (desc) desc.textContent = aiSummary || ch.description || 'Verified local faith community serving families in Dallas–Fort Worth.';
      if (link) link.setAttribute('href', href);
      inspector.classList.remove('hidden');
    }

    function hideInspector() {
      selectedChurch = null;
      if (inspector) inspector.classList.add('hidden');
    }

    inspector?.querySelector('#urdfw-insp-close')?.addEventListener('click', hideInspector);

    const THREE = global.THREE;
    let renderer = null;
    if (THREE) {
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      } catch {
        renderer = null;
      }
    }
    if (!THREE || !renderer) {
      initFallback2D(root, churches, showInspector);
      return;
    }

    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.24;
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06162c, 0.0115);

    // Photorealistic Twilight Blue-Hour Sky Dome (subtle horizon sunset warmth -> deep zenith)
    (function addTwilightSkyDome() {
      const sc = document.createElement('canvas');
      sc.width = 512;
      sc.height = 512;
      const sctx = sc.getContext('2d');
      const g = sctx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0.0, '#020914');
      g.addColorStop(0.38, '#05162e');
      g.addColorStop(0.56, '#0b2c54');
      g.addColorStop(0.68, '#164e7a');
      g.addColorStop(0.75, '#1e3a5f');
      g.addColorStop(0.84, '#071426');
      g.addColorStop(1.0, '#020710');
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, 512, 512);
      // Soft Dallas twilight horizon glow
      const glow = sctx.createRadialGradient(256, 345, 10, 256, 345, 180);
      glow.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
      glow.addColorStop(0.45, 'rgba(56, 189, 248, 0.16)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sctx.fillStyle = glow;
      sctx.fillRect(0, 0, 512, 512);
      const skyTex = new THREE.CanvasTexture(sc);
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(85, 32, 24),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
      );
      scene.add(skyDome);
    })();

    const camera = new THREE.PerspectiveCamera(40, wrap.clientWidth / Math.max(1, wrap.clientHeight), 0.1, 160);

    // Realistic Cinematic Twilight Studio Lighting
    scene.add(new THREE.AmbientLight(0xbae6fd, 0.56));
    scene.add(new THREE.HemisphereLight(0x7dd3fc, 0x071a33, 0.85));

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.55);
    keyLight.position.set(16, 28, 15);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -20;
    keyLight.shadow.camera.right = 20;
    keyLight.shadow.camera.top = 18;
    keyLight.shadow.camera.bottom = -18;
    scene.add(keyLight);

    const goldRim = new THREE.PointLight(0xfbbf24, 2.2, 46);
    goldRim.position.set(-14, 9, 10);
    scene.add(goldRim);

    const cyanRim = new THREE.PointLight(0x38bdf8, 2.8, 50);
    cyanRim.position.set(14, 11, -11);
    scene.add(cyanRim);

    const downtownGlow = new THREE.PointLight(0x0ea5e9, 1.6, 18);
    downtownGlow.position.set(1.2, 3.2, -0.2);
    scene.add(downtownGlow);

    const world = new THREE.Group();
    scene.add(world);

    /* ─── 1. FLOATING REALISTIC NIGHTTIME DFW PLINTH ─── */
    const plinthW = 24.8;
    const plinthD = 16.0;
    const plinthH = 0.85;

    const sideMat = new THREE.MeshStandardMaterial({ color: 0x0b223d, metalness: 0.52, roughness: 0.3 });
    const topMat = new THREE.MeshStandardMaterial({
      map: makeCityGroundTexture(),
      metalness: 0.28,
      roughness: 0.42,
    });
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(plinthW, plinthH, plinthD),
      [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
    );
    plinth.position.y = -plinthH / 2;
    plinth.receiveShadow = true;
    world.add(plinth);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(plinthW + 0.22, 0.12, plinthD + 0.22),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.6, metalness: 0.78, roughness: 0.18 })
    );
    trim.position.y = -0.04;
    world.add(trim);

    const underGlow = new THREE.Mesh(
      new THREE.BoxGeometry(plinthW + 0.12, 0.06, plinthD + 0.12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 })
    );
    underGlow.position.y = -plinthH - 0.01;
    world.add(underGlow);

    // Front illuminated nameplate
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(12.2, 1.08),
      new THREE.MeshBasicMaterial({ map: makePlinthPlateTexture(), transparent: true })
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.set(0, 0.032, plinthD / 2 - 1.12);
    world.add(plate);

    // Outer holographic compass rings
    const ringMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22 });
    [15.2, 17.8, 20.6].forEach((rad) => {
      const pts = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, -0.42, Math.sin(a) * rad * 0.72));
      }
      world.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
    });

    // Expanding spatial radar wave
    const radarMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    radarMesh.rotation.x = -Math.PI / 2;
    radarMesh.position.set(0.8, 0.038, -0.2);
    world.add(radarMesh);

    // Ambient floating starlight dust
    const starCount = 140;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 38;
      starPositions[i * 3 + 1] = 0.8 + Math.random() * 14;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.14, transparent: true, opacity: 0.58 })
    );
    world.add(starField);

    // Subtle drifting skyline atmosphere cloud wisps
    const cloudWisps = [];
    for (let i = 0; i < 6; i++) {
      const wisp = new THREE.Mesh(
        new THREE.SphereGeometry(1.8 + (i % 3) * 0.7, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.045, depthWrite: false })
      );
      wisp.scale.set(2.4, 0.25, 1.2);
      wisp.position.set(-14 + i * 5.5, 6.2 + (i % 2) * 1.4, -6 + (i % 3) * 5);
      world.add(wisp);
      cloudWisps.push({ mesh: wisp, speed: 0.28 + (i % 3) * 0.09 });
    }

    /* ─── 2. SHIMMERING TRINITY RIVER + MARGARET HUNT HILL BRIDGE + 2-WAY DFW TRAFFIC ─── */
    const riverCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.5, 0.03, -7.4),
      new THREE.Vector3(-2.6, 0.03, -3.5),
      new THREE.Vector3(-2.1, 0.03, 0.2),
      new THREE.Vector3(-1.3, 0.03, 4.2),
      new THREE.Vector3(0.4, 0.03, 6.8),
    ]);
    const riverMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
      roughness: 0.12,
      metalness: 0.45,
    });
    const riverMesh = new THREE.Mesh(new THREE.TubeGeometry(riverCurve, 56, 0.38, 10, false), riverMat);
    riverMesh.scale.y = 0.12;
    world.add(riverMesh);

    // Margaret Hunt Hill Bridge
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(-2.25, 0.05, -0.8);
    bridgeGroup.rotation.y = 0.18;
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 0.12, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, metalness: 0.38, roughness: 0.28 })
    );
    deck.position.y = 0.28;
    bridgeGroup.add(deck);

    const archPts = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      archPts.push(new THREE.Vector3((t - 0.5) * 2.9, 0.28 + Math.sin(t * Math.PI) * 2.15, 0));
    }
    bridgeGroup.add(new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 36, 0.068, 8, false),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xbae6fd, emissiveIntensity: 0.72 })
    ));
    const cableMat = new THREE.LineBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.65 });
    for (let i = 3; i <= 27; i += 2) {
      const p = archPts[i];
      bridgeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, new THREE.Vector3(p.x * 0.92, 0.3, 0.24)]), cableMat));
      bridgeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, new THREE.Vector3(p.x * 0.92, 0.3, -0.24)]), cableMat));
    }
    // Warm bridge deck streetlamps for photorealistic evening glow
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let lx = -1.35; lx <= 1.35; lx += 0.45) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), lampMat);
      lamp.position.set(lx, 0.46, 0.24);
      bridgeGroup.add(lamp);
      const lamp2 = lamp.clone();
      lamp2.position.z = -0.24;
      bridgeGroup.add(lamp2);
    }
    world.add(bridgeGroup);

    // Realistic miniature illuminated trees in Klyde Warren Park & Fort Worth Trinity Park
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x059669, emissive: 0x064e3b, emissiveIntensity: 0.35, roughness: 0.7 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
    const parkTrees = [
      [1.2, -2.5], [1.6, -2.6], [2.0, -2.4], [2.4, -2.5], [2.8, -2.6], [1.8, -2.2],
      [-9.2, -0.5], [-9.5, -0.2], [-8.8, -0.7], [-3.8, 1.7], [-4.5, 2.7], [5.1, -4.1],
    ];
    parkTrees.forEach(([tx, tz], ti) => {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.16, 5), trunkMat);
      tr.position.set(tx, 0.08, tz);
      world.add(tr);
      const cr = new THREE.Mesh(new THREE.ConeGeometry(0.14 + (ti % 2) * 0.03, 0.34, 6), foliageMat);
      cr.position.set(tx, 0.28, tz);
      world.add(cr);
    });

    // Specular shimmering water glints gliding down the Trinity River
    const riverGlints = [];
    for (let i = 0; i < 10; i++) {
      const gl = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75 })
      );
      gl.scale.set(2.2, 0.2, 0.8);
      world.add(gl);
      riverGlints.push({ mesh: gl, t: i / 10, speed: 0.045 + (i % 3) * 0.01 });
    }

    // Dual-Lane DFW Metroplex Highway Corridor (Headlights CW + Taillights CCW!)
    const outerLoop = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-9.5, 0.12, 0.8),
      new THREE.Vector3(-6.3, 0.12, 3.7),
      new THREE.Vector3(-1.4, 0.12, 4.5),
      new THREE.Vector3(5.7,  0.12, 4.0),
      new THREE.Vector3(9.5,  0.12, 0.4),
      new THREE.Vector3(7.5,  0.12, -4.7),
      new THREE.Vector3(1.2,  0.12, -5.7),
      new THREE.Vector3(-5.9, 0.12, -4.3),
    ], true);

    const innerLoop = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-9.1, 0.12, 0.8),
      new THREE.Vector3(-6.0, 0.12, 3.4),
      new THREE.Vector3(-1.4, 0.12, 4.18),
      new THREE.Vector3(5.4,  0.12, 3.68),
      new THREE.Vector3(9.1,  0.12, 0.4),
      new THREE.Vector3(7.2,  0.12, -4.38),
      new THREE.Vector3(1.2,  0.12, -5.38),
      new THREE.Vector3(-5.6, 0.12, -4.0),
    ], true);

    const trackMesh = new THREE.Mesh(
      new THREE.TubeGeometry(outerLoop, 128, 0.16, 8, true),
      new THREE.MeshStandardMaterial({ color: 0x0c4a6e, emissive: 0x0284c7, emissiveIntensity: 0.45, roughness: 0.3 })
    );
    trackMesh.scale.y = 0.25;
    world.add(trackMesh);

    const trafficCars = [];
    const carGeo = new THREE.BoxGeometry(0.26, 0.08, 0.12);
    // Clockwise warm headlights
    for (let i = 0; i < 16; i++) {
      const car = new THREE.Mesh(carGeo, new THREE.MeshBasicMaterial({ color: i % 4 === 0 ? 0xfef08a : 0xe0f2fe }));
      world.add(car);
      trafficCars.push({ curve: outerLoop, mesh: car, t: i / 16, speed: 0.028 + (i % 3) * 0.005, dir: 1 });
    }
    // Counter-clockwise ruby taillights
    for (let i = 0; i < 12; i++) {
      const car = new THREE.Mesh(carGeo, new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
      world.add(car);
      trafficCars.push({ curve: innerLoop, mesh: car, t: i / 12, speed: 0.025 + (i % 2) * 0.006, dir: -1 });
    }

    // Two Realistic DFW Sky Corridor Aircraft with Blinking Aviation Nav Lights
    const planes = [];
    for (let i = 0; i < 2; i++) {
      const pGrp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55, 6), new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
      body.rotation.x = Math.PI / 2;
      pGrp.add(body);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.02, 0.12), new THREE.MeshBasicMaterial({ color: 0xbae6fd }));
      pGrp.add(wing);
      const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3b5c }));
      navRed.position.set(-0.31, 0, 0);
      pGrp.add(navRed);
      const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
      navGreen.position.set(0.31, 0, 0);
      pGrp.add(navGreen);
      const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      strobe.position.set(0, 0.06, -0.24);
      pGrp.add(strobe);
      world.add(pGrp);
      planes.push({ group: pGrp, strobe, angle: i * Math.PI, radiusX: 11.5 + i * 3.0, radiusZ: 7.4 + i * 1.8, alt: 8.6 + i * 1.6, speed: 0.16 - i * 0.03 });
    }

    /* ─── 3. PHOTOREALISTIC SCULPTED DOWNTOWN DFW SKYLINE ─── */
    const skylineGroup = new THREE.Group();
    world.add(skylineGroup);
    const skylineMaterials = [];
    const faaBeacons = [];
    const winTexCyan = makeWindowTexture('#7dd3fc');
    const winTexGold = makeWindowTexture('#fde68a');

    function addFaaBeacon(x, y, z, phase) {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xff2e55 })
      );
      b.position.set(x, y, z);
      skylineGroup.add(b);
      faaBeacons.push({ mesh: b, phase: phase || 0 });
    }

    function addTower(x, z, w, h, d, opts = {}) {
      const mat = new THREE.MeshStandardMaterial({
        color: opts.color || 0x102a48,
        map: opts.noTex ? null : (opts.warm ? winTexGold : winTexCyan),
        metalness: opts.metalness ?? 0.68,
        roughness: opts.roughness ?? 0.22,
        transparent: true,
        opacity: 1,
      });
      skylineMaterials.push(mat);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, h / 2, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      skylineGroup.add(mesh);

      // Rooftop mechanical penthouse for architectural realism
      if (h >= 2.6 && !opts.noCrown) {
        const pent = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.56, 0.22, d * 0.56),
          new THREE.MeshStandardMaterial({ color: 0x1e3a5f, metalness: 0.6, roughness: 0.35, transparent: true, opacity: 1 })
        );
        skylineMaterials.push(pent.material);
        pent.position.set(x, h + 0.11, z);
        skylineGroup.add(pent);
      }

      if (opts.outline) {
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(mesh.geometry),
          new THREE.LineBasicMaterial({ color: opts.outline, transparent: true, opacity: 0.88 })
        );
        edges.position.copy(mesh.position);
        skylineGroup.add(edges);
      }
      return mesh;
    }

    // ICONIC 1: Bank of America Plaza (emerald light-tube perimeter + FAA beacon)
    addTower(0.85, -0.35, 1.25, 6.2, 1.05, { color: 0x081e38, outline: 0x10b981, noCrown: true });
    addTower(0.85, -0.35, 0.82, 7.15, 0.72, { color: 0x081e38, outline: 0x34d399 });
    addFaaBeacon(0.85, 7.45, -0.35, 0.2);

    // ICONIC 2: Reunion Tower (fluted shafts + glowing observation deck + 18 twinkling LED dome nodes)
    const reunionGroup = new THREE.Group();
    reunionGroup.position.set(-0.95, 0, 1.25);
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.48, roughness: 0.32, transparent: true, opacity: 1 });
    skylineMaterials.push(shaftMat);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 4.1, 14), shaftMat);
    core.position.y = 2.05;
    reunionGroup.add(core);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 4.0, 8), shaftMat);
      leg.position.set(Math.cos(a) * 0.34, 2.0, Math.sin(a) * 0.34);
      reunionGroup.add(leg);
    }
    const obsRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
    );
    obsRing.rotation.x = Math.PI / 2;
    obsRing.position.y = 4.45;
    reunionGroup.add(obsRing);

    const globeInner = new THREE.Mesh(
      new THREE.SphereGeometry(0.64, 18, 16),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x38bdf8, emissiveIntensity: 1.05, roughness: 0.15 })
    );
    globeInner.position.y = 4.45;
    reunionGroup.add(globeInner);

    const globeCage = new THREE.Group();
    globeCage.position.y = 4.45;
    const globeWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.77, 1),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, wireframe: true, transparent: true, opacity: 0.9 })
    );
    globeCage.add(globeWire);

    // 18 glowing LED nodes studded around Reunion Tower dome
    const reunionLeds = [];
    const ledGeo = new THREE.SphereGeometry(0.048, 6, 6);
    for (let i = 0; i < 18; i++) {
      const phiL = Math.acos(1 - 2 * ((i + 0.5) / 18));
      const thetaL = Math.PI * (1 + Math.sqrt(5)) * i;
      const led = new THREE.Mesh(ledGeo, new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfef08a : 0x7dd3fc }));
      led.position.set(0.79 * Math.sin(phiL) * Math.cos(thetaL), 0.79 * Math.cos(phiL), 0.79 * Math.sin(phiL) * Math.sin(thetaL));
      globeCage.add(led);
      reunionLeds.push({ mesh: led, phase: i * 0.6 });
    }
    reunionGroup.add(globeCage);
    skylineGroup.add(reunionGroup);

    // ICONIC 3: Omni Dallas Hotel (curved glass tower with signature animated color-shifting LED facade!)
    addTower(-0.45, 2.35, 1.45, 2.75, 0.78, { color: 0x0d2744 });
    const omniLedStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const omniStrip = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.81), omniLedStripMat);
    omniStrip.position.set(-0.45, 2.25, 2.35);
    skylineGroup.add(omniStrip);
    const omniStrip2 = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.10, 0.81), omniLedStripMat);
    omniStrip2.position.set(-0.45, 1.55, 2.35);
    skylineGroup.add(omniStrip2);

    // ICONIC 4: Fountain Place (angled emerald-cyan crystalline prism + FAA beacon)
    const fpMat = new THREE.MeshStandardMaterial({ color: 0x0c4a6e, map: winTexCyan, metalness: 0.84, roughness: 0.12, transparent: true, opacity: 1 });
    skylineMaterials.push(fpMat);
    const fpBase = new THREE.Mesh(new THREE.BoxGeometry(1.05, 4.6, 1.05), fpMat);
    fpBase.position.set(2.35, 2.3, -1.25);
    fpBase.rotation.y = Math.PI / 4;
    skylineGroup.add(fpBase);
    const fpCap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.38, 4), fpMat);
    fpCap.position.set(2.35, 5.26, -1.25);
    fpCap.rotation.y = Math.PI / 4;
    skylineGroup.add(fpCap);
    addFaaBeacon(2.35, 6.02, -1.25, 1.5);

    // ICONIC 5: Renaissance Tower (stepped silhouette + glowing spire + FAA beacon)
    addTower(1.95, 0.85, 1.15, 5.1, 1.15, { color: 0x0f2c4f, outline: 0x38bdf8 });
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 1.5, 8), new THREE.MeshBasicMaterial({ color: 0xbae6fd }));
    spire.position.set(1.95, 5.85, 0.85);
    skylineGroup.add(spire);
    addFaaBeacon(1.95, 6.64, 0.85, 2.7);

    // Supporting Downtown Dallas cluster
    [
      [3.4, -0.2, 1.0, 4.3, 1.0, { warm: true, outline: 0x38bdf8 }],
      [0.1, -1.7, 0.95, 3.8, 0.95, {}],
      [1.3, -2.1, 0.88, 3.3, 0.88, { warm: true }],
      [3.2, 1.4, 1.1, 3.2, 0.85, {}],
      [0.6, 1.75, 0.88, 2.6, 0.85, { warm: true }],
      [4.5, -0.9, 0.85, 2.8, 0.85, {}],
      [4.4, 0.7, 0.8, 2.3, 0.8, {}],
      [-0.4, -0.5, 0.8, 2.9, 0.8, {}],
      [2.6, -2.6, 0.8, 2.5, 0.75, {}],
      [1.2, 2.8, 0.95, 1.9, 0.75, {}],
    ].forEach(([x, z, w, h, d, o]) => addTower(x, z, w, h, d, o));

    // Fort Worth Sundance Square skyline
    [
      [-8.8, 0.3, 0.95, 3.6, 0.9, { outline: 0x38bdf8 }],
      [-7.7, -0.3, 0.85, 2.95, 0.85, { warm: true }],
      [-9.6, 1.2, 0.8, 2.4, 0.8, {}],
      [-8.3, 1.6, 0.78, 2.1, 0.78, {}],
      [-7.4, 1.1, 0.7, 1.8, 0.7, {}],
    ].forEach(([x, z, w, h, d, o]) => addTower(x, z, w, h, d, o));
    addFaaBeacon(-8.8, 3.9, 0.3, 0.9);

    // Suburban DFW skyline clusters
    [
      [-4.4, 2.1, 0.7, 1.35, 0.7], [-3.7, 2.8, 0.65, 1.15, 0.65],
      [-3.3, -2.3, 0.75, 1.85, 0.75], [-2.5, -2.8, 0.65, 1.45, 0.65],
      [5.6, -4.5, 0.8, 1.95, 0.75], [6.5, -4.1, 0.7, 1.55, 0.7],
      [1.9, -5.3, 0.75, 1.65, 0.7], [2.7, -5.0, 0.65, 1.3, 0.65],
      [7.4, -0.8, 0.65, 1.3, 0.65], [7.6, 2.2, 0.65, 1.2, 0.65],
    ].forEach(([x, z, w, h, d]) => addTower(x, z, w, h, d, { color: 0x0f2744 }));

    /* ─── 4. DISTRICT OVERLAYS ─── */
    const districtGroup = new THREE.Group();
    districtGroup.visible = false;
    world.add(districtGroup);
    const districtMarkers = [];

    Object.entries(AREA_ZONES).slice(0, 7).forEach(([, zone]) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.65, 1.88, 36),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(zone.x, 0.05, zone.z);
      districtGroup.add(ring);

      const tag = document.createElement('div');
      tag.className = 'urdfw-3d-district-tag';
      tag.textContent = zone.label;
      tag.style.opacity = '0';
      labelsLayer.appendChild(tag);
      districtMarkers.push({ pos: new THREE.Vector3(zone.x, 0.95, zone.z), el: tag });
    });

    /* ─── 5. REALISTIC 3D CHURCH SANCTUARIES + RISING WORSHIP MOTES + ARCS ─── */
    const churchObjects = [];
    const pickableMeshes = [];
    const arcPulses = [];
    const worshipMotes = [];
    const hubOrigin = new THREE.Vector3(0.85, 5.4, -0.35);

    function buildChurchMesh(ch, idx) {
      const isFeat = !!(ch.featured || ch.sticky || ch.level === 'premium');
      const zone = AREA_ZONES[ch.area] || AREA_ZONES.Dallas;
      const h1 = hashNum((ch.slug || ch.name) + ':x:' + idx);
      const h2 = hashNum((ch.slug || ch.name) + ':z:' + idx);
      let x = zone.x + (h1 - 0.5) * zone.spreadX * 1.45;
      let z = zone.z + (h2 - 0.5) * zone.spreadZ * 1.45;
      x = Math.max(-plinthW / 2 + 1.4, Math.min(plinthW / 2 - 1.4, x));
      z = Math.max(-plinthD / 2 + 1.4, Math.min(plinthD / 2 - 2.3, z));

      const group = new THREE.Group();
      group.position.set(x, 0, z);

      const accentHex = isFeat ? 0xfbbf24 : 0x38bdf8;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: isFeat ? 0xfffbeb : 0xe0f2fe,
        emissive: accentHex,
        emissiveIntensity: isFeat ? 0.3 : 0.16,
        roughness: 0.3,
        metalness: 0.16,
      });

      const scale = isFeat ? 1.22 : 0.98;
      // Stepped plaza foundation
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(0.95 * scale, 0.08, 1.25 * scale),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 })
      );
      step.position.y = 0.04;
      group.add(step);

      // Sanctuary nave
      const nave = new THREE.Mesh(new THREE.BoxGeometry(0.68 * scale, 0.54 * scale, 0.98 * scale), bodyMat);
      nave.position.y = 0.31 * scale;
      nave.castShadow = true;
      nave.userData.churchRef = ch;
      group.add(nave);
      pickableMeshes.push(nave);

      // Pitched gable roof
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.64 * scale, 0.44 * scale, 4),
        new THREE.MeshStandardMaterial({ color: isFeat ? 0xd97706 : 0x0369a1, roughness: 0.34 })
      );
      roof.position.y = 0.78 * scale;
      roof.rotation.y = Math.PI / 4;
      roof.userData.churchRef = ch;
      group.add(roof);
      pickableMeshes.push(roof);

      // Steeple tower + spire + glowing cross atop spire!
      const steeple = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.88 * scale, 0.24 * scale), bodyMat);
      steeple.position.set(0, 0.48 * scale, 0.36 * scale);
      group.add(steeple);

      const spireTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.16 * scale, 0.58 * scale, 4),
        new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.88 })
      );
      spireTip.position.set(0, 1.18 * scale, 0.36 * scale);
      spireTip.userData.churchRef = ch;
      group.add(spireTip);
      pickableMeshes.push(spireTip);

      // Glowing miniature cross crowning the steeple
      const crossMat = new THREE.MeshBasicMaterial({ color: isFeat ? 0xfef08a : 0xe0f2fe });
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.035 * scale, 0.24 * scale, 0.035 * scale), crossMat);
      crossV.position.set(0, 1.56 * scale, 0.36 * scale);
      group.add(crossV);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.15 * scale, 0.035 * scale, 0.035 * scale), crossMat);
      crossH.position.set(0, 1.60 * scale, 0.36 * scale);
      group.add(crossH);

      // Warm stained-glass side windows & circular rose window on front facade
      const glassMat = new THREE.MeshBasicMaterial({ color: isFeat ? 0xfef08a : 0xbae6fd });
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.71 * scale, 0.22 * scale, 0.56 * scale), glassMat);
      win.position.y = 0.33 * scale;
      group.add(win);

      const roseWin = new THREE.Mesh(new THREE.CircleGeometry(0.11 * scale, 12), glassMat);
      roseWin.position.set(0, 0.44 * scale, 0.50 * scale);
      group.add(roseWin);

      // Expanding ground halo ring
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.58 * scale, 0.78 * scale, 28),
        new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.038;
      group.add(halo);

      // Vertical holographic light pillar
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.09, 2.35, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: isFeat ? 0.36 : 0.14, side: THREE.DoubleSide })
      );
      beam.position.set(0, 1.2, 0.36 * scale);
      group.add(beam);

      world.add(group);

      // Rising worship-light motes above Featured churches
      if (isFeat) {
        for (let m = 0; m < 3; m++) {
          const mote = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 6, 6),
            new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 })
          );
          world.add(mote);
          worshipMotes.push({ mesh: mote, baseX: x, baseZ: z, phase: idx * 0.8 + m * 2.1 });
        }
      }

      // Sweeping holographic connection arcs from Downtown hub to featured/regional churches
      if (isFeat || idx < 9) {
        const endPt = new THREE.Vector3(x, 1.72 * scale, z);
        const midPt = hubOrigin.clone().lerp(endPt, 0.5);
        midPt.y = Math.max(midPt.y + 1.9, 5.4);
        const arcCurve = new THREE.QuadraticBezierCurve3(hubOrigin, midPt, endPt);
        const arcLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(arcCurve.getPoints(36)),
          new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: isFeat ? 0.36 : 0.18 })
        );
        world.add(arcLine);

        const packet = new THREE.Mesh(
          new THREE.SphereGeometry(0.095, 8, 8),
          new THREE.MeshBasicMaterial({ color: isFeat ? 0xfef08a : 0xbae6fd })
        );
        world.add(packet);
        arcPulses.push({ curve: arcCurve, mesh: packet, t: (idx * 0.17) % 1, speed: 0.2 + (idx % 3) * 0.045 });
      }

      const labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'urdfw-3d-pin-label' + (isFeat ? ' is-featured' : '');
      labelEl.innerHTML = `<span class="urdfw-3d-pin-dot"></span><span>${esc(ch.name)}</span>`;
      labelEl.style.opacity = '0';
      labelEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        focusChurch(item);
      });
      labelsLayer.appendChild(labelEl);

      const item = {
        church: ch,
        isFeatured: isFeat,
        group,
        halo,
        beam,
        labelEl,
        anchor: new THREE.Vector3(x, 2.08 * scale, z),
        phase: idx * 0.7,
      };
      churchObjects.push(item);
      return item;
    }

    churches.forEach((ch, idx) => buildChurchMesh(ch, idx));

    /* ─── 6. CAMERA, LIVE SEARCH, CITY JUMP & POINTER HOVER/PICKING ─── */
    const camState = { ...CAMERA_PRESETS.overview };
    const camTarget = { ...CAMERA_PRESETS.overview };

    function setCameraPreset(name) {
      const p = CAMERA_PRESETS[name] || CAMERA_PRESETS.overview;
      activeView = name;
      Object.assign(camTarget, p);
      root.querySelectorAll('.urdfw-3d-view-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    }

    function focusChurch(item, aiSummary) {
      if (!item) return;
      showInspector(item.church, aiSummary);
      churchObjects.forEach((o) => o.labelEl.classList.toggle('is-selected', o === item));
      camTarget.tx = item.group.position.x;
      camTarget.ty = 0.9;
      camTarget.tz = item.group.position.z;
      camTarget.radius = 8.8;
      camTarget.phi = 1.08;
    }

    function focusCity(cityName) {
      const zone = AREA_ZONES[cityName];
      if (!zone) return;
      root.querySelectorAll('.urdfw-3d-city-chip').forEach((c) => c.classList.toggle('active', c.dataset.city === cityName));
      camTarget.tx = zone.x;
      camTarget.ty = 0.8;
      camTarget.tz = zone.z;
      camTarget.radius = 12.0;
      camTarget.phi = 1.02;
      matchedSet = new Set(
        churchObjects.filter((o) => String(o.church.area || '').toLowerCase() === cityName.toLowerCase()).map((o) => o.church.slug || o.church.id)
      );
      churchObjects.forEach((o) => o.labelEl.classList.toggle('is-matched', matchedSet.has(o.church.slug || o.church.id)));
      const firstInCity = churchObjects.find((o) => matchedSet.has(o.church.slug || o.church.id));
      if (firstInCity) showInspector(firstInCity.church);
    }

    function setMode(mode) {
      activeMode = mode;
      root.querySelectorAll('.urdfw-3d-mode-btn').forEach((b) => {
        const isCurrent = b.dataset.mode === mode;
        b.classList.toggle('active', isCurrent);
        b.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
      });
      const dimSkyline = mode === 'churches';
      skylineMaterials.forEach((m) => { m.opacity = dimSkyline ? 0.28 : 1.0; });
      districtGroup.visible = mode === 'districts';

      if (mode === 'churches') {
        camTarget.radius = 15.8;
        camTarget.phi = 0.95;
      } else if (mode === 'districts') {
        camTarget.tx = 0; camTarget.ty = 0.4; camTarget.tz = 0;
        camTarget.radius = 25.5;
        camTarget.phi = 0.72;
      } else if (mode === 'tour') {
        tourIndex = 0;
        tourTimer = 0;
        paused = false;
        if (churchObjects.length) focusChurch(churchObjects[0]);
      } else {
        matchedSet.clear();
        churchObjects.forEach((o) => o.labelEl.classList.remove('is-matched'));
        root.querySelectorAll('.urdfw-3d-city-chip').forEach((c) => c.classList.remove('active'));
        setCameraPreset('overview');
      }
    }

    // Live 3D Search & Upper Room DFW AI Concierge
    const searchForm = root.querySelector('#urdfw-3d-search-form');
    const searchInput = root.querySelector('#urdfw-3d-search-input');
    const searchBtn = root.querySelector('#urdfw-3d-search-btn');
    searchForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = (searchInput?.value || '').trim();
      if (!q) return;
      const orig = searchBtn ? searchBtn.innerHTML : '';
      if (searchBtn) { searchBtn.disabled = true; searchBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; }

      const ql = q.toLowerCase();
      const localHits = churchObjects.filter((o) =>
        `${o.church.name} ${o.church.area} ${o.church.category} ${o.church.description}`.toLowerCase().includes(ql)
      );
      if (localHits.length) {
        matchedSet = new Set(localHits.map((o) => o.church.slug || o.church.id));
        churchObjects.forEach((o) => o.labelEl.classList.toggle('is-matched', matchedSet.has(o.church.slug || o.church.id)));
        focusChurch(localHits[0]);
      }

      try {
        const res = await fetch('/api/platform/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: q }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.ok && data.churches?.length) {
            const top = data.churches[0];
            const matchObj = churchObjects.find((o) => o.church.slug === top.slug || o.church.name === top.name);
            if (matchObj) {
              matchedSet.add(matchObj.church.slug || matchObj.church.id);
              matchObj.labelEl.classList.add('is-matched');
              focusChurch(matchObj, data.summary);
            } else {
              const zone = AREA_ZONES[top.area] || AREA_ZONES.Dallas;
              camTarget.tx = zone.x; camTarget.ty = 1.0; camTarget.tz = zone.z; camTarget.radius = 12.5;
              showInspector(top, data.summary);
            }
          }
        }
      } catch { /* local match already focused */ }
      finally {
        if (searchBtn) { searchBtn.disabled = false; searchBtn.innerHTML = orig; }
      }
    });

    root.querySelectorAll('.urdfw-3d-city-chip').forEach((chip) => {
      chip.addEventListener('click', () => focusCity(chip.dataset.city));
    });

    // Pointer Drag Orbit + Live Hover Feedback + Click Picking
    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };
    let lastPos = { x: 0, y: 0 };
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    wrap.addEventListener('pointerdown', (e) => {
      isDragging = true;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      lastPos = { x: e.clientX, y: e.clientY };
    });

    global.addEventListener('pointermove', (e) => {
      if (isDragging) {
        const dx = e.clientX - lastPos.x;
        const dy = e.clientY - lastPos.y;
        lastPos = { x: e.clientX, y: e.clientY };
        camTarget.theta -= dx * 0.0065;
        camTarget.phi = Math.max(0.22, Math.min(1.42, camTarget.phi - dy * 0.005));
        return;
      }
      // Subtle hover highlight over clickable 3D churches
      const rect = renderer.domElement.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(pickableMeshes, false);
        hoveredChurchObj = hits.length ? churchObjects.find((o) => o.church === hits[0].object.userData.churchRef) || null : null;
        wrap.style.cursor = hoveredChurchObj ? 'pointer' : 'grab';
      }
    });

    global.addEventListener('pointerup', (e) => {
      if (!isDragging) return;
      isDragging = false;
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) < 6) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
          ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(ndc, camera);
          const hits = raycaster.intersectObjects(pickableMeshes, false);
          if (hits.length) {
            const found = churchObjects.find((o) => o.church === hits[0].object.userData.churchRef);
            if (found) focusChurch(found);
          }
        }
      }
    });

    wrap.addEventListener('wheel', (e) => {
      const zoomingIn = e.deltaY < 0;
      if ((camTarget.radius <= 7.2 && zoomingIn) || (camTarget.radius >= 32.0 && !zoomingIn)) return;
      e.preventDefault();
      camTarget.radius = Math.max(7.0, Math.min(32.5, camTarget.radius + e.deltaY * 0.015));
    }, { passive: false });

    let pinchDist = null;
    wrap.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      }
    }, { passive: true });
    wrap.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && pinchDist !== null) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        camTarget.radius = Math.max(7.0, Math.min(32.5, camTarget.radius + (pinchDist - d) * 0.05));
        pinchDist = d;
      }
    }, { passive: true });
    wrap.addEventListener('touchend', () => { pinchDist = null; }, { passive: true });

    root.querySelectorAll('.urdfw-3d-mode-btn').forEach((btn) => btn.addEventListener('click', () => setMode(btn.dataset.mode)));
    root.querySelectorAll('.urdfw-3d-view-btn').forEach((btn) => btn.addEventListener('click', () => setCameraPreset(btn.dataset.view)));
    root.querySelector('#urdfw-zoom-in')?.addEventListener('click', () => { camTarget.radius = Math.max(7.0, camTarget.radius - 3.6); });
    root.querySelector('#urdfw-zoom-out')?.addEventListener('click', () => { camTarget.radius = Math.min(32.5, camTarget.radius + 3.6); });
    const pauseBtn = root.querySelector('#urdfw-pause-btn');
    pauseBtn?.addEventListener('click', () => {
      paused = !paused;
      pauseBtn.innerHTML = paused ? '<i class="fa-solid fa-play"></i>' : '<i class="fa-solid fa-pause"></i>';
    });
    root.querySelector('#urdfw-insp-reset')?.addEventListener('click', () => {
      hideInspector();
      matchedSet.clear();
      churchObjects.forEach((o) => o.labelEl.classList.remove('is-selected', 'is-matched'));
      root.querySelectorAll('.urdfw-3d-city-chip').forEach((c) => c.classList.remove('active'));
      setCameraPreset('overview');
    });

    global.addEventListener('resize', () => {
      const w = wrap.clientWidth;
      const h = Math.max(1, wrap.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });

    /* ─── 7. HIGH-FPS LIVING CITY ANIMATION LOOP ─── */
    const projVec = new THREE.Vector3();
    const tmpNext = new THREE.Vector3();
    let lastTime = performance.now();

    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;

      if (!paused && !isDragging) {
        const orbitSpeed = activeView === 'flight' ? 0.17 : (activeMode === 'tour' ? 0.13 : 0.055);
        camTarget.theta += orbitSpeed * dt;
        if (activeMode === 'tour' && churchObjects.length) {
          tourTimer += dt;
          if (tourTimer > 4.6) {
            tourTimer = 0;
            tourIndex = (tourIndex + 1) % churchObjects.length;
            focusChurch(churchObjects[tourIndex]);
          }
        }
      }

      // Gentle floating studio diorama levitation
      world.position.y = Math.sin(t * 0.75) * 0.07;

      const damp = 1 - Math.exp(-5.5 * dt);
      camState.theta += (camTarget.theta - camState.theta) * damp;
      camState.phi += (camTarget.phi - camState.phi) * damp;
      camState.radius += (camTarget.radius - camState.radius) * damp;
      camState.tx += (camTarget.tx - camState.tx) * damp;
      camState.ty += (camTarget.ty - camState.ty) * damp;
      camState.tz += (camTarget.tz - camState.tz) * damp;

      camera.position.set(
        camState.tx + camState.radius * Math.sin(camState.phi) * Math.sin(camState.theta),
        camState.ty + camState.radius * Math.cos(camState.phi),
        camState.tz + camState.radius * Math.sin(camState.phi) * Math.cos(camState.theta)
      );
      camera.lookAt(camState.tx, camState.ty, camState.tz);

      // Reunion Tower twinkling dome + Omni Dallas color-shifting LED facade
      globeCage.rotation.y = t * 0.34;
      globeInner.material.emissiveIntensity = 0.85 + Math.sin(t * 2.5) * 0.28;
      reunionLeds.forEach((l) => {
        const s = 0.75 + Math.max(0, Math.sin(t * 4.2 + l.phase)) * 0.65;
        l.mesh.scale.setScalar(s);
      });
      const omniHue = (0.52 + Math.sin(t * 0.35) * 0.12 + 1) % 1;
      omniLedStripMat.color.setHSL(omniHue, 0.9, 0.62);

      // FAA rooftop aviation beacons pulse realistically
      faaBeacons.forEach((b) => {
        const on = Math.sin(t * 3.4 + b.phase) > 0.35;
        b.mesh.visible = on;
      });

      // Shimmering Trinity River water + drifting skyline clouds + starfield
      riverMat.emissiveIntensity = 0.72 + Math.sin(t * 1.9) * 0.22;
      starField.rotation.y = t * 0.015;
      cloudWisps.forEach((c) => {
        if (!paused) {
          c.mesh.position.x += c.speed * dt;
          if (c.mesh.position.x > 18) c.mesh.position.x = -18;
        }
      });

      // Expanding spatial radar wave
      const radarCycle = (t * 0.22) % 1;
      const radarScale = 0.8 + radarCycle * 13.5;
      radarMesh.scale.set(radarScale, radarScale, 1);
      radarMesh.material.opacity = (1 - radarCycle) * 0.38;

      if (!paused) {
        // Two-way highway headlights & taillights oriented tangentially along curves
        trafficCars.forEach((c) => {
          c.t = ((c.t + c.speed * dt * c.dir) % 1 + 1) % 1;
          const pt = c.curve.getPointAt(c.t);
          tmpNext.copy(c.curve.getPointAt(((c.t + 0.008 * c.dir) % 1 + 1) % 1));
          c.mesh.position.set(pt.x, pt.y + 0.07, pt.z);
          c.mesh.lookAt(tmpNext.x, pt.y + 0.07, tmpNext.z);
        });

        // High-altitude DFW aircraft gliding with blinking strobes
        planes.forEach((p, idx) => {
          p.angle += p.speed * dt;
          const x = Math.cos(p.angle) * p.radiusX;
          const z = Math.sin(p.angle) * p.radiusZ;
          const nx = Math.cos(p.angle + 0.05) * p.radiusX;
          const nz = Math.sin(p.angle + 0.05) * p.radiusZ;
          p.group.position.set(x, p.alt + Math.sin(t + idx) * 0.18, z);
          p.group.lookAt(nx, p.alt, nz);
          p.strobe.visible = Math.sin(t * 7.5 + idx * 2.0) > 0.65;
        });

        // Sweeping holographic connection arc packets
        arcPulses.forEach((ap) => {
          ap.t = ((ap.t + ap.speed * dt) % 1 + 1) % 1;
          ap.mesh.position.copy(ap.curve.getPointAt(ap.t));
        });

        // Rising golden worship-light motes above Featured churches
        worshipMotes.forEach((m) => {
          const cycle = ((t * 0.42 + m.phase) % 2.4) / 2.4;
          m.mesh.position.set(
            m.baseX + Math.sin(t * 2.0 + m.phase) * 0.24,
            1.4 + cycle * 2.1,
            m.baseZ + Math.cos(t * 1.8 + m.phase) * 0.24
          );
          m.mesh.material.opacity = (1 - cycle) * 0.85;
        });

        // Shimmering Trinity River water glints
        riverGlints.forEach((g) => {
          g.t = ((g.t + g.speed * dt) % 1 + 1) % 1;
          const pt = riverCurve.getPointAt(g.t);
          g.mesh.position.set(pt.x, 0.055, pt.z);
          g.mesh.material.opacity = 0.35 + Math.abs(Math.sin(t * 3.5 + g.t * 12)) * 0.55;
        });
      }

      // Animate churches (hover lift + halo pulse + zoom-adaptive collision-free labels)
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const zoomedIn = camState.radius < 19.5;
      const showAllLabels = activeMode === 'churches' || zoomedIn;
      const isCompact = w <= 768;

      // Compute UI exclusion zones in canvas-local coordinates so 3D pins never overlap hero copy, dock, or inspector
      const wrapRect = wrap.getBoundingClientRect();
      const getLocalBox = (el, padX, padY) => {
        if (!el || el.classList.contains('hidden')) return null;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        return {
          left: r.left - wrapRect.left - padX,
          right: r.right - wrapRect.left + padX,
          top: r.top - wrapRect.top - padY,
          bottom: r.bottom - wrapRect.top + padY,
        };
      };
      const exclusionZones = [
        getLocalBox(root.querySelector('.urdfw-3d-headline'), 95, 26),
        getLocalBox(root.querySelector('.urdfw-3d-dock'), 70, 22),
        getLocalBox(inspector, 80, 24),
      ].filter(Boolean);

      const hitsExclusion = (sx, sy) => exclusionZones.some((b) =>
        sx >= b.left && sx <= b.right && sy >= b.top && sy <= b.bottom
      );

      const placedLabels = [];
      const prioritized = [...churchObjects].sort((a, b) => {
        const score = (o) =>
          (selectedChurch === o.church ? 4 : 0)
          + (hoveredChurchObj === o ? 3 : 0)
          + (matchedSet.has(o.church.slug || o.church.id) ? 2 : 0)
          + (o.isFeatured ? 1 : 0);
        return score(b) - score(a);
      });

      prioritized.forEach((item) => {
        const isMatched = matchedSet.has(item.church.slug || item.church.id);
        const isHovered = hoveredChurchObj === item;
        const isSelected = selectedChurch === item.church;
        const targetLift = isHovered || isSelected ? 0.24 : 0;
        item.group.position.y += (targetLift - item.group.position.y) * 0.16;

        const pulse = 1 + Math.sin(t * 2.8 + item.phase) * (isMatched || isHovered ? 0.28 : 0.16);
        item.halo.scale.set(pulse, pulse, 1);
        item.halo.material.opacity = (isMatched || isHovered || activeMode === 'churches' ? 0.94 : 0.58) * (0.72 + Math.sin(t * 2.6 + item.phase) * 0.28);
        item.beam.material.opacity = isMatched || isHovered ? 0.68 : (activeMode === 'churches' ? (item.isFeatured ? 0.55 : 0.34) : (item.isFeatured ? 0.28 : 0.12));

        projVec.copy(item.anchor);
        projVec.y += item.group.position.y + world.position.y;
        projVec.project(camera);
        const visibleInView = projVec.z > -1 && projVec.z < 1;
        const distToCam = camera.position.distanceTo(item.anchor);
        const shouldShow = visibleInView && !isCompact && (
          isSelected
          || isHovered
          || isMatched
          || (item.isFeatured && camState.radius < 29)
          || (showAllLabels && distToCam < (activeMode === 'churches' ? 32 : 20))
        );

        if (shouldShow) {
          const sx = (projVec.x * 0.5 + 0.5) * w;
          const sy = (-projVec.y * 0.5 + 0.5) * h;
          const inBounds = sx > 60 && sx < w - 60 && sy > 58 && sy < h - 155;
          const overlapsUi = hitsExclusion(sx, sy);
          const overlapsSibling = !isSelected && !isHovered && placedLabels.some((p) =>
            Math.abs(p.x - sx) < 168 && Math.abs(p.y - sy) < 34
          );
          const showPin = inBounds && !overlapsUi && !overlapsSibling;
          item.labelEl.style.left = sx + 'px';
          item.labelEl.style.top = sy + 'px';
          item.labelEl.style.opacity = showPin ? '1' : '0';
          item.labelEl.style.pointerEvents = showPin ? 'auto' : 'none';
          if (showPin) placedLabels.push({ x: sx, y: sy });
        } else {
          item.labelEl.style.opacity = '0';
          item.labelEl.style.pointerEvents = 'none';
        }
      });

      districtMarkers.forEach((dm) => {
        if (activeMode !== 'districts') { dm.el.style.opacity = '0'; return; }
        projVec.copy(dm.pos).project(camera);
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;
        const ok = projVec.z > -1 && projVec.z < 1 && sx > 40 && sx < w - 40 && sy > 60 && sy < h - 130;
        dm.el.style.left = sx + 'px';
        dm.el.style.top = sy + 'px';
        dm.el.style.opacity = ok ? '1' : '0';
      });

      renderer.render(scene, camera);
    }

    requestAnimationFrame(animate);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHero3D);
  } else {
    initHero3D();
  }
})(window);
