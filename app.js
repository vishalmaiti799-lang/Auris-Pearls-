import {
  HERO_VIDEO_PATH,
  CRAFT_VIDEO_PATH,
  EDITORIAL_MEDIA,
  MASONRY_CATEGORIES,
  FLOATING_CATALOGUE,
  CATEGORIES,
  GEMSTONES,
  COLLECTIONS as LOCAL_COLLECTIONS,
  PRODUCTS as LOCAL_PRODUCTS,
} from './data/catalog.js';
import { store } from './state/store.js';
import { isShopifyConfigured, getShopifyAccountUrl } from './config/shopify.config.js';
import { createShopifyCheckout, fetchShopifyCatalogue } from './services/shopify.js';

let PRODUCTS = [...LOCAL_PRODUCTS];
let COLLECTIONS = [...LOCAL_COLLECTIONS];

const appRoot = document.getElementById('app-root');
const backdrop = document.getElementById('backdrop');
const siteHeader = document.getElementById('site-header');

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ==========================================================================
   Sticky Header Scroll Effect
   ========================================================================== */
window.addEventListener(
  'scroll',
  () => {
    siteHeader?.classList.toggle('scrolled', window.scrollY > 36);
  },
  { passive: true }
);

/* ==========================================================================
   Hero Video & Discreet Sound Controller (Hero-Only, Never in Header)
   ========================================================================== */
function syncSoundUI() {
  const heroPill = document.getElementById('hero-sound-pill');
  const video = document.getElementById('hero-video');
  const on = store.soundEnabled;

  if (heroPill) {
    heroPill.textContent = on ? 'SOUND: ON' : 'SOUND: OFF';
    heroPill.setAttribute('aria-pressed', String(on));
  }
  if (video) {
    video.muted = !on;
    if (on && video.paused) {
      video.play().catch(() => {
        store.setSoundEnabled(false);
        if (heroPill) {
          heroPill.textContent = 'SOUND: OFF';
          heroPill.setAttribute('aria-pressed', 'false');
        }
        video.muted = true;
      });
    }
  }
}

function toggleSound() {
  store.setSoundEnabled(!store.soundEnabled);
  syncSoundUI();
}

/* ==========================================================================
   Scroll Reveal Observer
   ========================================================================== */
function initRevealObserver() {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('visible'));
    return;
  }
  const obs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );
  els.forEach((el) => obs.observe(el));
}

function initLazyVideos() {
  const vids = document.querySelectorAll('video[data-src]');
  if (!vids.length) return;
  const loadVideo = (v) => {
    if (!v.getAttribute('src') && v.dataset.src) {
      v.setAttribute('src', v.dataset.src);
      v.removeAttribute('data-src');
      v.load();
      v.play().catch(() => {});
    }
  };
  if (!('IntersectionObserver' in window)) {
    vids.forEach(loadVideo);
    return;
  }
  const vObs = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          loadVideo(entry.target);
          vObs.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '250px 0px' }
  );
  vids.forEach((v) => vObs.observe(v));
}

/* ==========================================================================
   Reusable Product Card
   ========================================================================== */
function renderProductCard(product) {
  const wished = store.isWishlisted(product.id);
  const imgSrc = product.images?.[0] || '';
  return `
    <article class="product-card reveal">
      <div class="product-img-wrap">
        <a href="#/product/${encodeURIComponent(product.id)}">
          ${imgSrc ? `<img src="${esc(imgSrc)}" alt="${esc(product.name)}" loading="lazy" decoding="async" />` : ''}
        </a>
        <button class="product-wishlist-btn ${wished ? 'active' : ''}" data-wishlist="${esc(product.id)}" aria-label="Toggle wishlist for ${esc(product.name)}">
          &#9829;
        </button>
      </div>
      <div class="product-info">
        <a href="#/product/${encodeURIComponent(product.id)}" class="product-title">${esc(product.name)}</a>
        <div class="product-price">${esc(product.priceDisplay)}</div>
        <div class="product-actions">
          <button class="btn-card" data-quickview="${esc(product.id)}">Quick View</button>
          <button class="btn-card btn-card-primary" data-addcart="${esc(product.id)}" ${product.inStock ? '' : 'disabled'}>
            ${product.inStock ? 'Add to Bag' : 'Unavailable'}
          </button>
        </div>
      </div>
    </article>
  `;
}

/* ==========================================================================
   Reusable Horizontal Category Filter Strip (Feature 2)
   ========================================================================== */
function renderCategoryFilterStrip(activeCat = 'all', { withFilterToggle = false, listId = 'cat-scroll-list' } = {}) {
  const pills = MASONRY_CATEGORIES.map(
    (cat) => `
      <button
        type="button"
        class="cat-pill ${activeCat === cat.id ? 'active' : ''}"
        data-cat-pill="${esc(cat.id)}"
        aria-pressed="${activeCat === cat.id}"
      >
        <img src="${esc(cat.image)}" alt="" class="cat-pill-thumb" loading="lazy" />
        <span>${esc(cat.name)}</span>
      </button>
    `
  ).join('');

  return `
    <div class="cat-filter-strip" role="navigation" aria-label="Filter jewellery by category">
      <div class="cat-scroll-list" id="${esc(listId)}">
        <button
          type="button"
          class="cat-pill ${activeCat === 'all' ? 'active' : ''}"
          data-cat-pill="all"
          aria-pressed="${activeCat === 'all'}"
        >
          <span class="cat-pill-all-dot">All</span>
          <span>All Jewellery</span>
        </button>
        ${pills}
      </div>
      ${
        withFilterToggle
          ? `<button type="button" class="filter-toggle-btn" id="filter-panel-toggle" aria-expanded="false">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
                <path d="M4 6h16M7 12h10M10 18h4"/>
              </svg>
              <span>Filters</span>
            </button>`
          : `<a href="#/shop-all" class="filter-toggle-btn">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
                <path d="M4 6h16M7 12h10M10 18h4"/>
              </svg>
              <span>Filters</span>
            </a>`
      }
    </div>
  `;
}

/* ==========================================================================
   HOMEPAGE (14 Sections — Light Luxury Identity)
   ========================================================================== */
