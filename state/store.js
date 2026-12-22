const STORAGE_KEYS = {
  CART: 'ap_cart_v1',
  WISHLIST: 'ap_wishlist_v1',
  SOUND: 'ap_sound_enabled',
};

const listeners = new Set();

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export const store = {
  cart: loadJSON(STORAGE_KEYS.CART, []),
  wishlist: loadJSON(STORAGE_KEYS.WISHLIST, []),
  soundEnabled: sessionStorage.getItem(STORAGE_KEYS.SOUND) === 'true',

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  notify() {
    listeners.forEach((fn) => fn(this));
  },

  saveCart() {
    try {
      localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(this.cart));
    } catch {
      // Ignore storage quota errors
    }
    this.notify();
  },

  addToCart(product, quantity = 1, size = null, variant = null) {
    const chosenVariant = variant || product.variants?.[0] || null;
    const selectedSize = size || chosenVariant?.title || product.sizes?.[0] || 'Standard';
    const variantId = chosenVariant?.id || product.shopifyVariantId || '';
    const itemPrice = chosenVariant?.price ?? product.price ?? null;
    const itemPriceDisplay = chosenVariant?.priceDisplay || product.priceDisplay || 'Price Upon Request';

    const existing = this.cart.find(
      (item) => item.id === product.id && item.size === selectedSize && item.shopifyVariantId === variantId
    );
    if (existing) {
      existing.quantity += quantity;
    } else {
      this.cart.push({
        id: product.id,
        name: product.name,
        price: itemPrice,
        priceDisplay: itemPriceDisplay,
        image: product.images?.[0] || '',
        size: selectedSize,
        quantity,
        shopifyVariantId: variantId,
        currencyCode: chosenVariant?.currencyCode || product.currencyCode || 'INR',
      });
    }
    this.saveCart();
  },

  updateCartQuantity(id, size, delta) {
    const item = this.cart.find((i) => i.id === id && i.size === size);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
      this.cart = this.cart.filter((i) => !(i.id === id && i.size === size));
    }
    this.saveCart();
  },

  removeFromCart(id, size) {
    this.cart = this.cart.filter((i) => !(i.id === id && i.size === size));
    this.saveCart();
  },

  clearCart() {
    this.cart = [];
    this.saveCart();
  },

  toggleWishlist(productId) {
    if (this.wishlist.includes(productId)) {
      this.wishlist = this.wishlist.filter((id) => id !== productId);
    } else {
      this.wishlist.push(productId);
    }
    try {
      localStorage.setItem(STORAGE_KEYS.WISHLIST, JSON.stringify(this.wishlist));
    } catch {
      // Ignore storage quota errors
    }
    this.notify();
  },

  isWishlisted(productId) {
    return this.wishlist.includes(productId);
  },

  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled);
    try {
      sessionStorage.setItem(STORAGE_KEYS.SOUND, String(this.soundEnabled));
    } catch {
      // Ignore storage errors
    }
    this.notify();
  },

  getCartCount() {
    return this.cart.reduce((sum, item) => sum + item.quantity, 0);
  },

  getCartSubtotal() {
    const priced = this.cart.filter((item) => typeof item.price === 'number');
    if (priced.length === 0 || priced.length !== this.cart.length) return null;
    const total = priced.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const currency = priced[0].currencyCode || 'INR';
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(total);
  },
};
