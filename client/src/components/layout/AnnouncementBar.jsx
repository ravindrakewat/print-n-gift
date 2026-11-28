import React, { useEffect, useState } from 'react';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { formatINR } from '../../utils/format';

/** One message at a time, rotating gently. Pauses on hover/focus and for reduced motion. */
const AnnouncementBar = () => {
  const settings = useStoreSettings();
  const messages = [
    `Free delivery on orders above ${formatINR(settings.freeShippingThreshold)}`,
    'Personalise with your photo, name or message',
    'Bulk & corporate gifting available',
    settings.codAvailable ? 'Cash on delivery & secure online payments' : 'Secure online payments',
  ];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (paused || reduce) return undefined;
    const t = setInterval(() => setIndex((i) => (i + 1) % messages.length), 4500);
    return () => clearInterval(t);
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
        {messages[index]}
      </p>
    </div>
  );
};

export default AnnouncementBar;
