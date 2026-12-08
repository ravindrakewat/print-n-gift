import { useEffect, useState } from 'react';
import { categoryService } from '../services/categoryService';
import { BRAND } from '../config/brand';

// Categories change rarely; share one request across all components for 5 minutes.
let cache = null;
let cachedAt = 0;
let inflight = null;
const TTL = 5 * 60 * 1000;

const loadCategories = () => {
  if (cache && Date.now() - cachedAt < TTL) return Promise.resolve(cache);
  if (!inflight) {
    inflight = categoryService
      .getPublicCategories()
      .then((res) => {
        cache = Array.isArray(res?.data) ? res.data : [];
        cachedAt = Date.now();
        return cache;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
};

export const useCategories = () => {
  const [categories, setCategories] = useState(cache || []);
  const [loading, setLoading] = useState(!cache);

  useEffect(() => {
    let active = true;
    loadCategories()
      .then((list) => active && setCategories(list))
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  return { categories, loading };
};

/** Set document.title consistently. */
export const usePageTitle = (title) => {
  useEffect(() => {
    document.title = title ? `${title} | ${BRAND}` : `${BRAND} | Prints, Gifts & Signage`;
  }, [title]);
};
