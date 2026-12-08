const { BRAND, brandOf } = require('../utils/brand');
/**
 * Transactional email over SMTP. Configure with SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS
 * and EMAIL_FROM (works with any SMTP provider: Gmail app password, Zoho, Resend, Brevo, SES…).
 * When SMTP is not configured, emails are not sent and isEmailEnabled() is false, so the
 * storefront can say so honestly instead of pretending an email went out.
 */
let transporter = null;

const isEmailEnabled = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const getTransporter = () => {
  if (!transporter) {
    const nodemailer = require('nodemailer');
    const port = Number(process.env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const sendMail = async ({ to, subject, text, html }) => {
  if (!isEmailEnabled()) return false;
  await getTransporter().sendMail({
    from: process.env.EMAIL_FROM || `${BRAND()} <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
    html,
  });
  return true;
};

const sendPasswordResetEmail = async ({ to, name, resetUrl, minutes }) => {
  const greeting = name ? `Hi ${name},` : 'Hello,';
  const text = `${greeting}\n\nWe received a request to reset your ${BRAND()} password.\nOpen this link within ${minutes} minutes to choose a new one:\n\n${resetUrl}\n\nIf you didn't ask for this, you can ignore this email; your password won't change.\n\n— Team ${BRAND()}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1c2420">
  <h2 style="color:#0b3325;font-family:Georgia,serif">Reset your password</h2>
  <p>${escapeHtml(greeting)}</p>
  <p>We received a request to reset your ${BRAND()} password. This link works for ${minutes} minutes.</p>
  <p><a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#114231;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
  <p style="color:#66716b;font-size:13px">If you didn't ask for this, ignore this email — your password won't change.</p>
</div>`;
  return sendMail({ to, subject: `Reset your ${BRAND()} password`, text, html });
};

const storeUrl = () => (process.env.CLIENT_URL || '').replace(/\/$/, '');
const CONTACT_LABEL = { WHATSAPP: 'WhatsApp', CALL: 'Phone call', EMAIL: 'Email' };

const itemLines = (enquiry) =>
  (enquiry.items || []).map((i) => `• ${i.name} × ${i.quantity}${i.customization ? ` — ${i.customization}` : ''}`);

const wrap = (title, bodyHtml) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1c2420;line-height:1.5">
  <h2 style="color:#0b3325;font-family:Georgia,serif">${escapeHtml(title)}</h2>
  ${bodyHtml}
  <p style="color:#66716b;font-size:13px;margin-top:24px">— Team ${BRAND()}</p>
</div>`;

/** Alert to the store team: a new enquiry arrived. */
const sendEnquiryAlertEmail = async ({ to, enquiry }) => {
  const lines = [
    `Enquiry: ${enquiry.enquiryNumber}`,
    `Name: ${enquiry.name}`,
    `Phone: ${enquiry.phone}`,
    enquiry.email && `Email: ${enquiry.email}`,
    `Prefers: ${CONTACT_LABEL[enquiry.preferredContact] || enquiry.preferredContact}`,
    (enquiry.city || enquiry.pincode) && `Location: ${[enquiry.city, enquiry.pincode].filter(Boolean).join(' ')}`,
    enquiry.requiredBy && `Needed by: ${new Date(enquiry.requiredBy).toDateString()}`,
    enquiry.budget && `Budget: ${enquiry.budget}`,
    (enquiry.attribution?.utmSource || enquiry.attribution?.fbclid) &&
      `Came from: ${[enquiry.attribution.utmSource || 'facebook/instagram ad', enquiry.attribution.utmCampaign].filter(Boolean).join(' · ')}`,
    '',
    ...itemLines(enquiry),
    enquiry.message && `\nMessage: ${enquiry.message}`,
    enquiry.attachments?.length ? `\n${enquiry.attachments.length} reference image(s) attached — open in admin.` : '',
  ].filter((l) => l !== undefined && l !== null && l !== false);
  const link = storeUrl() ? `${storeUrl()}/admin/enquiries/${enquiry.enquiryNumber}` : '';
  const text = `New enquiry received.\n\n${lines.join('\n')}${link ? `\n\nOpen: ${link}` : ''}`;
  const html = wrap(
    `New enquiry ${enquiry.enquiryNumber}`,
    `<pre style="font-family:inherit;white-space:pre-wrap;background:#f6f7f5;padding:14px;border-radius:10px">${escapeHtml(lines.join('\n'))}</pre>
     ${link ? `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#114231;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Open in admin</a></p>` : ''}`
  );
  return sendMail({ to, subject: `New enquiry ${enquiry.enquiryNumber} from ${enquiry.name}`, text, html });
};

/** Confirmation to the customer. */
const sendEnquiryReceivedEmail = async ({ to, enquiry, responseHours = 24 }) => {
  const how = CONTACT_LABEL[enquiry.preferredContact] || 'phone';
  const items = itemLines(enquiry);
  const text = `Hi ${enquiry.name},\n\nThank you for your enquiry (${enquiry.enquiryNumber}). Our team will contact you on ${how} within ${responseHours} hours to discuss your design and share a quote.\n\n${items.join('\n')}\n\nNothing has been charged. You pay only after you approve the final design and price.`;
  const html = wrap(
    'We have received your enquiry',
    `<p>Hi ${escapeHtml(enquiry.name)},</p>
     <p>Thank you for your enquiry <strong>${escapeHtml(enquiry.enquiryNumber)}</strong>. Our team will contact you on <strong>${escapeHtml(how)}</strong> within ${Number(responseHours)} hours to discuss your design and share a quote.</p>
     ${items.length ? `<ul>${(enquiry.items || []).map((i) => `<li>${escapeHtml(i.name)} × ${i.quantity}${i.customization ? ` — ${escapeHtml(i.customization)}` : ''}</li>`).join('')}</ul>` : ''}
     <p style="color:#66716b">Nothing has been charged. You pay only after you approve the final design and price.</p>`
  );
  return sendMail({ to, subject: `Enquiry ${enquiry.enquiryNumber} received — ${BRAND()}`, text, html });
};

/** Status or quote update to the customer. */
const sendEnquiryUpdateEmail = async ({ to, enquiry, statusLabel, message }) => {
  const text = `Hi ${enquiry.name},\n\n${message}\n\nReply to this email or contact us on WhatsApp if you have any questions.`;
  const html = wrap(`Update on your enquiry: ${statusLabel}`, `<p>Hi ${escapeHtml(enquiry.name)},</p><p>${escapeHtml(message)}</p><p style="color:#66716b">Reply to this email or contact us on WhatsApp if you have any questions.</p>`);
  return sendMail({ to, subject: `Enquiry ${enquiry.enquiryNumber}: ${statusLabel}`, text, html });
};

module.exports = {
  isEmailEnabled,
  sendMail,
  sendPasswordResetEmail,
  sendEnquiryAlertEmail,
  sendEnquiryReceivedEmail,
  sendEnquiryUpdateEmail,
};
