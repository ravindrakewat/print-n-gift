import React from 'react';
import { Link } from 'react-router-dom';
import { Phone, Mail, Send, MapPin, Clock, ClipboardList, Navigation } from 'lucide-react';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { WhatsAppIcon } from '../components/common/WhatsAppButton';
import { useQuickEnquiry } from '../components/enquiry/QuickEnquiry';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import { whatsappLink } from '../utils/enquiry';
import { trackContact } from '../utils/tracking';
import { t } from '../i18n';
import { BRAND, isRebranded } from '../config/brand';

/** Every way to reach the team, biggest and fastest first. */
const Contact = () => {
  usePageTitle('Contact us');
  const s = useStoreSettings();
  const quick = useQuickEnquiry();
  const wa = whatsappLink(s.whatsappNumber, "Hi Print-N-Gift! I'd like to know more about a custom order.");
  const hours = s.enquiryResponseHours || 24;

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Contact us' }]} />
      <header className="page-hero">
        <span className="eyebrow">{t("We’re here to help")}</span>
        <h1>{t("Talk to us about your gift")}</h1>
        <p className="lead">{t('Share your idea and we’ll reply within {hours} hours with a design and price. No payment needed to ask.', { hours })}</p>
      </header>

      <div className="contact-grid">
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className="contact-card is-whatsapp" onClick={() => trackContact('whatsapp')}>
            <span className="contact-icon">
              <WhatsAppIcon size={26} />
            </span>
            <strong>{t("Chat on WhatsApp")}</strong>
            <span>{t("Fastest reply. Send photos and designs directly.")}</span>
          </a>
        )}
        <button type="button" className="contact-card is-quote" onClick={() => quick.open({ title: 'Get a free quote' })}>
          <span className="contact-icon">
            <Send size={24} />
          </span>
          <strong>{t("Get a call back")}</strong>
          <span>{t("Leave your name and number — we’ll contact you.")}</span>
        </button>
        {s.supportPhone && (
          <a href={`tel:${s.supportPhone.replace(/\s/g, '')}`} className="contact-card" onClick={() => trackContact('phone')}>
            <span className="contact-icon">
              <Phone size={24} />
            </span>
            <strong>{t("Call us")}</strong>
            <span>{s.supportPhone}</span>
          </a>
        )}
        {s.supportEmail && (
          <a href={`mailto:${s.supportEmail}`} className="contact-card" onClick={() => trackContact('email')}>
            <span className="contact-icon">
              <Mail size={24} />
            </span>
            <strong>{t("Email us")}</strong>
            <span>{s.supportEmail}</span>
          </a>
        )}
        <Link to="/enquiry" className="contact-card">
          <span className="contact-icon">
            <ClipboardList size={24} />
          </span>
          <strong>{t("Detailed enquiry")}</strong>
          <span>{t("Add products, photos, quantities and dates.")}</span>
        </Link>
      </div>

      {s.businessAddress && (
        <section className="contact-visit" aria-labelledby="visit-title">
          <div className="contact-visit-info">
            <span className="eyebrow">{t('Visit our store')}</span>
            <h2 id="visit-title">{isRebranded ? BRAND : s.legalBusinessName || s.storeName}</h2>
            <p className="contact-visit-address">
              <MapPin size={20} aria-hidden="true" />
              <span>{s.businessAddress}</span>
            </p>
            <p className="contact-visit-address">
              <Clock size={20} aria-hidden="true" />
              <span>{t('We reply within {hours} hours, Monday to Saturday.', { hours })}</span>
            </p>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(s.businessAddress)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
                onClick={() => trackContact('directions')}
              >
                <Navigation size={18} /> {t('Get directions')}
              </a>
              {s.supportPhone && (
                <a href={`tel:${s.supportPhone.replace(/\s/g, '')}`} className="btn btn-outline" onClick={() => trackContact('phone')}>
                  <Phone size={18} /> {t('Call us')}
                </a>
              )}
            </div>
          </div>
          <iframe
            className="contact-map"
            title={t('Map showing our store location')}
            src={`https://www.google.com/maps?q=${encodeURIComponent(s.businessAddress)}&output=embed`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </section>
      )}

      {!s.businessAddress && (
        <ul className="contact-facts">
          <li>
            <Clock size={18} aria-hidden="true" /> {t('We reply within {hours} hours, Monday to Saturday.', { hours })}
          </li>
        </ul>
      )}
    </div>
  );
};

export default Contact;
