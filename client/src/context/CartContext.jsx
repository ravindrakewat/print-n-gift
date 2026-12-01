import React, { createContext, useState, useEffect, useContext, useCallback, useRef } from 'react';

const MAX_QTY = 99;
import { cartService } from '../services/cartService';
import { useAuth } from './AuthContext';
import { track } from '../utils/tracking';
import { t } from '../i18n';

const CartContext = createContext();

export const CartProvider = ({ children }) => {
  const { user, isAuthenticated, authStatus } = useAuth();
  
  const [guestCart, setGuestCart] = useState(() => {
    try {
      const saved = localStorage.getItem('printngift_guest_cart');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  });

  const [serverCart, setServerCart] = useState({ items: [], subtotal: 0, itemCount: 0 });
  const [loading, setLoading] = useState(false);
  // True once the signed-in user's server cart has been loaded (or merged) at least once.
  const [serverLoaded, setServerLoaded] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Sync guest cart to localStorage
  useEffect(() => {
    if (!isAuthenticated) {
      try {
        localStorage.setItem('printngift_guest_cart', JSON.stringify(guestCart));
      } catch (e) {
        console.error('Failed to save guest cart to localStorage', e);
      }
    }
  }, [guestCart, isAuthenticated]);

  const toastTimer = useRef(null);
  const showToast = useCallback((message) => {
    clearTimeout(toastTimer.current);
    setToastMessage(message);
    toastTimer.current = setTimeout(() => setToastMessage(null), 3000);
  }, []);

  // Fetch server cart for authenticated users
  const fetchServerCart = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setLoading(true);
      const res = await cartService.getCart();
      if (res.data) {
        setServerCart(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch server cart', err);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  // Handle Login Cart Merge
  const handleLoginCartMerge = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const savedGuest = localStorage.getItem('printngift_guest_cart');
      const guestItems = savedGuest ? JSON.parse(savedGuest) : [];

      if (guestItems && guestItems.length > 0) {
        const payload = guestItems.map((item) => ({
          productId: item.product,
          quantity: item.quantity,
        }));

        const res = await cartService.mergeCart(payload);
        setServerCart(res.data);
        localStorage.removeItem('printngift_guest_cart');
        setGuestCart([]);
        showToast('Your quote list has been saved to your account');
      } else {
        await fetchServerCart();
      }
    } catch (err) {
      console.error('Failed to merge guest cart', err);
      await fetchServerCart();
    }
  }, [isAuthenticated, fetchServerCart]);

  useEffect(() => {
    if (authStatus === 'AUTHENTICATED') {
      handleLoginCartMerge().finally(() => setServerLoaded(true));
    } else if (authStatus === 'UNAUTHENTICATED') {
      setServerCart({ items: [], subtotal: 0, itemCount: 0 });
      setServerLoaded(false);
    }
  }, [authStatus, handleLoginCartMerge]);

  // Add to Cart
  const addToCart = async (product, quantity = 1) => {
    const productId = product._id || product.id;
    track('AddToCart', { content_ids: [productId], content_name: product.name, content_type: 'product', value: (product.sellingPrice || 0) * quantity, currency: 'INR' });

    if (isAuthenticated) {
      try {
        setLoading(true);
        const res = await cartService.addToCart(productId, quantity);
        setServerCart(res.data);
        showToast(t('Added “{name}” to your quote list', { name: product.name }));
      } catch (err) {
        showToast(err.response?.data?.message || 'Could not add this to your quote list');
      } finally {
        setLoading(false);
      }
    } else {
      // Guest localStorage cart
      setGuestCart((prev) => {
        const idx = prev.findIndex((i) => i.product === productId);
        if (idx > -1) {
          return prev.map((item, i) => (i === idx ? { ...item, quantity: Math.min(MAX_QTY, item.quantity + quantity) } : item));
        }
        const sellingPrice = product.sellingPrice || product.price || 0;
        const mrp = product.mrp || product.originalPrice || sellingPrice;
        return [
          ...prev,
          {
            product: productId,
            name: product.name,
            slug: product.slug,
            price: sellingPrice,
            mrp,
            image: product.thumbnail || product.images?.[0]?.url || '',
            quantity: Math.min(MAX_QTY, quantity),
            stockStatus: product.stockStatus || 'IN_STOCK',
          },
        ];
      });
      showToast(t('Added “{name}” to your quote list', { name: product.name }));
    }
  };

  // Update Item Quantity
  const updateQuantity = async (productId, newQuantity) => {
    if (newQuantity <= 0) {
      removeFromCart(productId);
      return;
    }

    if (isAuthenticated) {
      try {
        setLoading(true);
        const res = await cartService.updateCartItem(productId, newQuantity);
        setServerCart(res.data);
      } catch (err) {
        showToast(err.response?.data?.message || 'Failed to update quantity');
      } finally {
        setLoading(false);
      }
    } else {
      setGuestCart((prev) =>
        prev.map((item) => (item.product === productId ? { ...item, quantity: Math.min(MAX_QTY, newQuantity) } : item))
      );
    }
  };

  // Remove Item from Cart
  const removeFromCart = async (productId) => {
    if (isAuthenticated) {
      try {
        setLoading(true);
        const res = await cartService.removeCartItem(productId);
        setServerCart(res.data);
        showToast('Removed from your quote list');
      } catch (err) {
        showToast('Failed to remove item');
      } finally {
        setLoading(false);
      }
    } else {
      const itemToRemove = guestCart.find((i) => i.product === productId);
      setGuestCart((prev) => prev.filter((i) => i.product !== productId));
      if (itemToRemove) showToast(`Removed "${itemToRemove.name}" from your quote list`);
    }
  };

  // Clear Cart. { silent: true } after checkout: the server already emptied the cart when
  // the order was placed, so just reset local state without another request or toast.
  const clearCart = async ({ silent = false } = {}) => {
    if (silent) {
      setServerCart({ items: [], subtotal: 0, itemCount: 0 });
      setGuestCart([]);
      try {
        localStorage.removeItem('printngift_guest_cart');
      } catch (_) {}
      return;
    }
    if (isAuthenticated) {
      try {
        setLoading(true);
        const res = await cartService.clearCart();
        setServerCart(res.data);
        showToast('Quote list cleared');
      } catch (err) {
        showToast('Could not clear your quote list');
      } finally {
        setLoading(false);
      }
    } else {
      setGuestCart([]);
      localStorage.removeItem('printngift_guest_cart');
      showToast('Quote list cleared');
    }
  };

  // Formatted items & subtotals
  const safeGuestCart = Array.isArray(guestCart) ? guestCart : [];
  const safeServerItems = Array.isArray(serverCart?.items) ? serverCart.items : [];

  const activeItems = isAuthenticated
    ? safeServerItems.map((i) => ({
        product: i.product?._id || i.product,
        name: i.product?.name || 'Product',
        slug: i.product?.slug || '',
        price: i.product?.sellingPrice || i.price || 0,
        mrp: i.product?.mrp || i.mrp || 0,
        image: i.product?.thumbnail || i.product?.images?.[0]?.url || '',
        quantity: i.quantity || 1,
        stockStatus: i.product?.stockStatus || 'IN_STOCK',
      }))
    : safeGuestCart;

  const cartCount = isAuthenticated
    ? (serverCart?.itemCount || 0)
    : safeGuestCart.reduce((acc, item) => acc + (item.quantity || 0), 0);

  const cartSubtotal = isAuthenticated
    ? (serverCart?.subtotal || 0)
    : safeGuestCart.reduce((acc, item) => acc + (item.price || 0) * (item.quantity || 0), 0);

  return (
    <CartContext.Provider
      value={{
        cartItems: activeItems,
        cartCount,
        cartSubtotal,
        loading,
        cartReady: authStatus !== 'LOADING' && (!isAuthenticated || serverLoaded),
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => useContext(CartContext);