function renderHomePage() {
  const bestSellers = PRODUCTS.filter((p) => p.bestSeller);
  const carouselProducts = bestSellers.length >= 4 ? bestSellers.concat(PRODUCTS.filter((p) => !p.bestSeller)).slice(0, 8) : PRODUCTS.slice(0, 8);
  const primaryCraft = EDITORIAL_MEDIA.craftsmanship[0];
  const sideCraft = EDITORIAL_MEDIA.craftsmanship.slice(1);

  appRoot.innerHTML = `
    <!-- 2. Full-Width Clean Hero Video (No Text Overlay) -->
    <section class="hero-section" aria-label="AURIS & PEARL Hero Film">
      <video
        id="hero-video"
        class="hero-video"
        autoplay
        loop
        muted
        playsinline
        preload="metadata"
        poster="Jewellery Assets/pexels-photo-29986280.jpg"
      >
        <source src="${esc(HERO_VIDEO_PATH)}" type="video/mp4" />
      </video>
      <button
        class="hero-sound-pill"
        id="hero-sound-pill"
        type="button"
        aria-pressed="${store.soundEnabled}"
        aria-label="Toggle hero video sound"
      >
        ${store.soundEnabled ? 'SOUND: ON' : 'SOUND: OFF'}
      </button>
    </section>

    <!-- 3. Shop by Category — Moving Jewellery Posters + Masonry Grid -->
    <section class="section-pad section-ivory">
      <div class="container">
        <div class="section-header reveal">
          <span class="eyebrow">Curated Silhouettes</span>
          <h2>Shop by Category</h2>
          <p>Explore fine rings, earrings, pendants, chains, bracelets, necklaces, bangles, gold coins, and watch accessories.</p>
        </div>

        <div class="moving-posters-viewport reveal" aria-label="Moving Jewellery Category Posters">
          <div class="moving-posters-track">
            ${[...MASONRY_CATEGORIES, ...MASONRY_CATEGORIES]
              .map(
                (cat, idx) => `
              <a href="#/category/${esc(cat.id)}" class="moving-poster-card ${cat.size === 'tall' ? 'poster-tall' : cat.size === 'wide' ? 'poster-wide' : ''}" ${idx >= MASONRY_CATEGORIES.length ? 'aria-hidden="true" tabindex="-1"' : ''}>
                <img src="${esc(cat.image)}" alt="${esc(cat.name)}" loading="lazy" decoding="async" />
                <div class="moving-poster-overlay">
                  <h3>${esc(cat.name)}</h3>
                  <span>${esc(cat.subtitle)} &rarr;</span>
                </div>
              </a>
            `
              )
              .join('')}
          </div>
        </div>

        <div style="margin-top:34px;" id="home-browse-section">
          <div id="home-cat-strip-wrap">
            ${renderCategoryFilterStrip('all', { withFilterToggle: false, listId: 'home-cat-scroll-list' })}
          </div>
        </div>
      </div>
    </section>

    <!-- 4. Two Premium Promotional Collection Banners -->
    <section class="section-pad section-beige">
      <div class="container">
        <div class="promo-split-grid reveal">
          <a href="#/collection/dreams-collection" class="promo-banner-card">
            <img src="Jewellery Assets/pexels-photo-29986280.jpg" alt="Popular Fine Jewellery" loading="lazy" />
            <div class="promo-banner-overlay">
              <h3>Unveil the Essence of Exquisite Jewellery</h3>
              <span class="promo-banner-pill">Discover Popular Jewellery</span>
            </div>
          </a>
          <a href="#/collection/wedding-collection" class="promo-banner-card">
            <img src="Jewellery Assets/pexels-the-glorious-studio-3584518-29245549.jpg" alt="Wedding Fine Jewellery" loading="lazy" />
            <div class="promo-banner-overlay">
              <h3>Revel in Timeless Grace &amp; Elegance</h3>
              <span class="promo-banner-pill">Discover Wedding Jewellery</span>
            </div>
          </a>
        </div>
      </div>
    </section>

    <!-- 5. Best Sellers Section with Horizontal Product Carousel -->
    <section class="section-pad section-ivory">
      <div class="container">
        <div class="carousel-header-row reveal">
          <div>
            <span class="eyebrow" style="margin-bottom:6px;">Signature Creations</span>
            <h2>Best Sellers</h2>
          </div>
          <a href="#/shop-all" style="font-size:0.78rem;letter-spacing:0.14em;text-transform:uppercase;border-bottom:1px solid var(--color-charcoal);padding-bottom:3px;">All Products</a>
        </div>
        <div class="carousel-wrap reveal">
          <button type="button" class="carousel-nav-btn carousel-prev" id="bs-prev" aria-label="Previous best sellers">&lsaquo;</button>
          <div class="carousel-track" id="bs-track">
            ${carouselProducts.map(renderProductCard).join('')}
          </div>
          <button type="button" class="carousel-nav-btn carousel-next" id="bs-next" aria-label="Next best sellers">&rsaquo;</button>
        </div>
      </div>
    </section>

    <!-- 6. Floating Editorial Collection Posters -->
    <section class="section-pad section-beige">
      <div class="container">
        <div class="section-header reveal">
          <span class="eyebrow">Featured Collections</span>
          <h2>Editorial Collection Posters</h2>
          <p>Distinctive high-jewellery collections crafted around rare gemstones and refined silhouettes.</p>
        </div>
        <div class="floating-catalogue-grid reveal">
          ${FLOATING_CATALOGUE.map(
            (banner) => `
            <a href="${esc(banner.link)}" class="floating-banner layout-${esc(banner.layout)}">
              <img src="${esc(banner.image)}" alt="${esc(banner.title)}" loading="lazy" />
              <div class="floating-banner-overlay">
                <span class="floating-banner-eyebrow">${esc(banner.eyebrow)}</span>
                <h3>${esc(banner.title)}</h3>
                <p>${esc(banner.description)}</p>
                <span class="floating-banner-cta">Explore Collection &rarr;</span>
              </div>
            </a>
          `
          ).join('')}
        </div>
      </div>
    </section>

    <!-- 7. Custom Your Jewellery Now Promotional Section -->
    <section class="custom-banner-section">
      <img src="Jewellery Assets/b855d2bbd7ab582b9d83554e05251d76.jpg" alt="Custom Jewellery Making at Bench" loading="lazy" />
      <div class="custom-banner-content reveal">
        <span class="eyebrow" style="color:var(--color-champagne);">Bespoke Atelier</span>
        <h2>Custom Your Jewellery Now</h2>
        <p>
          Collaborate with our Jaipur atelier to create fine jewellery as unique as your story—tailored around your preferred gemstone, silhouette, and occasion.
        </p>
        <a href="#/custom-jewellery" class="promo-banner-pill">Shop Now</a>
      </div>
    </section>

    <!-- 8. Jewellery Making / Our Craftsmanship Video Section -->
    <section class="section-pad section-ivory">
      <div class="container">
        <div class="section-header reveal">
          <span class="eyebrow">Crafted with Precision &bull; Inspired by Heritage</span>
          <h2>Our Craftsmanship</h2>
          <p>Inside the making of fine jewellery—honouring patience, flame work, and traditional hand-finishing.</p>
        </div>

        <div class="craft-video-shell reveal">
          <div class="craft-video-grid">
            <div class="craft-video-media">
              <video
                data-src="${esc(CRAFT_VIDEO_PATH)}"
                poster="${esc(primaryCraft.image)}"
                autoplay
                muted
                loop
                playsinline
                preload="none"
                aria-label="Jewellery making and manufacturing process video"
              ></video>
            </div>
            <div class="craft-video-copy">
              <span class="eyebrow">Behind the Bench</span>
              <h3>From Raw Form to Luminous Finish</h3>
              <p>
                Witness the discipline behind fine jewellery making—where shaping, torch work, stone setting, and hand-finishing unite to bring each design to life.
              </p>
              <p style="font-size:0.84rem;">
                Rooted in our family's connection to Jaipur craftsmanship, every detail reflects lasting dedication to quality.
              </p>
              <div>
                <a href="#/craftsmanship" class="btn-luxury">Explore Craftsmanship</a>
              </div>
            </div>
          </div>
        </div>

        <div class="craft-grid reveal">
          <div class="craft-card">
            <div class="craft-card-media">
              <img src="${esc(primaryCraft.image)}" alt="${esc(primaryCraft.title)}" loading="lazy" />
            </div>
            <div class="craft-card-body">
              <h3>${esc(primaryCraft.title)}</h3>
              <p>${esc(primaryCraft.caption)}</p>
            </div>
          </div>
          <div class="craft-side-stack">
            ${sideCraft
              .map(
                (item) => `
              <div class="craft-card">
                <div class="craft-card-media" style="min-height:200px;">
                  <img src="${esc(item.image)}" alt="${esc(item.title)}" loading="lazy" />
                </div>
                <div class="craft-card-body">
                  <h3>${esc(item.title)}</h3>
                  <p>${esc(item.caption)}</p>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    </section>

    <!-- 9. Engagement & Wedding Collection Banners -->
    <section class="section-pad section-beige">
      <div class="container">
        <div class="promo-split-grid reveal">
          <a href="#/collection/engagement-collection" class="promo-banner-card" style="min-height:420px;">
            <img src="Jewellery Assets/tRJSuuTZrv_SJ9Xw4PpyDAvEa-y2hPgtfmenEP0D30yBzJaVevaVKcWf62AsYMfyrFeQ_Gxz1DI0rdp0-CKLwl5r8pyaTrZhdamhAv-hlaz-ii_kWVHUKFFT0DpnOQxsn7zbzj0JoyQdFTpVcuDbZ7I_tFWWDRwf_adyaOCapjXRIYFre0mFjuIu5WuEOE-V.jfif" alt="Engagement Collection" loading="lazy" />
            <div class="promo-banner-overlay">
              <h3>Engagement Collection</h3>
              <span class="promo-banner-pill">View Collection</span>
            </div>
          </a>
          <a href="#/collection/wedding-collection" class="promo-banner-card" style="min-height:420px;">
            <img src="Jewellery Assets/1wCJrYGic0uHgk0vlOWSJp7DbKpMFD9ftbspalUun0KmRyfH2ef-pYa_zftiK1AmMOzCfKgJhs2crodm1SWVQnRGaapCEgaxQybt9ZCAEZ2ibRzOLDDVkhDbSJlk7DC0LYlOw_jp4mHiThmvYczZo2evmLyT750CNshCplcVIn7kVUT6w0cnuKWQoiHAkpxg.jfif" alt="Wedding Collection" loading="lazy" />
            <div class="promo-banner-overlay">
              <h3>Wedding Collection</h3>
              <span class="promo-banner-pill">View Collection</span>
            </div>
          </a>
        </div>
      </div>
    </section>

    <!-- 10. Three Service Highlights -->
    <section class="section-pad section-ivory">
      <div class="container">
        <div class="service-grid reveal">
          <div class="service-item">
            <div class="service-icon" aria-hidden="true">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="m9 12 2 2 4-4"/></svg>
            </div>
            <h3>Safe Return Process</h3>
            <p>Clear and protected return assistance in line with our official store policy.</p>
          </div>
          <div class="service-item">
            <div class="service-icon" aria-hidden="true">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1" y="5" width="14" height="11" rx="1"/><path d="M15 9h4l3 3v4h-7V9z"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>
            </div>
            <h3>Fast Delivery</h3>
            <p>Insured dispatch and timely delivery coordinated through Shopify Checkout.</p>
          </div>
          <div class="service-item">
            <div class="service-icon" aria-hidden="true">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="m12 3 2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7l-4-3.9 5.5-.8L12 3z"/></svg>
            </div>
            <h3>Quality Products</h3>
            <p>Hand-finished fine jewellery shaped by traditional Jaipur craftsmanship.</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 11. Customer Testimonials Section -->
    <section class="section-pad section-beige">
      <div class="container">
        <div class="testimonials-grid reveal">
          <div>
            <span class="eyebrow">Verified Voices</span>
            <h2 class="serif-heading" style="font-size:2.4rem;margin-bottom:14px;">From our Customers</h2>
            <p style="font-size:0.9rem;color:var(--color-charcoal-soft);">
              Authentic stories from clients wearing AURIS &amp; PEARL pieces will be showcased here as verified reviews are collected through Shopify.
            </p>
          </div>
          <div class="testimonial-photo">
            <img src="Jewellery Assets/7gs-RFHDMsEQf2ebhVLJIGNxZ304od7TYUr1-oizxBnJoGH8PdxcPh2jtPJNQlhVhYR4klDNkja62JtJGKHA6V0CNoxW2cvkcv5RE6bqnMTvejk1cPXSYqilkMyujQjhP7Aowc9aW5cu7kroxRVTua5b8Q9aMHk-T7jY7FhDtfDu7hQ4TXsKUvOw_YSIFnSK.jfif" alt="AURIS &amp; PEARL Client Style" loading="lazy" />
          </div>
          <div style="background:var(--color-ivory-pure);border:var(--border-hairline);border-radius:14px;padding:30px;">
            <p style="font-family:var(--font-serif);font-size:1.25rem;color:var(--color-charcoal);margin-bottom:16px;">
              "Verified customer reviews coming soon."
            </p>
            <p style="font-size:0.84rem;color:var(--color-charcoal-soft);margin-bottom:20px;">
              We publish only genuine client reviews—connect your Shopify review app (such as Judge.me or Shopify Reviews) to display customer testimonials with previous and next navigation.
            </p>
            <div style="display:flex;gap:10px;">
              <a href="#/contact" class="btn-luxury btn-luxury-outline" style="padding:9px 20px;">Share Your Experience</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 12. Premium Newsletter Subscription Banner -->
    <section class="section-pad section-ivory">
      <div class="container">
        <div class="newsletter-banner reveal">
          <img src="Jewellery Assets/pexels-photo-31642922.jpg" alt="AURIS &amp; PEARL Newsletter" loading="lazy" />
          <div class="newsletter-banner-inner">
            <span class="eyebrow" style="color:var(--color-champagne);">Private Invitations</span>
            <h2>Subscribe to Our Newsletter</h2>
            <p>Be the first to know about new collections, private launches, and Jaipur atelier releases.</p>
            <form class="newsletter-form" id="newsletter-form" style="margin-top:22px;">
              <input type="email" id="newsletter-email" placeholder="Enter your email address" required style="border-radius:999px;padding:13px 20px;" />
              <button type="submit" class="promo-banner-pill" style="border:none;">Subscribe</button>
            </form>
            <p id="newsletter-msg" style="margin-top:12px;font-size:0.84rem;color:var(--color-champagne);"></p>
          </div>
        </div>
      </div>
    </section>
  `;

  document.getElementById('hero-sound-pill')?.addEventListener('click', toggleSound);

  // Best Sellers carousel prev/next arrows
  const bsTrack = document.getElementById('bs-track');
  document.getElementById('bs-prev')?.addEventListener('click', () => {
    bsTrack?.scrollBy({ left: -320, behavior: 'smooth' });
  });
  document.getElementById('bs-next')?.addEventListener('click', () => {
    bsTrack?.scrollBy({ left: 320, behavior: 'smooth' });
  });

  // Wire homepage horizontal category pills to navigate to category page
  const homeStrip = document.getElementById('home-cat-strip-wrap');
  homeStrip?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-cat-pill]');
    if (!pill) return;
    const catId = pill.dataset.catPill;
    window.location.hash = catId === 'all' ? '#/shop-all' : `#/category/${catId}`;
  });

  document.getElementById('newsletter-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('newsletter-email').value.trim();
    if (email) {
      document.getElementById('newsletter-msg').textContent = `Thank you. ${email} has been noted for our private list. (Connect Shopify Email or Klaviyo to persist subscriptions.)`;
      e.target.reset();
    }
  });

  syncSoundUI();
  initRevealObserver();
  initLazyVideos();
}

