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
    from: process.env.EMAIL_FROM || `Print-N-Gift <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
    html,
  });
  return true;
};

const sendPasswordResetEmail = async ({ to, name, resetUrl, minutes }) => {
  const greeting = name ? `Hi ${name},` : 'Hello,';
  const text = `${greeting}\n\nWe received a request to reset your Print-N-Gift password.\nOpen this link within ${minutes} minutes to choose a new one:\n\n${resetUrl}\n\nIf you didn't ask for this, you can ignore this email; your password won't change.\n\n— The Cake Era`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1c2420">
  <h2 style="color:#0b3325;font-family:Georgia,serif">Reset your password</h2>
  <p>${escapeHtml(greeting)}</p>
  <p>We received a request to reset your Print-N-Gift password. This link works for ${minutes} minutes.</p>
  <p><a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#114231;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
  <p style="color:#66716b;font-size:13px">If you didn't ask for this, ignore this email — your password won't change.</p>
</div>`;
  return sendMail({ to, subject: 'Reset your Print-N-Gift password', text, html });
};

module.exports = { isEmailEnabled, sendMail, sendPasswordResetEmail };
