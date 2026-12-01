import React from 'react';
import { t } from '../../../i18n';

const Section = ({ title, children, open = false }) => (
  <details className="pdp-section" open={open}>
    <summary>
      <h2>{t(title)}</h2>
    </summary>
    <div className="pdp-section-body">{children}</div>
  </details>
);

const Paragraphs = ({ text }) =>
  String(text)
    .split(/\n{2,}/)
    .map((p, i) => <p key={i}>{p}</p>);

/** Description, materials, care and delivery details as native, accessible disclosures. */
const ProductInfo = ({ product, settings }) => {
  const ingredients = (product.ingredients || []).filter(Boolean);
  const highlights = (product.benefits || []).filter(Boolean);
  const hasCare = product.howToUse || product.disclaimer || product.allergenInformation || product.nutritionalInformation;

  return (
    <div className="pdp-info">
      {product.description && (
        <Section title={t("Description")} open>
          <Paragraphs text={product.description} />
          {highlights.length > 0 && (
            <ul className="pdp-list">
              {highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {ingredients.length > 0 && (
        <Section title={t("Materials & size")}>
          <p>{ingredients.join(', ')}.</p>
          {product.allergenInformation && (
            <p className="pdp-note">
              <strong>{t("Size:")}</strong> {product.allergenInformation}
            </p>
          )}
        </Section>
      )}

      {hasCare && (
        <Section title={t("Care & personalisation")}>
          {product.howToUse && <Paragraphs text={product.howToUse} />}
          {product.disclaimer && <p>{product.disclaimer}</p>}
          {product.nutritionalInformation && (
            <p>
              <strong>{t("Personalisation:")}</strong> {product.nutritionalInformation}
            </p>
          )}
          {!ingredients.length && product.allergenInformation && (
            <p className="pdp-note">
              <strong>{t("Size:")}</strong> {product.allergenInformation}
            </p>
          )}
        </Section>
      )}

      <Section title={t("How ordering works")}>
        <ol className="pdp-list">
          <li>{t("Send an enquiry with your text, photos or logo — no payment needed.")}</li>
          <li>{t('Our team contacts you within {hours} hours and shares a design mock-up with the final price.', { hours: settings.enquiryResponseHours || 24 })}</li>
          <li>{t("Once you approve the design and pay, we print, quality-check and deliver your order.")}</li>
          <li>{t("Delivery charges depend on your location and order size and are included in your quote.")}</li>
          {(settings.supportEmail || settings.supportPhone) && (
            <li>
              {t("Questions? Contact us")}
              {settings.supportPhone && (
                <>
                  {' '}on{' '}
                  <a className="link" href={`tel:${settings.supportPhone.replace(/\s/g, '')}`}>
                    {settings.supportPhone}
                  </a>
                </>
              )}
              {settings.supportEmail && (
                <>
                  {settings.supportPhone ? ' or ' : ' at '}
                  <a className="link" href={`mailto:${settings.supportEmail}`}>
                    {settings.supportEmail}
                  </a>
                </>
              )}
              .
            </li>
          )}
        </ol>
      </Section>
    </div>
  );
};

export default ProductInfo;
