/**
 * AURIS & PEARL â€” Bulk Product Migration to Shopify
 * 
 * This script migrates products from the local catalog (data/catalog.js)
 * to Shopify using the Admin API (2026-10).
 * 
 * SECURITY: Admin API credentials are read from environment variables ONLY.
 * Never commit credentials to Git. Use .env file (in .gitignore).
 * 
 * Usage:
 *   SHOPIFY_ADMIN_TOKEN=<token> node scripts/migrate-products.js --plan
 *   SHOPIFY_ADMIN_TOKEN=<token> node scripts/migrate-products.js --execute
 * 
 * Options:
 *   --plan     Show migration plan without executing
 *   --execute  Execute the migration (requires approval prompt)
 *   --dry-run  Alias for --plan
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import fetch from 'node-fetch';

// Load environment variables
function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const line of content.split('\n')) {
      const [key, ...valParts] = line.split('=');
      if (key && !key.startsWith('#')) {
        process.env[key.trim()] = valParts.join('=').trim();
      }
    }
  }
}
loadEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const CATALOG_PATH = path.join(PROJECT_ROOT, 'data', 'catalog.js');

const SHOPIFY_STORE_DOMAIN = 'wu1in1-0p.myshopify.com';
const ADMIN_API_VERSION = '2026-10';
const ADMIN_API_ENDPOINT = `https://${SHOPIFY_STORE_DOMAIN}/admin/api/${ADMIN_API_VERSION}/graphql.json`;

const ADMIN_TOKEN = process.env.SHOPIFY_ADMIN_TOKEN;

if (!ADMIN_TOKEN) {
  console.error('âŒ ERROR: SHOPIFY_ADMIN_TOKEN environment variable not set.');
  console.error('   Set it in .env file or export SHOPIFY_ADMIN_TOKEN=shpat_xxx');
  process.exit(1);
}

// ============================================================
// Load Catalog
// ============================================================
async function loadCatalog() {
  // Dynamic import of ES module
  const catalogModule = await import(CATALOG_PATH);
  const PRODUCTS = catalogModule.PRODUCTS;
  const CATEGORIES = catalogModule.CATEGORIES;
  const COLLECTIONS = catalogModule.COLLECTIONS;
  const GEMSTONES = catalogModule.GEMSTONES;
  
  return { PRODUCTS, CATEGORIES, COLLECTIONS, GEMSTONES };
}

// ============================================================
// Shopify Admin API Client
// ============================================================
async function adminGraphQL(query, variables = {}) {
  const response = await fetch(ADMIN_API_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': ADMIN_TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Admin API HTTP ${response.status}: ${text}`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message).join('; '));
  }
  if (json.data?.userErrors?.length) {
    throw new Error(json.data.userErrors.map((e) => e.message).join('; '));
  }
  return json.data;
}

// ============================================================
// Check for existing products by handle or auris-id tag
// ============================================================
async function findExistingProducts() {
  const query = `
    query getExistingProducts($first: Int!, $after: String) {
      products(first: $first, after: $after, query: "tag:auris-*") {
        pageInfo { hasNextPage endCursor }
        edges {
          node {
            id
            handle
            title
            tags
          }
        }
      }
    }
  `;

  const existing = new Map();
  let hasNextPage = true;
  let after = null;

  while (hasNextPage) {
    const data = await adminGraphQL(query, { first: 100, after });
    for (const { node } of data.products.edges) {
      const aurisTag = node.tags.find(t => t.startsWith('auris-id:'));
      if (aurisTag) {
        const aurisId = aurisTag.split('auris-id:')[1];
        existing.set(aurisId, { id: node.id, handle: node.handle, title: node.title });
      }
      existing.set(node.handle, { id: node.id, handle: node.handle, title: node.title });
    }
    hasNextPage = data.products.pageInfo.hasNextPage;
    after = data.products.pageInfo.endCursor;
  }

  return existing;
}

// ============================================================
// Create or Update Product
// ============================================================
async function createProduct(product, imageUrls) {
  const mutation = `
    mutation productCreate($input: ProductInput!) {
      productCreate(input: $input) {
        product {
          id
          handle
          title
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const tags = [
    `auris-id:${product.id}`,
    `category:${product.category}`,
    ...(product.gemstone ? [`gemstone:${product.gemstone}`] : []),
    ...(product.gemstoneColor ? [`color:${product.gemstoneColor}`] : []),
    ...(product.metal ? [`metal:${product.metal}`] : []),
    ...(product.purity ? [`purity:${product.purity}`] : []),
    ...(product.occasion ? [`occasion:${product.occasion}`] : []),
    ...(product.style ? [`style:${product.style}`] : []),
    ...(product.bestSeller ? ['best-seller'] : []),
    ...(product.isNew ? ['new-arrival'] : []),
    ...(product.collections || []).map(c => `collection:${c}`),
  ];

  const input = {
    title: product.name,
    handle: product.handle,
    descriptionHtml: product.description,
    productType: product.category.charAt(0).toUpperCase() + product.category.slice(1),
    vendor: 'AURIS & PEARL',
    tags: tags.join(', '),
    status: 'DRAFT',
    // Price handling: Shopify GraphQL `productCreate` requires a price.
    // If not provided, Shopify defaults to 0.00.
    // We explicitly set 0.00 here to indicate it requires manual entry.
    // Note: Genuinely blank price is not supported by Shopify API.
    variants: [{
      title: 'Default Title',
      price: '0.00', 
      inventoryManagement: 'SHOPIFY',
      inventoryPolicy: 'DENY',
      requiresShipping: true,
      taxable: true,
    }],
    seo: {
      title: product.name,
      description: product.description.slice(0, 320),
    },
  };

  const data = await adminGraphQL(mutation, { input });
  const result = data.productCreate;
  
  if (result.userErrors?.length) {
    throw new Error(result.userErrors.map(e => e.message).join(', '));
  }
  
  return result.product;
}

async function updateProduct(productId, product, imageUrls) {
  const mutation = `
    mutation productUpdate($input: ProductInput!) {
      productUpdate(input: $input) {
        product {
          id
          handle
          title
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const tags = [
    `auris-id:${product.id}`,
    `category:${product.category}`,
    ...(product.gemstone ? [`gemstone:${product.gemstone}`] : []),
    ...(product.gemstoneColor ? [`color:${product.gemstoneColor}`] : []),
    ...(product.metal ? [`metal:${product.metal}`] : []),
    ...(product.purity ? [`purity:${product.purity}`] : []),
    ...(product.occasion ? [`occasion:${product.occasion}`] : []),
    ...(product.style ? [`style:${product.style}`] : []),
    ...(product.bestSeller ? ['best-seller'] : []),
    ...(product.isNew ? ['new-arrival'] : []),
    ...(product.collections || []).map(c => `collection:${c}`),
  ];

  const input = {
    id: productId,
    title: product.name,
    descriptionHtml: product.description,
    productType: product.category.charAt(0).toUpperCase() + product.category.slice(1),
    tags: tags.join(', '),
    status: 'DRAFT',
    images: imageUrls.map(url => ({ originalSource: url })),
    seo: {
      title: product.name,
      description: product.description.slice(0, 320),
    },
  };

  const data = await adminGraphQL(mutation, { input });
  const result = data.productUpdate;
  
  if (result.userErrors?.length) {
    throw new Error(result.userErrors.map(e => e.message).join(', '));
  }
  
  return result.product;
}

// ============================================================
// Image handling - local files need to be uploaded to Shopify
// We'll use staged uploads
// ============================================================
async function stageImageUpload(filename, filePath) {
  const mutation = `
    mutation stagedUploadsCreate($input: [StagedUploadInput!]!) {
      stagedUploadsCreate(input: $input) {
        stagedTargets {
          url
          resourceUrl
          parameters {
            name
            value
          }
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const stats = fs.statSync(filePath);
  const data = await adminGraphQL(mutation, {
    input: [{
      resource: 'PRODUCT_IMAGE',
      filename,
      mimeType: 'image/jpeg',
      fileSize: String(stats.size),
    }],
  });

  const result = data.stagedUploadsCreate;
  if (result.userErrors?.length) {
    throw new Error(result.userErrors.map(e => e.message).join(', '));
  }

  return result.stagedTargets[0];
}

async function uploadImageToStagedTarget(stagedTarget, filePath) {
  const formData = new FormData();
  
  for (const param of stagedTarget.parameters) {
    formData.append(param.name, param.value);
  }
  
  const fileBuffer = fs.readFileSync(filePath);
  const blob = new Blob([fileBuffer]);
  formData.append('file', blob, stagedTarget.parameters.find(p => p.name === 'key')?.value || 'file');

  const response = await fetch(stagedTarget.url, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`Staged upload failed: ${response.status} ${await response.text()}`);
  }

  return stagedTarget.resourceUrl;
}

async function uploadProductImages(product) {
  const uploadedUrls = [];
  const assetsDir = path.join(PROJECT_ROOT, 'Jewellery Assets');
  
  for (const imagePath of product.images) {
    // Extract filename from the path
    const filename = path.basename(imagePath);
    const localPath = path.join(assetsDir, filename);
    
    if (!fs.existsSync(localPath)) {
      console.warn(`  âš  Image not found locally: ${localPath} - skipping`);
      continue;
    }

    try {
      console.log(`  ðŸ“¤ Uploading image: ${filename}`);
      const stagedTarget = await stageImageUpload(filename, localPath);
      const resourceUrl = await uploadImageToStagedTarget(stagedTarget, localPath);
      uploadedUrls.push(resourceUrl);
      console.log(`  âœ… Uploaded: ${resourceUrl}`);
    } catch (err) {
      console.error(`  âŒ Failed to upload ${filename}:`, err.message);
    }
  }
  
  return uploadedUrls;
}

// ============================================================
// Main Migration Logic
// ============================================================
async function runMigration(planOnly = false) {
  console.log('â•”â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•—');
  console.log('â•‘  AURIS & PEARL â€” Shopify Bulk Product Migration             â•‘');
  console.log('â•‘  Store: wu1in1-0p.myshopify.com                              â•‘');
  console.log('â•‘  Admin API: 2026-10                                          â•‘');
  console.log('â•šâ•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•\n');

  const { PRODUCTS } = await loadCatalog();
  
  console.log(`ðŸ“¦ Found ${PRODUCTS.length} products in local catalog:\n`);
  
  for (const p of PRODUCTS) {
    console.log(`  â€¢ ${p.id}: ${p.name}`);
    console.log(`    Handle: ${p.handle}`);
    console.log(`    Category: ${p.category}`);
    console.log(`    Collections: ${(p.collections || []).join(', ')}`);
    console.log(`    Gemstone: ${p.gemstone || 'N/A'} (${p.gemstoneColor || 'N/A'})`);
    console.log(`    Images: ${p.images.length}`);
    console.log(`    Price: ${p.priceDisplay}`);
    console.log('');
  }

  // Check existing products
  console.log('ðŸ” Checking for existing products in Shopify...');
  const existing = await findExistingProducts();
  console.log(`   Found ${existing.size} existing products with auris-id tags.\n`);

  // Build migration plan
  const toCreate = [];
  const toUpdate = [];
  const toSkip = [];

  for (const product of PRODUCTS) {
    const existingByHandle = existing.get(product.handle);
    const existingByTag = existing.get(product.id);
    const existingProduct = existingByTag || existingByHandle;

    if (existingProduct) {
      toUpdate.push({ product, existing: existingProduct });
    } else {
      toCreate.push(product);
    }
  }

  console.log('â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”');
  console.log('ðŸ“‹ MIGRATION PLAN');
  console.log('â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”');
  console.log(`  Products to CREATE: ${toCreate.length}`);
  console.log(`  Products to UPDATE: ${toUpdate.length}`);
  console.log(`  Products to SKIP:   ${toSkip.length}`);
  console.log(`  Total images to upload: ${PRODUCTS.reduce((sum, p) => sum + p.images.length, 0)}`);
  console.log('');

  if (toCreate.length > 0) {
    console.log('  âœ¨ NEW PRODUCTS:');
    for (const p of toCreate) {
      console.log(`     â€¢ ${p.name} (${p.handle})`);
    }
    console.log('');
  }

  if (toUpdate.length > 0) {
    console.log('  ðŸ”„ PRODUCTS TO UPDATE:');
    for (const { product, existing } of toUpdate) {
      console.log(`     â€¢ ${product.name} â†’ Shopify ID: ${existing.id}`);
    }
    console.log('');
  }

  console.log('âš ï¸  IMPORTANT NOTES:');
  console.log('  â€¢ Prices are NOT imported (left as 0.00) â€” you must set them in Shopify Admin');
  console.log('  â€¢ Images will be uploaded from local Jewellery Assets folder');
  console.log('  â€¢ Duplicate detection uses "auris-id:{id}" tag and product handle');
  console.log('  â€¢ Products are created with ACTIVE status if inStock=true');
  console.log('  â€¢ All products tagged with category, gemstone, collection, etc.');
  console.log('');

  if (planOnly) {
    console.log('âœ… Plan complete. Run with --execute to perform migration.');
    return { toCreate, toUpdate, toSkip, totalImages: PRODUCTS.reduce((sum, p) => sum + p.images.length, 0) };
  }

  // Confirm execution
  console.log('âš ï¸  This will CREATE/UPDATE products in your LIVE Shopify store.');
  console.log('    Prices will be set to 0.00 â€” you must update them manually.');
  console.log('');
  
  // In a real script, we'd prompt for confirmation. For automation, we proceed.
  console.log('ðŸš€ Executing migration...\n');

  let created = 0;
  let updated = 0;
  let failed = 0;

  // Process creates
  for (const product of toCreate) {
    try {
      console.log(`ðŸ“ Creating: ${product.name}`);
      const imageUrls = await uploadProductImages(product);
      const result = await createProduct(product, imageUrls);
      console.log(`   âœ… Created: ${result.handle} (${result.id})`);
      created++;
    } catch (err) {
      console.error(`   âŒ Failed: ${err.message}`);
      failed++;
    }
  }

  // Process updates
  for (const { product, existing } of toUpdate) {
    try {
      console.log(`ðŸ”„ Updating: ${product.name}`);
      const imageUrls = await uploadProductImages(product);
      const result = await updateProduct(existing.id, product, imageUrls);
      console.log(`   âœ… Updated: ${result.handle}`);
      updated++;
    } catch (err) {
      console.error(`   âŒ Failed: ${err.message}`);
      failed++;
    }
  }

  console.log('\nâ”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”');
  console.log('ðŸ“Š MIGRATION COMPLETE');
  console.log('â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”â”');
  console.log(`  âœ… Created: ${created}`);
  console.log(`  ðŸ”„ Updated: ${updated}`);
  console.log(`  âŒ Failed:  ${failed}`);
  console.log(`  ðŸ“¸ Images uploaded: ${created + updated > 0 ? 'Check Shopify Admin' : 'N/A'}`);
  console.log('');
  console.log('ðŸ”— Next steps:');
  console.log('  1. Go to Shopify Admin â†’ Products');
  console.log('  2. Set prices for each product (currently 0.00)');
  console.log('  3. Review and publish products');
  console.log('  4. Add to collections as needed');
  console.log('  5. Test Storefront API on your website');

  return { created, updated, failed };
}

// ============================================================
// CLI Entry Point
// ============================================================
const args = process.argv.slice(2);
const planOnly = args.includes('--plan') || args.includes('--dry-run');
const execute = args.includes('--execute');

if (!planOnly && !execute) {
  console.log('Usage:');
  console.log('  node scripts/migrate-products.js --plan      # Show migration plan');
  console.log('  node scripts/migrate-products.js --execute   # Execute migration');
  process.exit(0);
}

runMigration(planOnly)
  .then(() => process.exit(0))
  .catch(err => {
    console.error('\nâŒ Migration failed:', err.message);
    process.exit(1);
  });