/* ==========================================================================
   CATALOGUE / CATEGORY / GEMSTONE / COLLECTION PAGES
   Dynamic filters rendered ONLY when supported by actual product data
   ========================================================================== */
function getUniqueValues(list, key) {
  return [...new Set(list.map((p) => p[key]).filter(Boolean))];
}

function productMatchesCategory(product, catId) {
  if (catId === 'all') return true;
  if (product.category === catId) return true;
  return Array.isArray(product.categories) && product.categories.includes(catId);
}

function renderCataloguePage({
  title,
  description,
  initialCategory = 'all',
  initialGemstone = 'all',
  initialCollection = 'all',
  onlyNew = false,
  onlyBestSellers = false,
}) {
  const numericPrices = PRODUCTS.map((p) => p.price).filter((n) => typeof n === 'number');
  const maxCatalogPrice = numericPrices.length ? Math.max(...numericPrices, 250000) : 250000;

  const purityOptions = [...new Set(['9K', '14K', '18K', '22K', ...getUniqueValues(PRODUCTS, 'purity')])];
  const typeOptions = [
    { id: 'earrings', label: 'Earrings' },
    { id: 'rings', label: 'Rings' },
    { id: 'pendants', label: 'Pendants' },
    { id: 'necklaces', label: 'Necklaces' },
    { id: 'bracelets', label: 'Bracelets' },
    { id: 'chains', label: 'Chains' },
    { id: 'bangles', label: 'Bangles' },
  ];
  const metalOptions = [...new Set(['Yellow Gold', 'Rose Gold', 'White Gold', 'Platinum', ...getUniqueValues(PRODUCTS, 'metal')])];

  const filterState = {
    types: initialCategory !== 'all' ? [initialCategory] : [],
    purities: [],
    metals: [],
    gemstone: initialGemstone,
    collection: initialCollection,
    availability: 'all',
    minPrice: 0,
    maxPrice: maxCatalogPrice,
    sort: 'featured',
  };

  appRoot.innerHTML = `
    <section class="page-banner">
      <div class="container">
        <span class="eyebrow">AURIS &amp; PEARL</span>
        <h1>${esc(title)}</h1>
        <p style="color:var(--color-charcoal-soft);max-width:620px;margin:0 auto;">${esc(description)}</p>
      </div>
    </section>
    <section class="section-pad" style="padding-top:20px;">
      <div class="container">
        <div id="catalogue-cat-strip-wrap">
          ${renderCategoryFilterStrip(initialCategory, { withFilterToggle: false, listId: 'catalogue-cat-scroll-list' })}
        </div>

        <div class="catalogue-layout">
          <aside class="filter-sidebar" id="filter-sidebar" aria-label="Product Filters">
            <div class="filter-sidebar-header">
              <h2>Filters</h2>
              <div style="display:flex;gap:12px;align-items:center;">
                <button type="button" class="filter-reset-btn" id="filter-reset-btn">Reset</button>
                <button type="button" class="close-btn mobile-filter-btn" id="filter-drawer-close" aria-label="Close filters" style="font-size:1.5rem;">&times;</button>
              </div>
            </div>

            <div class="filter-group-acc" data-acc>
              <button type="button" class="filter-acc-btn" aria-expanded="true">
                <span>Price</span><span>&minus;</span>
              </button>
              <div class="filter-acc-body">
                <div class="price-inputs-row">
                  <div class="price-input-box">
                    <label for="price-min-input">Min (&#8377;)</label>
                    <input type="number" id="price-min-input" min="0" max="${maxCatalogPrice}" value="0" step="1000" />
                  </div>
                  <div class="price-input-box">
                    <label for="price-max-input">Max (&#8377;)</label>
                    <input type="number" id="price-max-input" min="0" max="${maxCatalogPrice}" value="${maxCatalogPrice}" step="1000" />
                  </div>
                </div>
                <div class="dual-range-wrap">
                  <input type="range" id="price-min-range" min="0" max="${maxCatalogPrice}" value="0" step="1000" aria-label="Minimum price slider" />
                  <input type="range" id="price-max-range" min="0" max="${maxCatalogPrice}" value="${maxCatalogPrice}" step="1000" aria-label="Maximum price slider" />
                </div>
                <div class="price-range-display" id="price-range-display">
                  <span>&#8377;0</span><span>&#8377;${maxCatalogPrice.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            <div class="filter-group-acc" data-acc>
              <button type="button" class="filter-acc-btn" aria-expanded="true">
                <span>Gold Purity</span><span>&minus;</span>
              </button>
              <div class="filter-acc-body">
                ${purityOptions
                  .map(
                    (pur) => `
                  <label class="filter-check-label">
                    <input type="checkbox" data-filter-purity="${esc(pur)}" />
                    <span>${esc(pur)}</span>
                  </label>
                `
                  )
                  .join('')}
              </div>
            </div>

            <div class="filter-group-acc" data-acc>
              <button type="button" class="filter-acc-btn" aria-expanded="true">
                <span>Type</span><span>&minus;</span>
              </button>
              <div class="filter-acc-body">
                ${typeOptions
                  .map(
                    (t) => `
                  <label class="filter-check-label">
                    <input type="checkbox" data-filter-type="${esc(t.id)}" ${filterState.types.includes(t.id) ? 'checked' : ''} />
                    <span>${esc(t.label)}</span>
                  </label>
                `
                  )
                  .join('')}
              </div>
            </div>

            <div class="filter-group-acc" data-acc>
              <button type="button" class="filter-acc-btn" aria-expanded="true">
                <span>Metal</span><span>&minus;</span>
              </button>
              <div class="filter-acc-body">
                ${metalOptions
                  .map(
                    (m) => `
                  <label class="filter-check-label">
                    <input type="checkbox" data-filter-metal="${esc(m)}" />
                    <span>${esc(m)}</span>
                  </label>
                `
                  )
                  .join('')}
              </div>
            </div>

            <div class="filter-group-acc collapsed" data-acc>
              <button type="button" class="filter-acc-btn" aria-expanded="false">
                <span>Gemstone &amp; Collection</span><span>+</span>
              </button>
              <div class="filter-acc-body">
                <select id="filter-gemstone" class="filter-select" aria-label="Filter by gemstone">
                  <option value="all">All Gemstones</option>
                  ${GEMSTONES.map((g) => `<option value="${esc(g.id)}" ${g.id === initialGemstone ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}
                </select>
                <select id="filter-collection" class="filter-select" aria-label="Filter by collection">
                  <option value="all">All Collections</option>
                  ${COLLECTIONS.map((col) => `<option value="${esc(col.id)}" ${col.id === initialCollection ? 'selected' : ''}>${esc(col.name)}</option>`).join('')}
                </select>
                <select id="filter-availability" class="filter-select" aria-label="Filter by availability">
                  <option value="all">All Availability</option>
                  <option value="in-stock">Available</option>
                </select>
              </div>
            </div>
          </aside>

          <div>
            <div class="catalogue-toolbar">
              <div style="display:flex;align-items:center;gap:12px;">
                <button type="button" class="filter-toggle-btn mobile-filter-btn" id="mobile-filter-open">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
                  <span>Filters</span>
                </button>
                <span class="filter-results-count" id="results-count"></span>
              </div>
              <select id="sort-select" class="filter-select" aria-label="Sort products">
                <option value="featured">Sort: Featured</option>
                <option value="newest">Sort: Newest</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
            <div class="active-filter-chips" id="active-filter-chips"></div>
            <div class="grid-3" id="catalogue-grid"></div>
          </div>
        </div>
      </div>
    </section>
  `;

  function renderChips() {
    const chipsEl = document.getElementById('active-filter-chips');
    if (!chipsEl) return;
    const chips = [];
    filterState.types.forEach((t) => chips.push(`<span class="active-chip">Type: ${esc(t.replace(/-/g, ' '))}</span>`));
    filterState.purities.forEach((p) => chips.push(`<span class="active-chip">Purity: ${esc(p)}</span>`));
    filterState.metals.forEach((m) => chips.push(`<span class="active-chip">Metal: ${esc(m)}</span>`));
    if (filterState.gemstone !== 'all') chips.push(`<span class="active-chip">Gemstone: ${esc(filterState.gemstone.replace(/-/g, ' '))}</span>`);
    if (filterState.collection !== 'all') chips.push(`<span class="active-chip">Collection: ${esc(filterState.collection.replace(/-/g, ' '))}</span>`);
    if (filterState.minPrice > 0 || filterState.maxPrice < maxCatalogPrice) {
      chips.push(`<span class="active-chip">Price: &#8377;${filterState.minPrice.toLocaleString('en-IN')} – &#8377;${filterState.maxPrice.toLocaleString('en-IN')}</span>`);
    }
    chipsEl.innerHTML = chips.join('');
  }

  function applyFilters() {
    let list = PRODUCTS.filter((p) => {
      if (onlyNew && !p.isNew) return false;
      if (onlyBestSellers && !p.bestSeller) return false;
      if (filterState.types.length && !filterState.types.some((t) => productMatchesCategory(p, t))) return false;
      if (filterState.purities.length && !filterState.purities.some((pur) => (p.purity || '').toLowerCase() === pur.toLowerCase())) return false;
      if (filterState.metals.length && !filterState.metals.some((m) => (p.metal || '').toLowerCase() === m.toLowerCase())) return false;
      if (filterState.gemstone !== 'all' && p.gemstone !== filterState.gemstone) return false;
      if (filterState.collection !== 'all' && p.collection !== filterState.collection && !(p.collections || []).includes(filterState.collection)) return false;
      if (filterState.availability === 'in-stock' && !p.inStock) return false;
      if (filterState.minPrice > 0 || filterState.maxPrice < maxCatalogPrice) {
        if (typeof p.price !== 'number') return false;
        if (p.price < filterState.minPrice || p.price > filterState.maxPrice) return false;
      }
      return true;
    });

    if (filterState.sort === 'newest') list = [...list].sort((a, b) => Number(b.isNew) - Number(a.isNew));
    if (filterState.sort === 'price-asc') list = [...list].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    if (filterState.sort === 'price-desc') list = [...list].sort((a, b) => (b.price ?? -1) - (a.price ?? -1));

    const countEl = document.getElementById('results-count');
    if (countEl) countEl.textContent = `${list.length} ${list.length === 1 ? 'Piece' : 'Pieces'}`;
    renderChips();

    const grid = document.getElementById('catalogue-grid');
    grid.innerHTML = list.length
      ? list.map(renderProductCard).join('')
      : `<div class="empty-state">
          <p style="margin-bottom:14px;color:var(--color-charcoal-soft);">No pieces match the selected filters. Reset filters or sync additional inventory from Shopify.</p>
          <button type="button" class="btn-luxury btn-luxury-outline" id="empty-reset-btn">RESET FILTERS</button>
        </div>`;
    document.getElementById('empty-reset-btn')?.addEventListener('click', () => document.getElementById('filter-reset-btn')?.click());
    initRevealObserver();
  }

  // Accordion expand/collapse
  document.querySelectorAll('.filter-acc-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const acc = btn.closest('[data-acc]');
      const collapsed = acc.classList.toggle('collapsed');
      btn.setAttribute('aria-expanded', String(!collapsed));
      btn.querySelector('span:last-child').textContent = collapsed ? '+' : '−';
    });
  });

  // Dual-range price sync
  const minIn = document.getElementById('price-min-input');
  const maxIn = document.getElementById('price-max-input');
  const minRg = document.getElementById('price-min-range');
  const maxRg = document.getElementById('price-max-range');
  const priceDisp = document.getElementById('price-range-display');
  const syncPrice = (minV, maxV) => {
    const lo = Math.max(0, Math.min(Number(minV) || 0, Number(maxV) || maxCatalogPrice));
    const hi = Math.min(maxCatalogPrice, Math.max(lo, Number(maxV) || maxCatalogPrice));
    filterState.minPrice = lo;
    filterState.maxPrice = hi;
    minIn.value = lo;
    maxIn.value = hi;
    minRg.value = lo;
    maxRg.value = hi;
    priceDisp.innerHTML = `<span>&#8377;${lo.toLocaleString('en-IN')}</span><span>&#8377;${hi.toLocaleString('en-IN')}</span>`;
    applyFilters();
  };
  minRg?.addEventListener('input', () => syncPrice(minRg.value, maxRg.value));
  maxRg?.addEventListener('input', () => syncPrice(minRg.value, maxRg.value));
  minIn?.addEventListener('change', () => syncPrice(minIn.value, maxIn.value));
  maxIn?.addEventListener('change', () => syncPrice(minIn.value, maxIn.value));

  // Checkbox filters
  const sidebar = document.getElementById('filter-sidebar');
  sidebar?.addEventListener('change', (e) => {
    const t = e.target.closest('[data-filter-type]');
    if (t) {
      const val = t.dataset.filterType;
      filterState.types = t.checked ? [...new Set([...filterState.types, val])] : filterState.types.filter((x) => x !== val);
      applyFilters();
      return;
    }
    const pur = e.target.closest('[data-filter-purity]');
    if (pur) {
      const val = pur.dataset.filterPurity;
      filterState.purities = pur.checked ? [...new Set([...filterState.purities, val])] : filterState.purities.filter((x) => x !== val);
      applyFilters();
      return;
    }
    const met = e.target.closest('[data-filter-metal]');
    if (met) {
      const val = met.dataset.filterMetal;
      filterState.metals = met.checked ? [...new Set([...filterState.metals, val])] : filterState.metals.filter((x) => x !== val);
      applyFilters();
    }
  });

  document.getElementById('filter-gemstone')?.addEventListener('change', (e) => {
    filterState.gemstone = e.target.value;
    applyFilters();
  });
  document.getElementById('filter-collection')?.addEventListener('change', (e) => {
    filterState.collection = e.target.value;
    applyFilters();
  });
  document.getElementById('filter-availability')?.addEventListener('change', (e) => {
    filterState.availability = e.target.value;
    applyFilters();
  });
  document.getElementById('sort-select')?.addEventListener('change', (e) => {
    filterState.sort = e.target.value;
    applyFilters();
  });

  // Reset button
  document.getElementById('filter-reset-btn')?.addEventListener('click', () => {
    filterState.types = [];
    filterState.purities = [];
    filterState.metals = [];
    filterState.gemstone = 'all';
    filterState.collection = 'all';
    filterState.availability = 'all';
    filterState.sort = 'featured';
    sidebar.querySelectorAll('input[type="checkbox"]').forEach((cb) => (cb.checked = false));
    document.getElementById('filter-gemstone').value = 'all';
    document.getElementById('filter-collection').value = 'all';
    document.getElementById('filter-availability').value = 'all';
    document.getElementById('sort-select').value = 'featured';
    document.querySelectorAll('#catalogue-cat-strip-wrap [data-cat-pill]').forEach((btn) => {
      const isAll = btn.dataset.catPill === 'all';
      btn.classList.toggle('active', isAll);
      btn.setAttribute('aria-pressed', String(isAll));
    });
    syncPrice(0, maxCatalogPrice);
  });

  // Mobile slide-out drawer
  document.getElementById('mobile-filter-open')?.addEventListener('click', () => {
    sidebar?.classList.add('open');
    backdrop.classList.add('open');
  });
  document.getElementById('filter-drawer-close')?.addEventListener('click', () => {
    sidebar?.classList.remove('open');
    backdrop.classList.remove('open');
  });
  backdrop.addEventListener('click', () => sidebar?.classList.remove('open'));

  // Horizontal category pills
  const catStrip = document.getElementById('catalogue-cat-strip-wrap');
  catStrip?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-cat-pill]');
    if (!pill) return;
    const catId = pill.dataset.catPill;
    catStrip.querySelectorAll('[data-cat-pill]').forEach((btn) => {
      const isActive = btn === pill;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
    filterState.types = catId === 'all' ? [] : [catId];
    sidebar.querySelectorAll('[data-filter-type]').forEach((cb) => {
      cb.checked = filterState.types.includes(cb.dataset.filterType);
    });
    applyFilters();
  });

  applyFilters();
}

