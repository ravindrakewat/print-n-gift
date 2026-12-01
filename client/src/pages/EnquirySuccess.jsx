import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, MessageCircle, ClipboardList, ArrowRight, Palette, BadgeIndianRupee, PhoneCall } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import { whatsappLink, CONTACT_LABEL } from '../utils/enquiry';
import { t } from '../i18n';
import { trackContact } from '../utils/tracking';

const EnquirySuccess = () => {
  const { enquiryNumber } = useParams();
  const { state } = useLocation();
  const { isAuthenticated } = useAuth();
  const settings = useStoreSettings();
  usePageTitle('Enquiry sent');

  const enquiry = state?.enquiry;
  const hours = settings.enquiryResponseHours || 24;
  const how = CONTACT_LABEL[enquiry?.preferredContact] || 'WhatsApp or phone';
  const wa = whatsappLink(settings.whatsappNumber, t('Hi Print-N-Gift! My enquiry number is {number}. I’d like to share my design files.', { number: enquiryNumber }));

  return (
    <div className="container container-narrow page">
      <div className="card success-card">
        <div className="success-icon" aria-hidden="true">
          <CheckCircle2 size={44} />
        </div>
        <h1 className="h1">{enquiry?.name ? t('Thank you, {name}! We’ve got your enquiry', { name: enquiry.name.split(' ')[0] }) : t('Thank you! We’ve got your enquiry')}</h1>
        <p className="muted">
          {t('Our team will contact you on {how}{phone} within {hours} hours. Nothing has been charged.', { how: t(how), phone: enquiry?.phone ? ` (${enquiry.phone})` : '', hours })}
        </p>
        <p className="order-ref">
          {t('Enquiry number')} <strong>{enquiryNumber}</strong>
        </p>

        {enquiry?.items?.length > 0 && (
          <div className="success-items" style={{ width: '100%', textAlign: 'left' }}>
            <h2 className="success-label">{t("You asked about")}</h2>
            <ul>
              {enquiry.items.map((i) => (
                <li key={i.name}>
                  <span>{i.name}</span>
                  <span className="muted">× {i.quantity}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ol className="next-steps">
          <li>
            <PhoneCall size={18} aria-hidden="true" />
            <span>
              <strong>{t("We contact you")}</strong> {t('to understand the details.')}
            </span>
          </li>
          <li>
            <Palette size={18} aria-hidden="true" />
            <span>
              <strong>{t("We share a design mock-up")}</strong> {t('and the final price.')}
            </span>
          </li>
          <li>
            <BadgeIndianRupee size={18} aria-hidden="true" />
            <span>
              <strong>{t("You approve and pay")}</strong>{t(', then we print and deliver.')}
            </span>
          </li>
        </ol>

        <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp" onClick={() => trackContact('whatsapp-after-enquiry')}>
              <MessageCircle size={16} /> {t("Send files on WhatsApp")}
            </a>
          )}
          {isAuthenticated ? (
            <Link to={`/enquiries/${enquiryNumber}`} className="btn">
              <ClipboardList size={16} /> {t("Track this enquiry")}
            </Link>
          ) : null}
          <Link to="/shop" className="btn btn-primary">
            {t('Continue browsing')} <ArrowRight size={16} />
          </Link>
        </div>
        {!isAuthenticated && (
          <p className="text-sm muted">
            {t('Keep your enquiry number handy.')} <Link to="/register" className="link">{t("Create an account")}</Link> {t("to track future enquiries online.")}
          </p>
        )}
      </div>
    </div>
  );
};

export default EnquirySuccess;
