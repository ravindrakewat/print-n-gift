import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MessageCircle, Instagram, Facebook, Youtube, Linkedin, ArrowRight, Sparkles, Palette, BadgeIndianRupee, Users, ShieldCheck, Landmark, MapPin } from 'lucide-react';
import { useCategories } from '../../hooks/useCategories';
import { useStoreSettings } from '../../hooks/useStoreSettings';
import { whatsappLink } from '../../utils/enquiry';
import { t } from '../../i18n';
import { BRAND } from '../../config/brand';

const SOCIAL = [
  ['instagram', Instagram, 'Instagram'],
  ['facebook', Facebook, 'Facebook'],
  ['youtube', Youtube, 'YouTube'],
  ['linkedin', Linkedin, 'LinkedIn'],
];

const Footer = () => {
  const { categories } = useCategories();
  const settings = useStoreSettings();
  const year = new Date().getFullYear();
  const wa = whatsappLink(settings.whatsappNumber, "Hi Print-N-Gift! I'd like to know more about a custom order.");
  const socials = SOCIAL.filter(([key]) => settings.socialLinks?.[key]);

  const promises = [
    [Sparkles, 'Made to order', 'Personalised with your photos, names & logos'],
    [Palette, 'Free design mock-up', 'See your design before it is made'],
    [BadgeIndianRupee, 'Pay after approval', 'No payment to send an enquiry'],
    [Users, 'Bulk & corporate', 'Special rates for large orders'],
  ];

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-cta">
          <div>
            <h2>{t("Have something special in mind?")}</h2>
            <p>{t('Tell us your idea — we’ll share a free design mock-up and price within {hours} hours.', { hours: settings.enquiryResponseHours || 24 })}</p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Link to="/enquiry" className="btn btn-gold btn-lg">
              {t('Start an enquiry')} <ArrowRight size={18} />
            </Link>
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-lg footer-ghost">
                <MessageCircle size={18} /> {t("WhatsApp")}
              </a>
            )}
          </div>
        </div>

        <ul className="footer-promises">
          {promises.map(([Icon, title, text]) => (
            <li key={title}>
              <span className="footer-promise-icon" aria-hidden="true">
                <Icon size={20} />
              </span>
              <span>
                <strong>{t(title)}</strong>
                <span>{t(text)}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="footer-grid">
          <div className="footer-brand">
            <Link to="/" className="brand" aria-label={t("Print-N-Gift home")}>
              <img src="/logo.svg" alt="" width="48" height="48" loading="lazy" />
              <span className="brand-text">
                <span className="brand-name">{t("Print-N-Gift")}</span>
                <span className="brand-tag">{t("Personalised prints & gifts")}</span>
              </span>
            </Link>
            <p>{t("Personalised gifts, laser-engraved keepsakes and corporate merchandise — designed with you and made to order in India.")}</p>
            {socials.length > 0 && (
              <ul className="footer-social" aria-label={t("Follow us")}>
                {socials.map(([key, Icon, label]) => (
                  <li key={key}>
                    <a href={settings.socialLinks[key]} target="_blank" rel="noopener noreferrer" aria-label={label}>
                      <Icon size={18} />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <nav aria-label={t("Shop")}>
            <h2>{t("Shop")}</h2>
            <ul>
              <li>
                <Link to="/shop">{t("All products")}</Link>
              </li>
              {categories.slice(0, 7).map((c) => (
                <li key={c._id}>
                  <Link to={c.slug === 'hoarding-signage' ? '/hoarding' : `/category/${c.slug}`}>{t(c.name)}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={t("Customer care")}>
            <h2>{t("Customer care")}</h2>
            <ul>
              <li>
                <Link to="/enquiry">{t("Request a custom order")}</Link>
              </li>
              <li>
                <Link to="/enquiries">{t("Track my enquiries")}</Link>
              </li>
              <li>
                <Link to="/cart">{t("Quote list")}</Link>
              </li>
              <li>
                <Link to="/wishlist">{t("Wishlist")}</Link>
              </li>
              <li>
                <Link to="/contact">{t("Contact us")}</Link>
              </li>
              <li>
                <Link to="/refund-policy">{t("Cancellation & refunds")}</Link>
              </li>
            </ul>
          </nav>

          <div>
            <h2>{t("Get in touch")}</h2>
            <ul className="footer-contact">
              {wa && (
                <li>
                  <MessageCircle size={16} aria-hidden="true" />
                  <a href={wa} target="_blank" rel="noopener noreferrer">
                    {t("Chat on WhatsApp")}
                  </a>
                </li>
              )}
              {settings.supportPhone && (
                <li>
                  <Phone size={16} aria-hidden="true" />
                  <a href={`tel:${settings.supportPhone.replace(/\s/g, '')}`}>{settings.supportPhone}</a>
                </li>
              )}
              {settings.supportEmail && (
                <li>
                  <Mail size={16} aria-hidden="true" />
                  <a href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a>
                </li>
              )}
              {settings.businessAddress && (
                <li className="footer-address">
                  <MapPin size={16} aria-hidden="true" />
                  <Link to="/contact">{settings.businessAddress}</Link>
                </li>
              )}
              {!wa && !settings.supportPhone && !settings.supportEmail && (
                <li>
                  <ArrowRight size={16} aria-hidden="true" />
                  <Link to="/enquiry">{t("Send us an enquiry")}</Link>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="footer-pay">
          <p className="footer-pay-secure">
            <ShieldCheck size={20} aria-hidden="true" />
            <span>
              <strong>{t('100% secure payments')}</strong>
              <span>{t('Powered by Razorpay · pay only after you approve the design')}</span>
            </span>
          </p>
          <ul className="footer-pay-list" aria-label={t('We accept')}>
            <li className="pay-badge pay-upi" title="UPI">
              <span>UPI</span>
            </li>
            <li className="pay-badge pay-visa" title="Visa">
              <span>VISA</span>
            </li>
            <li className="pay-badge pay-mc" title="Mastercard">
              <svg viewBox="0 0 38 24" width="34" height="22" aria-hidden="true">
                <circle cx="14" cy="12" r="9" fill="#EB001B" />
                <circle cx="24" cy="12" r="9" fill="#F79E1B" />
                <path d="M19 4.6a9 9 0 0 1 0 14.8a9 9 0 0 1 0-14.8z" fill="#FF5F00" />
              </svg>
              <span className="sr-only">Mastercard</span>
            </li>
            <li className="pay-badge pay-rupay" title="RuPay">
              <span>
                Ru<b>Pay</b>
              </span>
            </li>
            <li className="pay-badge pay-text" title={t('Net banking')}>
              <Landmark size={15} aria-hidden="true" />
              <span>{t('Net banking')}</span>
            </li>
          </ul>
        </div>

        <div className="footer-legal">
          <span>© {year} {BRAND}. {t('All rights reserved.')}</span>
          <span className="footer-legal-links">
            <Link to="/privacy-policy">{t("Privacy policy")}</Link>
            <Link to="/terms">{t("Terms")}</Link>
            <Link to="/refund-policy">{t("Refunds")}</Link>
          </span>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