/* ==========================================================================
   INDIVIDUAL PRODUCT PAGE (Zoom Gallery, Matching Video, Real Variants)
   ========================================================================== */
function renderProductPage(productId) {
  const decodedId = decodeURIComponent(productId || '');
  const product = PRODUCTS.find((p) => p.id === decodedId || p.handle === decodedId);
  if (!product) {
    appRoot.innerHTML = `<div class="container section-pad" style="text-align:center;"><h2>Piece not found.</h2><a href="#/shop-all" class="btn-luxury" style="margin-top:20px;">Browse Shop All</a></div>`;
    return;
  }

  const related = PRODUCTS.filter(
    (p) => p.id !== product.id && (p.category === product.category || (product.gemstone && p.gemstone === product.gemstone))
  ).slice(0, 4);

  const variants = product.variants?.length
    ? product.variants
    : (product.sizes || ['Standard']).map((title) => ({
        id: product.shopifyVariantId || '',
        title,
        availableForSale: product.inStock,
        price: product.price,
        priceDisplay: product.priceDisplay,
        currencyCode: product.currencyCode || 'INR',
      }));

  let selectedVariant = variants[0];
  let quantity = 1;

  appRoot.innerHTML = `
    <div class="container">
      <div class="pdp-grid">
        <div class="pdp-gallery">
          <div class="pdp-main-img" id="pdp-zoom-box" title="Hover or tap to inspect detail">
            <img id="pdp-main-photo" src="${esc(product.images[0] || '')}" alt="${esc(product.name)}" />
          </div>
          ${
            product.images.length > 1
              ? `<div class="pdp-thumbs">${product.images
                  .map(
                    (img, i) =>
                      `<img src="${esc(img)}" class="pdp-thumb ${i === 0 ? 'active' : ''}" data-thumb="${esc(img)}" alt="${esc(product.name)} view ${i + 1}" />`
                  )
                  .join('')}</div>`
              : ''
          }
          ${
            product.videoUrl
              ? `<div class="pdp-video-wrap">
                  <video src="${esc(product.videoUrl)}" controls muted playsinline preload="metadata"></video>
                </div>`
              : ''
          }
        </div>

        <div>
          <span class="eyebrow">${esc((product.category || '').replace(/-/g, ' '))}</span>
          <h1 class="serif-heading" style="font-size:2.3rem;margin-bottom:10px;">${esc(product.name)}</h1>
          <p id="pdp-price" style="font-size:1.05rem;color:var(--color-gold-deep);margin-bottom:18px;">${esc(selectedVariant.priceDisplay)}</p>
          <p style="color:var(--color-charcoal-soft);margin-bottom:20px;">${esc(product.description)}</p>

          <div class="pdp-specs">
            ${product.gemstoneDetails ? `<div><strong>Gemstone Details:</strong> ${esc(product.gemstoneDetails)}</div>` : ''}
            ${product.metalDetails ? `<div><strong>Metal Details:</strong> ${esc(product.metalDetails)}</div>` : ''}
            ${product.gemstoneColor ? `<div><strong>Stone Colour:</strong> ${esc(product.gemstoneColor)}</div>` : ''}
            <div id="pdp-stock"><strong>Availability:</strong> ${selectedVariant.availableForSale ? 'Available' : 'Currently Unavailable'}</div>
          </div>

          <div>
            <strong style="font-size:0.74rem;letter-spacing:0.16em;text-transform:uppercase;">Option / Size</strong>
            <div class="size-pills">
              ${variants
                .map(
                  (v, idx) =>
                    `<button class="size-pill ${idx === 0 ? 'active' : ''}" data-variant-idx="${idx}">${esc(v.title)}</button>`
                )
                .join('')}
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:16px;margin-bottom:24px;">
            <strong style="font-size:0.74rem;letter-spacing:0.16em;text-transform:uppercase;">Quantity</strong>
            <div class="qty-controls">
              <button id="pdp-qty-minus" aria-label="Decrease quantity">-</button>
              <span id="pdp-qty-val">1</span>
              <button id="pdp-qty-plus" aria-label="Increase quantity">+</button>
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:26px;">
            <button class="btn-luxury" id="pdp-add-cart" ${selectedVariant.availableForSale ? '' : 'disabled'}>ADD TO BAG</button>
            <button class="btn-luxury btn-luxury-outline" id="pdp-buy-now" ${selectedVariant.availableForSale ? '' : 'disabled'}>BUY NOW</button>
            <button class="btn-luxury btn-luxury-outline" data-wishlist="${esc(product.id)}">
              ${store.isWishlisted(product.id) ? 'WISHLISTED' : 'ADD TO WISHLIST'}
            </button>
          </div>

          <details style="margin-bottom:12px;border-bottom:var(--border-hairline);padding-bottom:10px;font-size:0.86rem;">
            <summary style="cursor:pointer;font-weight:500;">Delivery &amp; Insured Shipping</summary>
            <p style="margin-top:8px;color:var(--color-charcoal-soft);">Insured luxury delivery is coordinated upon order confirmation through Shopify checkout.</p>
          </details>
          <details style="border-bottom:var(--border-hairline);padding-bottom:10px;font-size:0.86rem;">
            <summary style="cursor:pointer;font-weight:500;">Returns &amp; Jewellery Care</summary>
            <p style="margin-top:8px;color:var(--color-charcoal-soft);">Store pieces separately in soft pouches away from moisture and perfumes. Return policy terms apply per your Shopify store settings.</p>
          </details>
        </div>
      </div>

      ${
        related.length
          ? `<section class="section-pad" style="padding-top:20px;">
              <div class="section-header"><h2>RELATED PIECES</h2></div>
              <div class="grid-4">${related.map(renderProductCard).join('')}</div>
            </section>`
          : ''
      }
    </div>
  `;

  // Interactive hover zoom
  const zoomBox = document.getElementById('pdp-zoom-box');
  const mainPhoto = document.getElementById('pdp-main-photo');
  zoomBox?.addEventListener('mousemove', (e) => {
    const rect = zoomBox.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    mainPhoto.style.transformOrigin = `${x}% ${y}%`;
    zoomBox.classList.add('zoomed');
  });
  zoomBox?.addEventListener('mouseleave', () => {
    zoomBox.classList.remove('zoomed');
    mainPhoto.style.transformOrigin = 'center center';
  });

  document.querySelectorAll('.pdp-thumb').forEach((thumb) => {
    thumb.addEventListener('click', () => {
      mainPhoto.src = thumb.dataset.thumb;
      document.querySelectorAll('.pdp-thumb').forEach((t) => t.classList.remove('active'));
      thumb.classList.add('active');
    });
  });

  document.querySelectorAll('.size-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      const idx = Number(pill.dataset.variantIdx);
      selectedVariant = variants[idx] || variants[0];
      document.querySelectorAll('.size-pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      document.getElementById('pdp-price').textContent = selectedVariant.priceDisplay;
      document.getElementById('pdp-stock').innerHTML = `<strong>Availability:</strong> ${selectedVariant.availableForSale ? 'Available' : 'Currently Unavailable'}`;
      document.getElementById('pdp-add-cart').disabled = !selectedVariant.availableForSale;
      document.getElementById('pdp-buy-now').disabled = !selectedVariant.availableForSale;
    });
  });

  document.getElementById('pdp-qty-minus')?.addEventListener('click', () => {
    if (quantity > 1) {
      quantity--;
      document.getElementById('pdp-qty-val').textContent = quantity;
    }
  });
  document.getElementById('pdp-qty-plus')?.addEventListener('click', () => {
    quantity++;
    document.getElementById('pdp-qty-val').textContent = quantity;
  });
  document.getElementById('pdp-add-cart')?.addEventListener('click', () => {
    store.addToCart(product, quantity, selectedVariant.title, selectedVariant);
    openDrawer('cart-drawer');
  });
  document.getElementById('pdp-buy-now')?.addEventListener('click', () => {
    store.addToCart(product, quantity, selectedVariant.title, selectedVariant);
    handleCheckout();
  });

  initRevealObserver();
}

