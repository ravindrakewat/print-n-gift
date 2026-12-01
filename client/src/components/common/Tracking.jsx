import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { initMetaPixel, track } from '../../utils/tracking';

/** Loads the Meta Pixel (when configured) and reports a PageView on every storefront route. */
const Tracking = () => {
  const { metaPixelId } = useStoreSettings();
  const { pathname } = useLocation();

  useEffect(() => {
    if (metaPixelId) initMetaPixel(metaPixelId);
  }, [metaPixelId]);

  useEffect(() => {
    if (!pathname.startsWith('/admin')) track('PageView');
  }, [pathname]); // fired once per page; queued until the pixel loads (utils/tracking.js)

  return null;
};

export default Tracking;
