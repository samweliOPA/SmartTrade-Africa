// Seeds the database with demo products, reviews, and generates local SVG
// placeholder images (no external image CDN dependency for offline demo/grading).
const fs = require('fs');
const path = require('path');
const db = require('./database');

const IMAGES_DIR = path.join(__dirname, '..', 'public', 'images', 'products');
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR, { recursive: true });

const PALETTES = [
  ['#6D5DF6', '#8E7DFF'],
  ['#0EA5A5', '#34D8CB'],
  ['#F97316', '#FDBA74'],
  ['#DB2777', '#F472B6'],
  ['#2563EB', '#60A5FA'],
  ['#16A34A', '#4ADE80'],
  ['#9333EA', '#C084FC'],
  ['#CA8A04', '#FACC15'],
];

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function makeSvg(name, colors) {
  const [c1, c2] = colors;
  const initials = name
    .split(' ')
    .filter((w) => w.length > 2)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="450" fill="url(#g)"/>
  <circle cx="500" cy="60" r="90" fill="rgba(255,255,255,0.08)"/>
  <circle cx="60" cy="400" r="120" fill="rgba(255,255,255,0.07)"/>
  <text x="300" y="245" font-family="Segoe UI, Arial, sans-serif" font-size="120" font-weight="700"
    fill="rgba(255,255,255,0.9)" text-anchor="middle" dominant-baseline="middle">${initials}</text>
</svg>`;
}

// Prices are in Tanzanian Shillings (TZS). All products ship with a real
// CC-licensed photo (see images/products/ATTRIBUTIONS.md).
const products = [
  { name: 'Wireless Noise-Cancelling Headphones', description: 'Over-ear Bluetooth 5.3 headphones with active noise cancellation and 40-hour battery life.', price: 234000, category: 'Electronics', stock: 42, rating: 4.6, image: 'wireless-noise-cancelling-headphones.jpg' },
  { name: 'Smart Fitness Watch', description: 'Tracks heart rate, sleep, and workouts with a 7-day battery and water resistance.', price: 155000, category: 'Electronics', stock: 30, rating: 4.4, image: 'smart-fitness-watch.jpg' },
  { name: 'Organic Arabica Coffee Beans 1kg', description: 'Single-origin, freshly roasted arabica beans sourced from East African highlands.', price: 37000, category: 'Groceries', stock: 120, rating: 4.8, image: 'organic-arabica-coffee-beans-1kg.jpg' },
  { name: 'Leather Laptop Backpack', description: 'Water-resistant genuine leather backpack with padded 15.6" laptop compartment.', price: 117000, category: 'Fashion', stock: 25, rating: 4.5, image: 'leather-laptop-backpack.jpg' },
  { name: 'Stainless Steel Water Bottle', description: 'Double-wall vacuum insulated bottle, keeps drinks cold for 24 hours.', price: 34000, category: 'Home', stock: 80, rating: 4.3, image: 'stainless-steel-water-bottle.jpg' },
  { name: '4K Action Camera', description: 'Waterproof 4K/60fps action camera with image stabilization and companion app.', price: 335000, category: 'Electronics', stock: 18, rating: 4.5, image: '4k-action-camera.jpg' },
  { name: 'Ergonomic Office Chair', description: 'Adjustable lumbar support office chair rated for 8+ hours of daily use.', price: 546000, category: 'Home & Office', stock: 10, rating: 4.2, image: 'ergonomic-office-chair.jpg' },
  { name: 'Bluetooth Portable Speaker', description: 'Compact IPX7 waterproof speaker with 12-hour playtime and rich bass.', price: 104000, category: 'Electronics', stock: 55, rating: 4.4, image: 'bluetooth-portable-speaker.jpg' },
  { name: "Men's Running Sneakers", description: 'Breathable mesh running shoes with responsive cushioned sole.', price: 169000, category: 'Fashion', stock: 33, rating: 4.3, image: 'men-s-running-sneakers.jpg' },
  { name: 'Organic Skincare Gift Set', description: 'A curated set of natural, cruelty-free skincare essentials.', price: 85000, category: 'Beauty', stock: 40, rating: 4.7, image: 'organic-skincare-gift-set.jpg' },
  { name: 'Solar Power Bank 20000mAh', description: 'Dual USB solar-assisted power bank ideal for travel and outdoor use.', price: 72000, category: 'Electronics', stock: 60, rating: 4.1, image: 'solar-power-bank-20000mah.jpg' },
  { name: 'Handwoven Kitenge Tote Bag', description: 'Locally handwoven tote bag made from authentic Kitenge fabric.', price: 57000, category: 'Fashion', stock: 27, rating: 4.6, image: 'handwoven-kitenge-tote-bag.jpg' },
];

const reviewPool = [
  'Delivery was fast and the biometric checkout felt so secure and smooth.',
  'Exactly as described, great quality for the price.',
  'I love that I can just use my fingerprint to pay, no typing card details every time.',
  'Customer support was responsive when I had a question about my order.',
  "Trust indicators on checkout gave me confidence to pay online, first time doing so.",
  'Packaging was excellent and the product arrived in perfect condition.',
  'Would definitely buy again from SmartTrade Africa.',
  'The app is very easy to navigate, found what I needed in seconds.',
];

const reviewerNames = ['Amina H.', 'John M.', 'Grace K.', 'David O.', 'Fatuma S.', 'Peter N.', 'Linda W.', 'Samuel T.'];

function seed() {
  const existing = db.prepare('SELECT COUNT(*) AS c FROM products').get();
  if (existing.c > 0) {
    console.log('Products already seeded, skipping.');
    return;
  }

  const insertProduct = db.prepare(
    `INSERT INTO products (name, description, price, category, image, stock, rating) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const insertReview = db.prepare(
    `INSERT INTO reviews (product_id, user_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?)`
  );

  products.forEach((p, idx) => {
    let image;
    if (p.image) {
      image = `/images/products/${p.image}`;
    } else {
      const colors = PALETTES[idx % PALETTES.length];
      const filename = `${slugify(p.name)}.svg`;
      fs.writeFileSync(path.join(IMAGES_DIR, filename), makeSvg(p.name, colors));
      image = `/images/products/${filename}`;
    }
    const result = insertProduct.run(p.name, p.description, p.price, p.category, image, p.stock, p.rating);
    const productId = Number(result.lastInsertRowid);

    const reviewCount = 2 + (idx % 3);
    for (let i = 0; i < reviewCount; i++) {
      const reviewer = reviewerNames[(idx + i) % reviewerNames.length];
      const comment = reviewPool[(idx + i * 2) % reviewPool.length];
      const rating = 4 + ((idx + i) % 2);
      insertReview.run(productId, reviewer, rating, comment, Date.now() - i * 86400000);
    }
  });

  console.log(`Seeded ${products.length} products with reviews and local placeholder images.`);
}

seed();
