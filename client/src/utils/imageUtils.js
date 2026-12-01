/** Neutral placeholder used when a product has no photo or its photo fails to load. */
const PLACEHOLDER_IMAGE = '/images/placeholder.svg';

/**
 * Returns the best image for a product: its thumbnail, else its first photo, else the placeholder.
 */
export const getProductImage = (product) => {
  if (!product) return PLACEHOLDER_IMAGE;
  return product.thumbnail || product.images?.[0]?.url || product.image || PLACEHOLDER_IMAGE;
};

/** Built-in photos for the standard categories, used until the admin uploads a category image. */
const CATEGORY_IMAGES = {
  'custom-mugs': '/images/categories/custom-mugs.jpg',
  'photo-frames': '/images/categories/photo-frames.jpg',
  'printed-t-shirts': '/images/categories/printed-t-shirts.jpg',
  'cushions-home': '/images/categories/cushions-home.jpg',
  'personalised-gifts': '/images/categories/personalised-gifts.jpg',
  'corporate-gifts': '/images/categories/corporate-gifts.jpg',
  'laser-cut-engraved': '/images/categories/laser-cut-engraved.jpg',
  'name-plate': '/images/categories/name-plate.jpg',
  'hoarding-signage': '/images/hoarding/hero.jpg',
};

/** Image for a category tile: the admin's upload, a built-in photo, or a gift photo. */
export const categoryImage = (category) =>
  category?.image || CATEGORY_IMAGES[category?.slug] || '/images/categories/personalised-gifts.jpg';

/** All gallery images for a product: thumbnail first, then gallery, without duplicates. */
export const getProductGallery = (product) => {
  if (!product) return [PLACEHOLDER_IMAGE];
  const urls = [product.thumbnail, ...(product.images || []).map((i) => i?.url)].filter(Boolean);
  const unique = [...new Set(urls)];
  return unique.length ? unique : [getProductImage(product)];
};

/** Second image for hover swaps on product cards, if the product has one. */
export const getProductAltImage = (product) => {
  const gallery = getProductGallery(product);
  return gallery.length > 1 ? gallery[1] : null;
};

/**
 * Formats image URLs for CDN image optimization & WebP format delivery.
 */
export const getOptimizedImageUrl = (url, options = {}) => {
  if (!url) return PLACEHOLDER_IMAGE;

  // If local public asset, return directly
  if (typeof url === 'string' && url.startsWith('/images/')) {
    return url;
  }

  const { width = 600, quality = 80, format = 'webp' } = options;

  // Handles Unsplash CDN parameters dynamically
  if (typeof url === 'string' && url.includes('images.unsplash.com')) {
    try {
      const urlObj = new URL(url);
      urlObj.searchParams.set('auto', 'format');
      urlObj.searchParams.set('fit', 'crop');
      urlObj.searchParams.set('w', width.toString());
      urlObj.searchParams.set('q', quality.toString());
      urlObj.searchParams.set('fm', format);
      return urlObj.toString();
    } catch (_) {
      return url;
    }
  }

  // Cloudinary transform support (e.g. /upload/ -> /upload/f_auto,q_auto,w_600/)
  if (typeof url === 'string' && url.includes('res.cloudinary.com')) {
    return url.replace('/upload/', `/upload/f_${format},q_${quality},w_${width}/`);
  }

  return url;
};

/**
 * onError handler for <img>: swap a broken product image for the placeholder once.
 * Usage: <img src={url} onError={handleImageError(product)} />
 */
export const handleImageError = () => (e) => {
  const img = e.currentTarget;
  if (img.dataset.fallback) return;
  img.dataset.fallback = '1';
  img.src = PLACEHOLDER_IMAGE;
};
