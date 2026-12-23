const fs = require('fs');
const p = 'E:/auris and perl/scripts/migrate-products.js';
let c = fs.readFileSync(p, 'utf8');
c = c.replace('  • Products are created with ACTIVE status if inStock=true;', '  • Products are created with DRAFT status (price pending review);');
fs.writeFileSync(p, c, 'utf8');
console.log('Updated successfully');
