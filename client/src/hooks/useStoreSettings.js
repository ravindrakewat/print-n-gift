import { useEffect, useState } from 'react';
import API from '../services/api';
import { BRAND, brandOf, isRebranded } from '../config/brand';

const DEFAULTS = {
  storeName: BRAND,
  supportEmail: '',
  supportPhone: '',
  freeShippingThreshold: 999,
  defaultShippingCharge: 50,
  codAvailable: true,
  estimatedDispatchDays: 1,
  estimatedDeliveryDays: 4,
};

let cache = null;
let inflight = null;

const load = () => {
  if (cache) return Promise.resolve(cache);
  if (!inflight) {
    inflight = API.get('/settings/public')
      .then((res) => {
        cache = { ...DEFAULTS, ...(res.data?.data || {}) };
        cache.storeName = brandOf(cache.storeName);
        if (isRebranded) cache.legalBusinessName = BRAND;
        return cache;
      })
      .catch(() => DEFAULTS)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
};

/** The same settings as a promise (falls back to defaults if the request fails). */
export const loadStoreSettings = () => load();

/** Public store settings (shipping thresholds, contact info), fetched once per session. */
export const useStoreSettings = () => {
  const [settings, setSettings] = useState(cache || DEFAULTS);
  useEffect(() => {
    let active = true;
    load().then((s) => active && setSettings(s));
    return () => {
      active = false;
    };
  }, []);
  return settings;
};
