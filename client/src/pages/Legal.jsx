import React from 'react';
import { Link } from 'react-router-dom';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { useStoreSettings } from '../hooks/useStoreSettings';
import { usePageTitle } from '../hooks/useCategories';
import { BRAND, brandOf, isRebranded } from '../config/brand';

const UPDATED = '29 November 2026';

const ContactLine = ({ s }) => (
  <>
    {s.supportEmail && (
      <>
        email <a className="link" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>
      </>
    )}
    {s.supportEmail && s.supportPhone && ' or '}
    {s.supportPhone && (
      <>
        call <a className="link" href={`tel:${s.supportPhone.replace(/\s/g, '')}`}>{s.supportPhone}</a>
      </>
    )}
    {!s.supportEmail && !s.supportPhone && (
      <>
        use our <Link className="link" to="/contact">contact page</Link>
      </>
    )}
  </>
);

const Privacy = ({ s }) => (
  <>
    <p>
      This policy explains how {s.legalBusinessName} (“{s.storeName}”, “we”) collects and uses your information when you visit our website,
      send an enquiry or place an order.
    </p>
    <h2>Information we collect</h2>
    <ul>
      <li>Contact details you give us: name, mobile number, email, city and pincode, and delivery address when an order is confirmed.</li>
      <li>Order details: products, quantities, the text and designs you want printed, and photos or logos you upload.</li>
      <li>Account details if you register: name, email and an encrypted password.</li>
      <li>
        Technical data: pages visited, device and browser type, and the advert or link that brought you to us. We use cookies and similar
        technologies, including the Meta (Facebook/Instagram) Pixel, to measure and improve our advertising.
      </li>
    </ul>
    <h2>How we use it</h2>
    <ul>
      <li>To reply to your enquiry by WhatsApp, phone or email, share design previews and quotes, and make and deliver your order.</li>
      <li>To send updates about your enquiry or order.</li>
      <li>To issue invoices and meet legal and tax obligations.</li>
      <li>To understand which of our adverts work, so we can show relevant offers.</li>
    </ul>
    <h2>Your photos and designs</h2>
    <p>Photos, logos and artwork you send are used only to make your order. We do not publish them or use them for promotion without your permission.</p>
    <h2>Sharing</h2>
    <p>
      We do not sell your personal information. We share it only with service providers who help us run the store, such as hosting,
      delivery partners and payment providers, and with Meta for advertising measurement, or when the law requires it.
    </p>
    <h2>How long we keep it</h2>
    <p>We keep enquiry and order records for as long as needed to serve you and to meet accounting and legal requirements.</p>
    <h2>Your choices</h2>
    <p>
      You can ask us to access, correct or delete your information, or to stop contacting you. You can block cookies in your browser and
      manage ad preferences in your Facebook or Instagram settings. To make a request, <ContactLine s={s} />.
    </p>
  </>
);

const Terms = ({ s }) => (
  <>
    <p>By using this website or placing an order with {s.legalBusinessName} (“{s.storeName}”), you agree to these terms.</p>
    <h2>How ordering works</h2>
    <ul>
      <li>Prices shown on the website are starting prices. The final price depends on your design, size, quantity and delivery location.</li>
      <li>Sending an enquiry is free and does not commit you to buy. An order is confirmed only after you approve the design and the quoted price, and make the agreed payment.</li>
      <li>Production starts after confirmation. Delivery times we give are estimates.</li>
    </ul>
    <h2>Your designs and content</h2>
    <ul>
      <li>You confirm you have the right to use any photo, logo, name or artwork you send us.</li>
      <li>We may refuse content that is illegal, offensive, or infringes someone else’s rights.</li>
      <li>Please check spelling, names and dates in the design preview carefully. We print exactly what you approve.</li>
    </ul>
    <h2>Product appearance</h2>
    <p>
      Colours may vary slightly between screens and printed or engraved products. Natural materials such as wood vary in grain and tone, so
      no two pieces are identical. Photos marked as sample images show the style of a product, not your final piece.
    </p>
    <h2>Liability</h2>
    <p>Our liability for any order is limited to the amount you paid for it.</p>
    <h2>Governing law</h2>
    <p>These terms are governed by the laws of India. Questions? <ContactLine s={s} />.</p>
  </>
);

const Refund = ({ s }) => (
  <>
    <p>Every product is made to order with your personalisation, so our cancellation and return rules are different from ready-made goods.</p>
    <h2>Cancellations</h2>
    <ul>
      <li>You can cancel free of charge before you approve the design and pay.</li>
      <li>After you confirm and production has started, the order cannot be cancelled, because the item is made specifically for you.</li>
    </ul>
    <h2>Returns and replacements</h2>
    <ul>
      <li>Personalised items cannot be returned or exchanged if they match the design you approved.</li>
      <li>
        If your item arrives damaged, defective, or different from the approved design, tell us within <strong>48 hours of delivery</strong> with
        photos (and an unboxing video if possible). We will replace it or refund you.
      </li>
    </ul>
    <h2>Refunds</h2>
    <p>Approved refunds are made to the original payment method within 7 working days. Bank processing times may add a few days.</p>
    <h2>Contact</h2>
    <p>
      For any order problem, <ContactLine s={s} /> with your enquiry or order number.
    </p>
  </>
);

const PAGES = {
  privacy: ['Privacy policy', Privacy],
  terms: ['Terms & conditions', Terms],
  refund: ['Cancellation & refund policy', Refund],
};

const Legal = ({ page }) => {
  const s = useStoreSettings();
  const [title, Body] = PAGES[page] || PAGES.terms;
  usePageTitle(title);
  const settings = { ...s, storeName: brandOf(s.storeName), legalBusinessName: isRebranded ? BRAND : s.legalBusinessName || s.storeName || BRAND };

  return (
    <div className="container container-narrow page">
      <Breadcrumbs items={[{ label: title }]} />
      <article className="card legal">
        <header>
          <h1>{title}</h1>
          <p className="muted text-sm">Last updated {UPDATED}</p>
        </header>
        <Body s={settings} />
        {settings.businessAddress && (
          <p className="muted text-sm legal-address">
            {settings.legalBusinessName}, {settings.businessAddress}
          </p>
        )}
      </article>
    </div>
  );
};

export default Legal;