/* ==========================================================================
   OUR STORY, OUR CRAFTSMANSHIP & POLICY PAGES
   ========================================================================== */
function renderOurStoryPage() {
  appRoot.innerHTML = `
    <section class="page-banner">
      <div class="container">
        <span class="eyebrow">Jaipur, Rajasthan, India</span>
        <h1>About Us</h1>
        <p style="color:var(--color-charcoal-soft);max-width:640px;margin:0 auto;">Rooted in family craftsmanship, shaped for an international luxury identity.</p>
      </div>
    </section>
    <section class="section-pad">
      <div class="container split-section">
        <div class="split-image">
          <img src="${esc(EDITORIAL_MEDIA.ourStory)}" alt="AURIS &amp; PEARL Jaipur Heritage" />
        </div>
        <div class="split-text">
          <span class="eyebrow">Heritage &amp; Philosophy</span>
          <h2>Quiet Luxury, Grounded in Family Craft</h2>
          <p>
            AURIS &amp; PEARL is rooted in Jaipur, Rajasthan, India. Our family has a deep background in jewellery making—our father is a skilled jewellery artisan (karigar), whose dedication to precision and artistry informs the values of our house.
          </p>
          <p>
            We believe true luxury feels calm, honest, and enduring. By pairing authentic craftsmanship with refined modern silhouettes, AURIS &amp; PEARL creates fine jewellery designed to be worn and cherished around the world.
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:12px;">
            <a href="#/craftsmanship" class="btn-luxury">THE ART OF CRAFTSMANSHIP</a>
            <a href="#/shop-all" class="btn-luxury btn-luxury-outline">EXPLORE JEWELLERY</a>
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderCraftsmanshipPage() {
  const primaryCraft = EDITORIAL_MEDIA.craftsmanship[0];
  appRoot.innerHTML = `
    <section class="page-banner">
      <div class="container">
        <span class="eyebrow">Crafted with Precision &bull; Inspired by Heritage</span>
        <h1>The Art of Craftsmanship</h1>
        <p style="color:var(--color-charcoal-soft);max-width:640px;margin:0 auto;">Celebrating the discipline, proportion, and artistry behind fine jewellery from Jaipur.</p>
      </div>
    </section>
    <section class="section-pad">
      <div class="container">
        <div class="craft-video-shell">
          <div class="craft-video-grid">
            <div class="craft-video-media">
              <video
                data-src="${esc(CRAFT_VIDEO_PATH)}"
                poster="${esc(primaryCraft.image)}"
                autoplay
                muted
                loop
                playsinline
                preload="none"
                aria-label="Jewellery making and manufacturing process video"
              ></video>
            </div>
            <div class="craft-video-copy">
              <span class="eyebrow">Manufacturing &amp; Handwork</span>
              <h3>From Raw Form to Luminous Finish</h3>
              <p>
                Fine jewellery is shaped step by step—through careful design, metalwork, flame work, setting, and finishing.
              </p>
              <p style="font-size:0.86rem;">
                This film shares the rhythm of jewellery making behind the scenes, reflecting our family's lasting respect for the craft.
              </p>
              <div>
                <a href="#/shop-all" class="btn-luxury">EXPLORE THE COLLECTION</a>
              </div>
            </div>
          </div>
        </div>

        <div class="editorial-triptych">
          ${EDITORIAL_MEDIA.craftsmanship
            .map(
              (item) => `
            <div class="craft-card">
              <div class="craft-card-media" style="aspect-ratio:4/5;">
                <img src="${esc(item.image)}" alt="${esc(item.title)}" loading="lazy" />
              </div>
              <div class="craft-card-body">
                <h3>${esc(item.title)}</h3>
                <p>${esc(item.caption)}</p>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
        <div class="split-section" style="margin-top:64px;">
          <div class="split-text">
            <span class="eyebrow">Jaipur Karigar Tradition</span>
            <h2>Attention to Every Detail</h2>
            <p>
              Fine jewellery begins with patience. From how a stone sits within its setting to how a collar follows the neckline, each proportion is considered with care.
            </p>
            <p>
              Our brand draws directly from our family's connection to Jaipur craftsmanship—honouring quiet hand-finishing over excess decoration.
            </p>
          </div>
          <div class="split-image">
            <img src="${esc(EDITORIAL_MEDIA.intro)}" alt="Fine gemstone ring and pearl pendant" loading="lazy" />
          </div>
        </div>
      </div>
    </section>
  `;
  initLazyVideos();
}

function renderInfoPage(title, bodyHtml) {
  appRoot.innerHTML = `
    <section class="page-banner"><div class="container"><span class="eyebrow">AURIS &amp; PEARL</span><h1>${esc(title)}</h1></div></section>
    <section class="section-pad"><div class="container policy-content" style="max-width:800px;">${bodyHtml}</div></section>
  `;
}

/* ==========================================================================
   ROUTER
   ========================================================================== */
function router() {
  const hash = window.location.hash || '#/';
  const parts = hash.replace(/^#\/?/, '').split('/');
  const route = parts[0];
  const param = parts[1];

  window.scrollTo({ top: 0, behavior: 'instant' });
  closeAllOverlays();

  if (!route) {
    renderHomePage();
  } else if (route === 'new-arrivals') {
    renderCataloguePage({ title: 'New Arrivals', description: 'Recently unveiled creations from AURIS & PEARL.', onlyNew: true });
  } else if (route === 'best-sellers') {
    renderCataloguePage({ title: 'Best Sellers', description: 'Signature creations from AURIS & PEARL.', onlyBestSellers: true });
  } else if (route === 'category') {
    const cat = CATEGORIES.find((c) => c.id === param);
    renderCataloguePage({
      title: cat ? cat.name : 'Jewellery',
      description: cat ? cat.description : 'Explore our fine jewellery collection.',
      initialCategory: cat ? cat.id : 'all',
    });
  } else if (route === 'gemstone') {
    const gem = GEMSTONES.find((g) => g.id === param);
    renderCataloguePage({
      title: gem ? `${gem.name} Jewellery` : 'Gemstone Jewellery',
      description: gem ? gem.description : 'Explore pieces by precious gemstone.',
      initialGemstone: gem ? gem.id : 'all',
    });
  } else if (route === 'collection') {
    const col = COLLECTIONS.find((c) => c.id === param);
    renderCataloguePage({
      title: col ? col.name : 'Collections',
      description: col ? col.description : 'Signature AURIS & PEARL collections.',
      initialCollection: col ? col.id : 'all',
    });
  } else if (route === 'collections' || route === 'gemstones' || route === 'shop-all') {
    renderCataloguePage({ title: 'Shop All Fine Jewellery', description: 'Browse the complete AURIS & PEARL catalogue.' });
  } else if (route === 'product') {
    renderProductPage(param);
  } else if (route === 'our-story' || route === 'about-us') {
    renderOurStoryPage();
  } else if (route === 'craftsmanship') {
    renderCraftsmanshipPage();
  } else if (route === 'custom-jewellery') {
    renderInfoPage(
      'Custom Your Jewellery Now',
      `
      <p>Collaborate directly with our Jaipur atelier to design a bespoke creation tailored to your preferred gemstone, metal, silhouette, and milestone occasion.</p>
      <form id="custom-form" style="display:flex;flex-direction:column;gap:14px;max-width:520px;margin-top:24px;">
        <input type="text" placeholder="Full Name" required style="padding:12px;border:var(--border-hairline);background:var(--color-ivory-pure);font-family:inherit;" />
        <input type="email" placeholder="Email Address" required style="padding:12px;border:var(--border-hairline);background:var(--color-ivory-pure);font-family:inherit;" />
        <input type="text" placeholder="Preferred Jewellery Type (e.g., Ring, Necklace, Earrings)" required style="padding:12px;border:var(--border-hairline);background:var(--color-ivory-pure);font-family:inherit;" />
        <textarea rows="4" placeholder="Describe your preferred gemstone, budget range, and occasion..." required style="padding:12px;border:var(--border-hairline);background:var(--color-ivory-pure);font-family:inherit;"></textarea>
        <button type="submit" class="btn-luxury">REQUEST CONSULTATION</button>
      </form>
      <p id="custom-msg" style="margin-top:12px;color:var(--color-gold-deep);"></p>
    `
    );
    document.getElementById('custom-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      document.getElementById('custom-msg').textContent = 'Thank you. Connect your email service or Shopify Inbox endpoint to receive custom jewellery inquiries directly.';
      e.target.reset();
    });
  } else if (route === 'faq') {
    renderInfoPage(
      'Frequently Asked Questions',
      `
      <details style="margin-bottom:14px;border-bottom:var(--border-hairline);padding-bottom:12px;">
        <summary style="cursor:pointer;font-weight:500;">Where is AURIS &amp; PEARL based?</summary>
        <p style="margin-top:8px;">AURIS &amp; PEARL is rooted in Jaipur, Rajasthan, India, uniting family jewellery craftsmanship with refined international design.</p>
      </details>
      <details style="margin-bottom:14px;border-bottom:var(--border-hairline);padding-bottom:12px;">
        <summary style="cursor:pointer;font-weight:500;">How do checkout and payments work?</summary>
        <p style="margin-top:8px;">All purchases are completed securely through Shopify Checkout using the payment methods activated in the AURIS &amp; PEARL Shopify store.</p>
      </details>
      <details style="margin-bottom:14px;border-bottom:var(--border-hairline);padding-bottom:12px;">
        <summary style="cursor:pointer;font-weight:500;">Can I request sizing or bespoke inquiries?</summary>
        <p style="margin-top:8px;">Yes. Please contact us through our Contact Us page for private appointments, sizing guidance, or gemstone inquiries.</p>
      </details>
      <details style="border-bottom:var(--border-hairline);padding-bottom:12px;">
        <summary style="cursor:pointer;font-weight:500;">How should I care for fine gemstone jewellery?</summary>
        <p style="margin-top:8px;">Keep each piece individually stored in a soft pouch, away from perfumes, harsh cleaners, and direct impact.</p>
      </details>
    `
    );
  } else if (route === 'contact') {
    renderInfoPage(
      'Contact Us',
      `
      <p>For private appointments in Jaipur, bespoke inquiries, or order assistance, please reach our client concierge.</p>
      <p><strong>Email:</strong> concierge@aurisandpearl.com</p>
      <p><strong>Location:</strong> Jaipur, Rajasthan, India</p>
      <form id="contact-form" style="display:flex;flex-direction:column;gap:12px;max-width:500px;margin-top:24px;">
        <input type="text" placeholder="Your Name" required style="padding:12px;border:var(--border-hairline);background:var(--color-ivory-pure);font-family:inherit;" />
        <input type="email" placeholder="Your Email" required style="padding:12px;border:var(--border-hairline);background:var(--color-ivory-pure);font-family:inherit;" />
        <textarea rows="4" placeholder="How may we assist you?" required style="padding:12px;border:var(--border-hairline);background:var(--color-ivory-pure);font-family:inherit;"></textarea>
        <button type="submit" class="btn-luxury">SEND INQUIRY</button>
      </form>
      <p id="contact-msg" style="margin-top:12px;color:var(--color-gold-deep);"></p>
    `
    );
    document.getElementById('contact-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      document.getElementById('contact-msg').textContent = 'Thank you. Connect your email service or Shopify Inbox form endpoint to receive live submissions.';
      e.target.reset();
    });
  } else if (route === 'info') {
    const policyMap = {
      shipping: {
        title: 'Shipping & Delivery Policy',
        body: `
          <h3>Dispatch &amp; Insured Delivery</h3>
          <p>Orders placed through AURIS &amp; PEARL are dispatched via insured courier services. Exact transit timelines, serviceable destinations, and shipping fees are calculated and confirmed during Shopify Checkout.</p>
          <p><em>Launch note:</em> Finalize your exact domestic and international shipping zones and rates in Shopify Admin &rarr; Settings &rarr; Shipping and delivery.</p>
        `,
      },
      returns: {
        title: 'Returns & Refund Policy',
        body: `
          <h3>Returns &amp; Exchanges</h3>
          <p>Eligible unworn items may be reviewed for return or exchange in accordance with the official store policy configured in Shopify.</p>
          <p><em>Launch note:</em> Publish your final legally reviewed return window, exclusions (such as bespoke orders), and refund timelines in Shopify Admin &rarr; Settings &rarr; Policies.</p>
        `,
      },
      privacy: {
        title: 'Privacy Policy',
        body: `
          <h3>Your Privacy</h3>
          <p>AURIS &amp; PEARL respects client confidentiality. Order processing, payment handling, and account security are governed by Shopify's encrypted platform once connected.</p>
          <p><em>Launch note:</em> Publish your finalized privacy policy reflecting your business entity and contact email in Shopify Admin &rarr; Settings &rarr; Policies.</p>
        `,
      },
      terms: {
        title: 'Terms & Conditions',
        body: `
          <h3>Terms of Service</h3>
          <p>All product descriptions, availability, pricing, and transactions are confirmed through the official AURIS &amp; PEARL Shopify storefront and checkout.</p>
          <p><em>Launch note:</em> Publish your finalized legal Terms &amp; Conditions in Shopify Admin &rarr; Settings &rarr; Policies prior to accepting live orders.</p>
        `,
      },
    };
    const entry = policyMap[param] || policyMap.shipping;
    renderInfoPage(entry.title, entry.body);
  } else {
    renderHomePage();
  }
}

window.addEventListener('hashchange', router);

/* ==========================================================================
   DRAWERS, MODALS, SEARCH, ACCOUNT & SHOPIFY CHECKOUT
   ========================================================================== */
function openDrawer(id) {
  closeAllOverlays();
  document.getElementById(id)?.classList.add('open');
  backdrop.classList.add('open');
}

function closeAllOverlays() {
  document.querySelectorAll('.side-drawer, .overlay-modal, .mobile-drawer').forEach((el) => el.classList.remove('open'));
  backdrop.classList.remove('open');
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeAllOverlays();
});

