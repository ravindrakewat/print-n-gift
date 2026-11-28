import React from 'react';
import { useCart } from '../../context/CartContext';
import { CheckCircle } from 'lucide-react';

/** Announces cart and app messages politely to screen readers as well as visually. */
const Toast = () => {
  const { toastMessage } = useCart();
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toastMessage && (
        <div className="toast" key={toastMessage}>
          <CheckCircle size={18} aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};

export default Toast;
