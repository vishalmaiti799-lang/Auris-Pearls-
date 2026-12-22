/**
 * AURIS & PEARL — Shopify Storefront API Configuration
 *
 * To connect your live Shopify store:
 * 1. In Shopify Admin -> Settings -> Apps and sales channels -> Develop apps,
 *    create a custom app and enable Storefront API scopes:
 *      - unauthenticated_read_product_listings
 *      - unauthenticated_read_product_inventory
 *      - unauthenticated_read_product_tags
 *      - unauthenticated_write_checkouts
 *      - unauthenticated_read_checkouts
 * 2. Copy your *.myshopify.com domain and public Storefront API access token below.
 * 3. NEVER put your Shopify Admin API secret key in frontend code.
 */
export const SHOPIFY_CONFIG = {
  storeDomain: 'wu1in1-0p.myshopify.com',
  storefrontAccessToken: '', // Public Storefront API access token (never use shpat_ Admin API tokens)
  apiVersion: '2025-01',
  currencyCode: 'INR',
};

export function isShopifyConfigured() {
  return Boolean(
    SHOPIFY_CONFIG.storeDomain &&
    SHOPIFY_CONFIG.storefrontAccessToken &&
    !SHOPIFY_CONFIG.storeDomain.includes('your-store')
  );
}

export function getShopifyAccountUrl() {
  if (!isShopifyConfigured()) return '';
  return `https://${SHOPIFY_CONFIG.storeDomain.replace(/^https?:\/\//, '')}/account`;
}