backdrop.addEventListener('click', closeAllOverlays);
document.getElementById('cart-open-btn')?.addEventListener('click', () => openDrawer('cart-drawer'));
document.getElementById('cart-close-btn')?.addEventListener('click', closeAllOverlays);
document.getElementById('wishlist-open-btn')?.addEventListener('click', () => openDrawer('wishlist-drawer'));
document.getElementById('wishlist-close-btn')?.addEventListener('click', closeAllOverlays);
document.getElementById('search-open-btn')?.addEventListener('click', () => {
  openDrawer('search-overlay');
  document.getElementById('search-input')?.focus();
});
document.getElementById('search-close-btn')?.addEventListener('click', closeAllOverlays);
document.getElementById('mobile-menu-btn')?.addEventListener('click', () => openDrawer('mobile-drawer'));
document.getElementById('mobile-drawer-close')?.addEventListener('click', closeAllOverlays);

document.getElementById('search-input')?.addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  const container = document.getElementById('search-results');
  if (!q) {
    container.innerHTML = '';
    return;
  }
  const matches = PRODUCTS.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q) ||
      (p.categories || []).some((c) => c.toLowerCase().includes(q)) ||
      (p.gemstone || '').toLowerCase().includes(q) ||
      (p.gemstoneColor || '').toLowerCase().includes(q) ||
      (p.description || '').toLowerCase().includes(q)
  );
  container.innerHTML = matches.length
    ? `<div class="grid-3">${matches.slice(0, 6).map(renderProductCard).join('')}</div>`
    : '<p style="color:var(--color-charcoal-soft);">No matching pieces found.</p>';
  initRevealObserver();
});

