import React from 'react';
import { formatINR } from '../../../utils/format';

const Section = ({ title, children, open = false }) => (
  <details className="pdp-section" open={open}>
    <summary>
      <h2>{title}</h2>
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
        <Section title="Description" open>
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
        <Section title="Materials & size">
          <p>{ingredients.join(', ')}.</p>
          {product.allergenInformation && (
            <p className="pdp-note">
              <strong>Size:</strong> {product.allergenInformation}
            </p>
          )}
        </Section>
      )}

      {hasCare && (
        <Section title="Care & personalisation">
          {product.howToUse && <Paragraphs text={product.howToUse} />}
          {product.disclaimer && <p>{product.disclaimer}</p>}
          {product.nutritionalInformation && (
            <p>
              <strong>Personalisation:</strong> {product.nutritionalInformation}
            </p>
          )}
          {!ingredients.length && product.allergenInformation && (
            <p className="pdp-note">
              <strong>Size:</strong> {product.allergenInformation}
            </p>
          )}
        </Section>
      )}

      <Section title="Delivery">
        <ul className="pdp-list">
          <li>Every order is printed with your details after you place it.</li>
          <li>
            Delivery is free on orders above {formatINR(settings.freeShippingThreshold)}; otherwise a {formatINR(settings.defaultShippingCharge)} delivery
            charge applies. The exact charge for your pincode is shown at checkout.
          </li>
          <li>You can track your order from My Orders once it has been dispatched.</li>
          <li>
            Questions about an order? Contact us at{' '}
            <a className="link" href={`mailto:${settings.supportEmail}`}>
              {settings.supportEmail}
            </a>
            .
          </li>
        </ul>
      </Section>
    </div>
  );
};

export default ProductInfo;
