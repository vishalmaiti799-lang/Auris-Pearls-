import { SHOPIFY_CONFIG, isShopifyConfigured } from '../config/shopify.config.js';

/**
 * Shopify Storefront GraphQL API Client
 * Uses only the public Storefront API token (never Admin secret keys).
 */
async function shopifyGraphQL(query, variables = {}) {
  if (!isShopifyConfigured()) {
    throw new Error('SHOPIFY_NOT_CONFIGURED');
  }

  const domain = SHOPIFY_CONFIG.storeDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const endpoint = `https://${domain}/api/${SHOPIFY_CONFIG.apiVersion}/graphql.json`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Storefront-Access-Token': SHOPIFY_CONFIG.storefrontAccessToken,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(`Shopify API error: ${response.status}`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message).join('; '));
  }
  return json.data;
}

function slugify(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function formatMoney(amount, currency) {
  if (amount == null || Number.isNaN(Number(amount))) return 'Price Upon Request';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: currency || SHOPIFY_CONFIG.currencyCode || 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

function extractTagValue(tags, prefix) {
  const match = (tags || []).find((t) => t.toLowerCase().startsWith(`${prefix}:`));
  return match ? match.slice(prefix.length + 1).trim() : '';
}

/**
 * Fetch live products, prices, images, videos, collections, and variants from Shopify.
 */
export async function fetchShopifyCatalogue() {
  if (!isShopifyConfigured()) return null;

  const query = `
    query getCatalogue {
      products(first: 100) {
        edges {
          node {
            id
            handle
            title
            description
            descriptionHtml
            productType
            tags
            availableForSale
            priceRange {
              minVariantPrice {
                amount
                currencyCode
              }
            }
            collections(first: 10) {
              edges {
                node {
                  handle
                  title
                }
              }
            }
            images(first: 10) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
            media(first: 10) {
              edges {
                node {
                  mediaContentType
                  ... on Video {
                    sources {
                      url
                      mimeType
                    }
                  }
                }
              }
            }
            variants(first: 30) {
              edges {
                node {
                  id
                  title
                  availableForSale
                  selectedOptions {
                    name
                    value
                  }
                  price {
                    amount
                    currencyCode
                  }
                }
              }
            }
          }
        }
      }
      collections(first: 20) {
        edges {
          node {
            handle
            title
            description
            image {
              url
              altText
            }
          }
        }
      }
    }
  `;

  const data = await shopifyGraphQL(query);

  const products = data.products.edges.map(({ node }) => {
    const currency = node.priceRange?.minVariantPrice?.currencyCode || SHOPIFY_CONFIG.currencyCode;
    const minPrice = node.priceRange?.minVariantPrice?.amount != null
      ? parseFloat(node.priceRange.minVariantPrice.amount)
      : null;

    const variants = (node.variants?.edges || []).map(({ node: v }) => ({
      id: v.id,
      title: v.title,
      availableForSale: v.availableForSale,
      selectedOptions: v.selectedOptions || [],
      price: v.price?.amount != null ? parseFloat(v.price.amount) : minPrice,
      currencyCode: v.price?.currencyCode || currency,
      priceDisplay: v.price?.amount != null ? formatMoney(v.price.amount, v.price.currencyCode) : formatMoney(minPrice, currency),
    }));

    const firstVariant = variants[0];
    const tags = node.tags || [];
    const collectionHandles = (node.collections?.edges || []).map(({ node: c }) => c.handle);
    const videoNode = (node.media?.edges || []).find(({ node: m }) => m.mediaContentType === 'VIDEO' && m.sources?.length);
    const videoUrl = videoNode ? videoNode.node.sources[0].url : '';

    const gemstone = slugify(extractTagValue(tags, 'gemstone'));
    const gemstoneColor = extractTagValue(tags, 'color') || extractTagValue(tags, 'gemstone-color');
    const metal = extractTagValue(tags, 'metal');
    const purity = extractTagValue(tags, 'purity') || extractTagValue(tags, 'gold-purity');
    const occasion = extractTagValue(tags, 'occasion');
    const style = extractTagValue(tags, 'style');

    return {
      id: node.handle,
      handle: node.handle,
      name: node.title,
      category: slugify(node.productType) || 'gemstone-jewellery',
      categories: [
        slugify(node.productType),
        ...collectionHandles,
      ].filter(Boolean),
      gemstone,
      gemstoneColor,
      metal,
      purity,
      occasion,
      style,
      collection: collectionHandles[0] || '',
      collections: collectionHandles,
      bestSeller: tags.some((t) => t.toLowerCase() === 'best-seller'),
      isNew: tags.some((t) => t.toLowerCase() === 'new-arrival'),
      inStock: Boolean(node.availableForSale),
      price: minPrice,
      currencyCode: currency,
      priceDisplay: formatMoney(minPrice, currency),
      images: (node.images?.edges || []).map(({ node: img }) => img.url),
      videoUrl,
      description: node.description || '',
      gemstoneDetails: gemstone ? gemstone.replace(/-/g, ' ') : '',
      metalDetails: metal || '',
      sizes: variants.map((v) => v.title),
      variants,
      shopifyVariantId: firstVariant ? firstVariant.id : '',
      source: 'shopify',
    };
  });

  const collections = (data.collections?.edges || []).map(({ node }) => ({
    id: node.handle,
    name: node.title,
    description: node.description || '',
    image: node.image?.url || '',
  }));

  return { products, collections };
}

export async function createShopifyCheckout(cartItems) {
  const lines = cartItems
    .filter((item) => item.shopifyVariantId)
    .map((item) => ({
      merchandiseId: item.shopifyVariantId,
      quantity: item.quantity,
    }));

  if (!lines.length) {
    return {
      status: 'MISSING_VARIANTS',
      message: 'These pieces are not yet mapped to live Shopify Variant IDs. Connect your Shopify store in config/shopify.config.js to enable checkout.',
    };
  }

  const mutation = `
    mutation cartCreate($input: CartInput!) {
      cartCreate(input: $input) {
        cart {
          id
          checkoutUrl
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const data = await shopifyGraphQL(mutation, { input: { lines } });
  const result = data.cartCreate;
  if (result.userErrors?.length) {
    throw new Error(result.userErrors.map((e) => e.message).join(', '));
  }
  return {
    status: 'READY',
    checkoutUrl: result.cart.checkoutUrl,
  };
}