async function handleCheckout() {
  if (!store.cart.length) return;
  const modal = document.getElementById('generic-modal-content');
  if (!isShopifyConfigured()) {
    modal.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <h3 class="serif-heading" style="font-size:1.6rem;">Shopify Checkout Setup Required</h3>
        <button class="close-btn" id="modal-close-btn">&times;</button>
      </div>
      <p style="margin-bottom:12px;">Your shopping bag is preserved and connected to the Shopify Storefront API client.</p>
      <p style="margin-bottom:18px;font-size:0.88rem;color:var(--color-charcoal-soft);">
        No simulated payment is processed here. To activate live secure checkout, add your <code>storeDomain</code> and public <code>storefrontAccessToken</code> in <code>config/shopify.config.js</code>.
      </p>
      <button class="btn-luxury" id="modal-ok-btn">CONTINUE BROWSING</button>
    `;
    openDrawer('generic-modal');
    document.getElementById('modal-close-btn')?.addEventListener('click', closeAllOverlays);
    document.getElementById('modal-ok-btn')?.addEventListener('click', closeAllOverlays);
    return;
  }

  try {
    const res = await createShopifyCheckout(store.cart);
    if (res.status === 'READY' && res.checkoutUrl) {
      window.location.href = res.checkoutUrl;
    } else {
      alert(res.message);
    }
  } catch (err) {
    alert(`Checkout error: ${err.message}`);
  }
}

document.getElementById('account-open-btn')?.addEventListener('click', () => {
  const accountUrl = getShopifyAccountUrl();
  if (accountUrl) {
    window.location.href = accountUrl;
    return;
  }
  const modal = document.getElementById('generic-modal-content');
  modal.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h3 class="serif-heading" style="font-size:1.6rem;">Client Account</h3>
      <button class="close-btn" id="modal-close-btn">&times;</button>
    </div>
    <p style="margin-bottom:14px;color:var(--color-charcoal-soft);">
      Customer sign-in, saved addresses, and order history open directly through your connected Shopify Customer Account portal.
    </p>
    <p style="margin-bottom:20px;font-size:0.86rem;color:var(--color-charcoal-soft);">
      Once your <code>storeDomain</code> and <code>storefrontAccessToken</code> are added in <code>config/shopify.config.js</code>, this icon redirects clients securely to Shopify Accounts.
    </p>
    <button class="btn-luxury" id="modal-ok-btn">CLOSE</button>
  `;
  openDrawer('generic-modal');
  document.getElementById('modal-close-btn')?.addEventListener('click', closeAllOverlays);
  document.getElementById('modal-ok-btn')?.addEventListener('click', closeAllOverlays);
});

