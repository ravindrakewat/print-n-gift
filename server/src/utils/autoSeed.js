const { User, Category } = require('../models');

/**
 * Development only: when the database is empty, create a local admin, a test customer and a
 * starter set of categories so the store can be tried out. No products, banners or coupons are
 * created; add real ones from the admin panel. Never runs in production.
 */
const seedIfEmpty = async () => {
  if (process.env.NODE_ENV === 'production') {
    console.warn('[AutoSeed] Skipped: auto-seeding is disabled in production.');
    return;
  }

  try {
    const categoryCount = await Category.countDocuments();
    if (categoryCount > 0) {
      return;
    }

    console.log('[AutoSeed] Database is empty. Creating development users and starter categories...');

    await User.create({
      firstName: 'Store',
      lastName: 'Admin',
      name: 'Store Admin',
      email: 'admin@example.com',
      phone: '9876543210',
      password: 'AdminPassword123',
      role: 'admin',
      isVerified: true,
    });

    await User.create({
      firstName: 'Test',
      lastName: 'Customer',
      name: 'Test Customer',
      email: 'customer@example.com',
      phone: '9876543211',
      password: 'CustomerPassword123',
      role: 'user',
      isVerified: true,
    });

    await Category.insertMany([
      { name: 'Custom Mugs', slug: 'custom-mugs', description: 'Mugs printed with your photos, names and messages.', isActive: true },
      { name: 'Photo Frames', slug: 'photo-frames', description: 'Personalised frames for your favourite memories.', isActive: true },
      { name: 'Printed T-Shirts', slug: 'printed-t-shirts', description: 'T-shirts printed with your design, photo or text.', isActive: true },
      { name: 'Cushions & Home', slug: 'cushions-home', description: 'Printed cushions, clocks and home décor.', isActive: true },
      { name: 'Personalised Gifts', slug: 'personalised-gifts', description: 'Keychains, bottles, wallets and more, made just for them.', isActive: true },
      { name: 'Corporate Gifts', slug: 'corporate-gifts', description: 'Branded merchandise with your company logo.', isActive: true },
    ]);

    console.log('[AutoSeed] Done. Development admin: admin@example.com / AdminPassword123');
  } catch (err) {
    console.error('[AutoSeed] Error during seeding:', err);
  }
};

module.exports = { seedIfEmpty };
