import React, { useEffect, useState } from 'react';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { t } from '../../i18n';

/** One message at a time, rotating gently. Pauses on hover/focus and for reduced motion. */
const AnnouncementBar = () => {
  const settings = useStoreSettings();
  const messages = [
    'Personalise with your photo, name, message or logo',
    'Free design mock-up — pay only after you approve',
    'Hoardings, flex & shop boards — printed and installed',
    'Bulk & corporate gifting at special rates',
    t('Send an enquiry — we reply within {hours} hours', { hours: settings.enquiryResponseHours || 24 }),
  ];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (paused || reduce) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % messages.length), 4500);
    return () => clearInterval(timer);
  }, [paused, messages.length]);

  return (
    <div
      className="announcement"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <p key={index} className="announcement-text" aria-live="off">
        {t(messages[index])}
      </p>
    </div>
  );
};

export default AnnouncementBar;
