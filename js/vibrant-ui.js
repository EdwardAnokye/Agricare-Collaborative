'use strict';

(function () {
  const GREENERY_SLIDES = [
    {
      src: '/public/images/hero-greenery.jpg',
      badge: '16-Week Pilot · Live',
      title: 'Empowering Youth-Led Agribusinesses Across Ghana',
      subtitle: 'Streamlined RGD registration, FDA & GSA compliance, transparent fees, and direct buyer linkages.'
    },
    {
      src: '/public/images/cocoa-nursery.jpg',
      badge: 'Priority Value Chain · Cocoa & Tree Crops',
      title: 'From Nursery to Certified Enterprise',
      subtitle: 'Supporting emerging cocoa & agro-forestry ventures with tracked advisory guidance.'
    },
    {
      src: '/public/images/fresh-produce.jpg',
      badge: 'Market Linkage · Fresh Produce & Grains',
      title: 'Connecting Certified Harvests to Buyers',
      subtitle: 'Verified quality standards and transparent service delivery for growing farms.'
    }
  ];

  // Inject shared vibrant animations & greenery banner styles once
  const style = document.createElement('style');
  style.textContent = `
    @keyframes abssFadeUp {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes abssPulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.35); opacity: 0.65; }
    }
    .abss-greenery-banner {
      position: relative;
      border-radius: 14px;
      overflow: hidden;
      min-height: 155px;
      margin-bottom: 22px;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      padding: 20px 24px;
      color: #ffffff;
      background-color: #064c32;
      box-shadow: 0 10px 26px rgba(6, 76, 50, 0.14);
      animation: abssFadeUp 0.45s ease-out both;
    }
    .abss-greenery-banner img.abss-banner-bg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: opacity 0.6s ease, transform 6s ease;
      transform: scale(1.03);
    }
    .abss-greenery-banner:hover img.abss-banner-bg {
      transform: scale(1.07);
    }
    .abss-greenery-banner::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(105deg, rgba(4, 51, 34, 0.90) 0%, rgba(8, 122, 69, 0.62) 55%, rgba(6, 76, 50, 0.35) 100%);
    }
    .abss-banner-content {
      position: relative;
      z-index: 2;
      max-width: 660px;
    }
    .abss-banner-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      background: rgba(134, 211, 79, 0.22);
      border: 1px solid rgba(134, 211, 79, 0.5);
      color: #dcfce7;
      padding: 4px 11px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin-bottom: 8px;
      backdrop-filter: blur(4px);
    }
    .abss-banner-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #86d34f;
      animation: abssPulse 2s infinite;
    }
    .abss-banner-content h2 {
      color: #ffffff !important;
      font-size: 20px !important;
      margin: 0 0 4px !important;
      line-height: 1.25;
    }
    .abss-banner-content p {
      color: #e2f5ea !important;
      font-size: 13px !important;
      margin: 0 !important;
    }
    .abss-banner-thumbs {
      position: relative;
      z-index: 2;
      display: flex;
      gap: 8px;
      align-items: center;
      flex-shrink: 0;
    }
    .abss-banner-thumb {
      width: 52px;
      height: 38px;
      border-radius: 8px;
      overflow: hidden;
      border: 2px solid rgba(255, 255, 255, 0.45);
      cursor: pointer;
      padding: 0;
      background: transparent;
      transition: transform 0.2s, border-color 0.2s;
    }
    .abss-banner-thumb.active,
    .abss-banner-thumb:hover {
      transform: translateY(-2px) scale(1.06);
      border-color: #86d34f;
    }
    .abss-banner-thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .abss-toast-container {
      position: fixed;
      right: 20px;
      bottom: 20px;
      z-index: 9999;
      display: grid;
      gap: 8px;
      max-width: 340px;
    }
    .abss-toast {
      background: #064c32;
      color: #ffffff;
      padding: 12px 16px;
      border-radius: 10px;
      border-left: 4px solid #86d34f;
      box-shadow: 0 10px 25px rgba(0,0,0,0.18);
      font-size: 13px;
      animation: abssFadeUp 0.25s ease-out;
    }
    .stat-card, .director-stat-card, .card, .content-section, .director-panel, .panel {
      transition: transform 0.2s ease, box-shadow 0.2s ease;
      animation: abssFadeUp 0.38s ease-out both;
    }
    .stat-card:hover, .director-stat-card:hover, .card:hover {
      transform: translateY(-3px);
      box-shadow: 0 10px 24px rgba(8, 122, 69, 0.10);
    }
    @media (max-width: 720px) {
      .abss-greenery-banner { flex-direction: column; align-items: flex-start; min-height: 140px; }
    }
    @media print {
      .abss-greenery-banner, .abss-toast-container { display: none !important; }
    }
  `;
  document.head.appendChild(style);

  // Toast helper
  window.showAbssToast = function (message) {
    let wrap = document.querySelector('.abss-toast-container');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'abss-toast-container';
      document.body.appendChild(wrap);
    }
    const toast = document.createElement('div');
    toast.className = 'abss-toast';
    toast.textContent = message;
    wrap.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
  };

  // Mount dynamic greenery banner inside dashboard portals (skip login page which has its own full hero)
  function mountGreeneryBanner() {
    if (document.getElementById('loginForm')) return;

    const target =
      document.querySelector('.main-content .topbar') ||
      document.querySelector('.director-welcome') ||
      document.querySelector('.content h1');

    if (!target || document.querySelector('.abss-greenery-banner')) return;

    let activeIdx = 0;
    const banner = document.createElement('section');
    banner.className = 'abss-greenery-banner';
    banner.setAttribute('aria-label', 'Agricare greenery showcase');

    function renderSlide(idx) {
      activeIdx = idx;
      const slide = GREENERY_SLIDES[idx];
      banner.innerHTML = `
        <img class="abss-banner-bg" src="${slide.src}" alt="${slide.title}">
        <div class="abss-banner-content">
          <div class="abss-banner-pill"><span class="abss-banner-dot"></span> ${slide.badge}</div>
          <h2>${slide.title}</h2>
          <p>${slide.subtitle}</p>
        </div>
        <div class="abss-banner-thumbs">
          ${GREENERY_SLIDES.map((s, i) => `
            <button type="button" class="abss-banner-thumb ${i === idx ? 'active' : ''}" data-slide="${i}" title="${s.badge}">
              <img src="${s.src}" alt="${s.badge}">
            </button>
          `).join('')}
        </div>
      `;
      banner.querySelectorAll('.abss-banner-thumb').forEach((btn) => {
        btn.addEventListener('click', () => {
          renderSlide(Number(btn.dataset.slide));
        });
      });
    }

    renderSlide(0);

    // Insert cleanly after topbar / welcome header, or before main finance content
    if (target.matches('.content h1')) {
      const contentDiv = target.parentElement;
      const firstCards = contentDiv.querySelector('.cards');
      if (firstCards) {
        contentDiv.insertBefore(banner, firstCards);
      } else {
        target.insertAdjacentElement('afterend', banner);
      }
    } else {
      target.insertAdjacentElement('afterend', banner);
    }

    // Gentle auto-rotation every 7 seconds
    setInterval(() => {
      if (document.hidden) return;
      renderSlide((activeIdx + 1) % GREENERY_SLIDES.length);
    }, 7000);
  }

  // Observe dynamic KPI text updates and animate numeric transitions smoothly
  function animateNumberElement(el) {
    const raw = (el.textContent || '').trim();
    const match = raw.match(/^([^\d-]*)(-?\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!match) return;
    const prefix = match[1];
    const targetVal = Number(match[2].replaceAll(',', ''));
    const suffix = match[3];
    if (Number.isNaN(targetVal) || el.dataset.animatingFor === raw) return;
    el.dataset.animatingFor = raw;

    const isFloat = match[2].includes('.');
    const decimals = isFloat ? (match[2].split('.')[1] || '').length : 0;
    const duration = 450;
    const start = performance.now();

    function step(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = targetVal * eased;
      const formatted = current.toLocaleString('en-GH', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      });
      el.textContent = `${prefix}${formatted}${suffix}`;
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = raw;
      }
    }
    requestAnimationFrame(step);
  }

  function observeKpis() {
    const selectors = '.stat-number, .director-stat-card h2, .card strong';
    const els = document.querySelectorAll(selectors);
    els.forEach((el) => {
      animateNumberElement(el);
      const obs = new MutationObserver(() => animateNumberElement(el));
      obs.observe(el, { childList: true, characterData: true, subtree: true });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      mountGreeneryBanner();
      setTimeout(observeKpis, 150);
    });
  } else {
    mountGreeneryBanner();
    setTimeout(observeKpis, 150);
  }
})();
