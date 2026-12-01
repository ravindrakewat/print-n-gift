import React from 'react';
import { useCart } from '../../context/CartContext';
import { CheckCircle } from 'lucide-react';
import { useT } from '../../i18n';

/** Announces cart and app messages politely to screen readers as well as visually. */
const Toast = () => {
  const { toastMessage } = useCart();
  const { t } = useT();
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toastMessage && (
        <div className="toast" key={toastMessage}>
          <CheckCircle size={18} aria-hidden="true" />
          <span>{t(toastMessage)}</span>
        </div>
      )}
    </div>
  );
};

export default Toast;
