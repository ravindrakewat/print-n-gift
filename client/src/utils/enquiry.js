/**
 * Helpers for the enquiry (request-a-quote) flow: WhatsApp links, status labels and
 * client-side image compression for reference photos.
 */

import { getApiBaseUrl } from '../services/api';

/** Image for an enquiry line item: the saved URL, or the product's thumbnail via the media API. */
export const enquiryItemImage = (item) =>
  item?.thumbnail || (item?.product ? `${getApiBaseUrl().replace(/\/$/, '')}/media/products/${item.product?._id || item.product}/thumb` : '/images/placeholder.svg');

/** wa.me link for a store number (digits with country code). Returns '' when not configured. */
export const whatsappLink = (number, text = '') => {
  const digits = String(number || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};

/** wa.me link to message a customer from the admin panel (Indian 10-digit numbers). */
export const customerWhatsappLink = (phone, text = '') => whatsappLink(String(phone || '').replace(/\D/g, '').slice(-10), text);

export const productEnquiryMessage = (product, quantity = 1) =>
  `Hi Print-N-Gift! I'd like to customise "${product.name}" (qty ${quantity}).\n${window.location.origin}/product/${product.slug}`;

/** Steps shown to customers, in order. CANCELLED is handled separately. */
export const ENQUIRY_STEPS = [
  ['NEW', 'Received'],
  ['CONTACTED', 'We contact you'],
  ['DESIGNING', 'Design'],
  ['QUOTED', 'Quote'],
  ['CONFIRMED', 'Confirmed'],
  ['IN_PRODUCTION', 'Production'],
  ['DISPATCHED', 'Dispatched'],
  ['COMPLETED', 'Completed'],
];

export const ENQUIRY_STATUS = {
  NEW: ['New', 'warning'],
  CONTACTED: ['Contacted', 'info'],
  DESIGNING: ['Design in progress', 'info'],
  QUOTED: ['Quote shared', 'gold'],
  CONFIRMED: ['Order confirmed', 'success'],
  IN_PRODUCTION: ['In production', 'info'],
  DISPATCHED: ['Dispatched', 'gold'],
  COMPLETED: ['Completed', 'success'],
  CANCELLED: ['Closed', 'danger'],
};

export const CONTACT_LABEL = { WHATSAPP: 'WhatsApp', CALL: 'Phone call', EMAIL: 'Email' };

const MAX_DIMENSION = 1600;

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This file could not be read as an image.'));
    img.src = src;
  });

/**
 * Resize a photo to at most 1600px on its longest side and re-encode it as JPEG (PNG with
 * transparency stays PNG). Phone photos of 5–10 MB become a few hundred KB.
 */
export const compressImage = async (file) => {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    throw new Error(`${file.name}: please choose a JPG, PNG or WebP image.`);
  }
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  const keepPng = file.type === 'image/png' && file.size < 600 * 1024;
  if (!keepPng) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL(keepPng ? 'image/png' : 'image/jpeg', 0.82);
  const size = Math.floor(((data.length - data.indexOf(',') - 1) * 3) / 4);
  if (size > 2 * 1024 * 1024) throw new Error(`${file.name} is too large even after compressing. Please choose a smaller image.`);
  return { name: file.name.slice(0, 120), data, size };
};
