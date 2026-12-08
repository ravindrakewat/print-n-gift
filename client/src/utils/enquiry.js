import { optimizeImage } from './image';
/**
 * Helpers for the enquiry (request-a-quote) flow: WhatsApp links, status labels and
 * client-side image compression for reference photos.
 */

import { getApiBaseUrl } from '../services/api';
import { rebrand } from '../config/brand';

/** Image for an enquiry line item: the saved URL, or the product's thumbnail via the media API. */
export const enquiryItemImage = (item) =>
  item?.thumbnail || (item?.product ? `${getApiBaseUrl().replace(/\/$/, '')}/media/products/${item.product?._id || item.product}/thumb` : '/images/placeholder.svg');

/** wa.me link for a store number (digits with country code). Returns '' when not configured. */
export const whatsappLink = (number, text = '') => {
  const digits = String(number || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(rebrand(text))}` : ''}`;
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

/**
 * Prepare a customer or team photo (enquiry, review, installation) for upload: at most 1600px
 * on the longest side, JPEG (PNG when it has transparency), at most 2 MB. Shares the
 * optimiser in utils/image.js with the admin forms. Returns { name, data, size }.
 */
export const compressImage = async (file) => {
  const { name, data, size } = await optimizeImage(file, { maxSize: 1600, quality: 0.85, format: 'jpeg', maxBytes: 2 * 1024 * 1024 });
  return { name, data, size };
};
