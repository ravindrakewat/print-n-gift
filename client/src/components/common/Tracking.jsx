import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { loadStoreSettings } from '../../hooks/useStoreSettings';
import { DEFAULT_PIXEL_ID, contactJustTracked, initMetaPixel, isTrackablePage, trackContact, trackPageView } from '../../utils/tracking';

// Which contact channel a link opens, judged from its address only (the number is never sent).
const channelOf = (href) => {
  if (/^tel:/i.test(href)) return 'phone';
  if (/^mailto:/i.test(href)) return 'email';
  if (/(^https?:\/\/)?(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(href) || /^whatsapp:/i.test(href)) return 'whatsapp';
  return '';
};

/**
 * Loads the Meta Pixel once (ID from Admin → Settings, else VITE_META_PIXEL_ID), reports one
 * PageView per storefront page, and a Contact for every WhatsApp / call / email link tap.
 */
const Tracking = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    let active = true;
    loadStoreSettings().then((s) => active && initMetaPixel(s.metaPixelId || DEFAULT_PIXEL_ID));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    trackPageView(pathname); // queued until the pixel loads (utils/tracking.js)
  }, [pathname]);

  // One listener covers every contact link on the site, including ones without their own
  // tracking. Buttons that already report a more specific channel are not counted twice.
  useEffect(() => {
    const onClick = (e) => {
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!link || contactJustTracked() || !isTrackablePage(window.location.pathname)) return;
      const channel = channelOf(link.getAttribute('href') || '');
      if (channel) trackContact(channel);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
};

export default Tracking;
