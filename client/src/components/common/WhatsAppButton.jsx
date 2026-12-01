import React from 'react';
import { useLocation } from 'react-router-dom';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { whatsappLink } from '../../utils/enquiry';
import { trackContact } from '../../utils/tracking';
import { useQuickEnquiry } from '../enquiry/QuickEnquiry';
import { t } from '../../i18n';

/** WhatsApp's glyph (simple path, no external asset). */
export const WhatsAppIcon = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.93.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.24-9.43 9.44-9.43a9.37 9.37 0 0 1 6.67 2.77 9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.24 9.43-9.44 9.43m8.03-17.46A11.27 11.27 0 0 0 12.05.72C5.79.72.7 5.8.7 12.06c0 2 .52 3.95 1.52 5.67L.6 23.6l6-1.57a11.32 11.32 0 0 0 5.43 1.38h.01c6.26 0 11.35-5.09 11.35-11.35 0-3.03-1.18-5.88-3.32-8.02" />
  </svg>
);

/** Floating "Chat on WhatsApp" button, shown when the store has a WhatsApp number. */
const WhatsAppButton = () => {
  const settings = useStoreSettings();
  const location = useLocation();
  const quick = useQuickEnquiry();
  // The enquiry form already offers WhatsApp; avoid covering its submit button on phones.
  if (location.pathname.startsWith('/enquiry')) return null;
  const href = whatsappLink(settings.whatsappNumber, "Hi Print-N-Gift! I'd like to know more about a custom order.");
  // No WhatsApp number configured: offer the two-field quote form instead, so visitors
  // always have a one-tap way to reach the team.
  if (!href) {
    return (
      <button type="button" className="wa-fab quote-fab" onClick={() => quick.open({})} aria-label={t("Get a free quote")}>
        <span aria-hidden="true" style={{ fontSize: 22, lineHeight: 1 }}>✦</span>
        <span className="wa-fab-label">{t("Get a free quote")}</span>
      </button>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="wa-fab" aria-label={t("Chat with us on WhatsApp")} onClick={() => trackContact('whatsapp')}>
      <WhatsAppIcon size={28} />
      <span className="wa-fab-label">{t("Chat with us")}</span>
    </a>
  );
};

export default WhatsAppButton;