/* Global Delegated Clicks */
document.addEventListener('click', (e) => {
  const wishBtn = e.target.closest('[data-wishlist]');
  if (wishBtn) {
    store.toggleWishlist(wishBtn.dataset.wishlist);
    wishBtn.classList.toggle('active', store.isWishlisted(wishBtn.dataset.wishlist));
    return;
  }

  const addBtn = e.target.closest('[data-addcart]');
  if (addBtn) {
    const product = PRODUCTS.find((p) => p.id === addBtn.dataset.addcart);
    if (product && product.inStock) {
      store.addToCart(product, 1);
      openDrawer('cart-drawer');
    }
    return;
  }

  const qvBtn = e.target.closest('[data-quickview]');
  if (qvBtn) {
    const product = PRODUCTS.find((p) => p.id === qvBtn.dataset.quickview);
    if (product) {
      const modal = document.getElementById('generic-modal-content');
      modal.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <h3 class="serif-heading" style="font-size:1.5rem;">${esc(product.name)}</h3>
          <button class="close-btn" id="modal-close-btn">&times;</button>
        </div>
        <div class="split-section" style="gap:24px;">
          <img src="${esc(product.images[0] || '')}" alt="${esc(product.name)}" style="width:100%;aspect-ratio:4/5;object-fit:cover;" />
          <div>
            <p style="color:var(--color-gold-deep);margin-bottom:12px;">${esc(product.priceDisplay)}</p>
            <p style="font-size:0.9rem;color:var(--color-charcoal-soft);margin-bottom:18px;">${esc(product.description)}</p>
            <div style="display:flex;flex-direction:column;gap:10px;">
              <button class="btn-luxury" id="qv-add" ${product.inStock ? '' : 'disabled'}>ADD TO BAG</button>
              <a href="#/product/${encodeURIComponent(product.id)}" class="btn-luxury btn-luxury-outline">VIEW FULL DETAILS</a>
            </div>
          </div>
        </div>
      `;
      openDrawer('generic-modal');
      document.getElementById('modal-close-btn')?.addEventListener('click', closeAllOverlays);
      document.getElementById('qv-add')?.addEventListener('click', () => {
        store.addToCart(product, 1);
        openDrawer('cart-drawer');
      });
    }
  }
});

/* Sync Cart & Wishlist Drawers */
function renderDrawers() {
  document.getElementById('cart-count').textContent = store.getCartCount();
  document.getElementById('wishlist-count').textContent = store.wishlist.length;

  const cartItemsEl = document.getElementById('cart-items');
  const cartFooterEl = document.getElementById('cart-footer');
  if (store.cart.length === 0) {
    cartItemsEl.innerHTML = '<p style="color:var(--color-charcoal-soft);">Your shopping bag is currently empty.</p>';
    cartFooterEl.innerHTML = '';
  } else {
    cartItemsEl.innerHTML = store.cart
      .map(
        (item) => `
      <div class="cart-item">
        <img src="${esc(item.image)}" alt="${esc(item.name)}" />
        <div style="flex:1;">
          <div style="font-family:var(--font-serif);font-size:1.05rem;">${esc(item.name)}</div>
          <div style="font-size:0.78rem;color:var(--color-taupe);">${esc(item.size)} &bull; ${esc(item.priceDisplay)}</div>
          <div class="cart-item-meta">
            <div class="qty-controls">
              <button data-qty-minus="${esc(item.id)}|${esc(item.size)}" aria-label="Decrease">-</button>
              <span>${item.quantity}</span>
              <button data-qty-plus="${esc(item.id)}|${esc(item.size)}" aria-label="Increase">+</button>
            </div>
            <button class="cart-remove-btn" data-remove-cart="${esc(item.id)}|${esc(item.size)}">Remove</button>
          </div>
        </div>
      </div>
    `
      )
      .join('');

    const subtotal = store.getCartSubtotal();
    cartFooterEl.innerHTML = `
      ${subtotal ? `<div class="cart-subtotal"><span>Subtotal</span><strong>${esc(subtotal)}</strong></div>` : ''}
      <button class="btn-luxury" style="width:100%;" id="checkout-btn">PROCEED TO CHECKOUT</button>
    `;
    document.getElementById('checkout-btn')?.addEventListener('click', handleCheckout);
  }

  const wishEl = document.getElementById('wishlist-items');
  const wishedProducts = PRODUCTS.filter((p) => store.wishlist.includes(p.id));
  wishEl.innerHTML = wishedProducts.length
    ? wishedProducts
        .map(
          (p) => `
      <div class="cart-item">
        <img src="${esc(p.images[0] || '')}" alt="${esc(p.name)}" />
        <div style="flex:1;">
          <a href="#/product/${encodeURIComponent(p.id)}" style="font-family:var(--font-serif);font-size:1.05rem;">${esc(p.name)}</a>
          <div style="font-size:0.78rem;color:var(--color-taupe);margin:4px 0 10px;">${esc(p.priceDisplay)}</div>
          <div style="display:flex;gap:10px;align-items:center;">
            <button class="btn-card btn-card-primary" data-addcart="${esc(p.id)}">Add to Bag</button>
            <button class="cart-remove-btn" data-wishlist="${esc(p.id)}">Remove</button>
          </div>
        </div>
      </div>
    `
        )
        .join('')
    : '<p style="color:var(--color-charcoal-soft);">Your wishlist is empty.</p>';
}

document.getElementById('cart-items')?.addEventListener('click', (e) => {
  const minus = e.target.closest('[data-qty-minus]');
  if (minus) {
    const [id, size] = minus.dataset.qtyMinus.split('|');
    store.updateCartQuantity(id, size, -1);
    return;
  }
  const plus = e.target.closest('[data-qty-plus]');
  if (plus) {
    const [id, size] = plus.dataset.qtyPlus.split('|');
    store.updateCartQuantity(id, size, 1);
    return;
  }
  const rem = e.target.closest('[data-remove-cart]');
  if (rem) {
    const [id, size] = rem.dataset.removeCart.split('|');
    store.removeFromCart(id, size);
  }
});

store.subscribe(renderDrawers);
renderDrawers();
router();

if (isShopifyConfigured()) {
  fetchShopifyCatalogue()
    .then((data) => {
      let updated = false;
      if (data?.products?.length) {
        PRODUCTS = data.products;
        updated = true;
      }
      const liveCollections = (data?.collections || []).filter((c) => c.id !== 'frontpage' && c.image);
      if (liveCollections.length) {
        COLLECTIONS = liveCollections;
        updated = true;
      }
      if (updated) {
        renderDrawers();
        router();
      }
    })
    .catch((err) => console.warn('Shopify sync skipped:', err.message));
}
