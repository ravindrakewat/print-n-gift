# Print-N-Gift

Online store for personalised prints and gifts: custom mugs, photo frames, t-shirts, cushions and corporate gifts.

- **Frontend (`client/`):** React 18, Vite, React Router, plain CSS design system
- **Backend (`server/`):** Node.js, Express, MongoDB (Mongoose), JWT auth, Razorpay payments, GST invoices
- **Admin panel:** `/admin` for enquiries, products, orders, shipments, invoices, coupons, reviews, banners, reports and store settings

## How customers order

Every product is customised, so there is no direct checkout. Instead:

1. **Customer sends an enquiry.** They do this from a product page ("Customise & get quote"), from their quote list (several products at once), or from the general **Custom order** form at `/enquiry`. They add quantities, the text to print, reference photos (up to 5, resized in the browser), a needed-by date, a budget and how they want to be contacted. Guests can send enquiries without an account.
2. **The team is alerted.** The enquiry appears under **Admin → Enquiries** with a badge in the sidebar. If SMTP is configured, an email alert goes to the enquiry alert address (or the support email).
3. **The team contacts the customer** using the one-click WhatsApp, call and email buttons, shares a design mock-up and records the **quoted price**.
4. **Each step is tracked.** The statuses are New → Contacted → Design → Quote shared → Confirmed → In production → Dispatched → Completed, or Closed. Notes can be shared with the customer or kept internal. Signed-in customers see progress under **My enquiries** and get a notification for each update, and customers who gave an email also receive it by email.

Set the **WhatsApp business number** and the reply-time promise in **Admin → Settings → Enquiries & WhatsApp**. The number adds a floating "Chat with us" button and WhatsApp buttons across the store.

The original order, payment, shipment and invoice modules are still in the admin panel for records and reporting.

## Run it locally

You need Node.js 18 or newer. MongoDB is optional for local work: if `MONGO_URI` is empty or unreachable, the server starts an in-memory database.

```bash
# 1. Backend
cd server
cp .env.example .env      # then fill in the values (see below)
npm install
npm run dev               # http://localhost:5000

# 2. Frontend (second terminal)
cd client
npm install
npm run dev               # http://localhost:5173
```

On an empty development database, the server creates starter categories and two test logins:

| Role | Email | Password |
|---|---|---|
| Admin | admin@example.com | AdminPassword123 |
| Customer | customer@example.com | CustomerPassword123 |

These are created only in development, never in production. Products, banners and coupons are not seeded. Add your own from the admin panel.

## Configuration

### `server/.env`
See `server/.env.example` for every option. The essentials:

| Variable | What to set |
|---|---|
| `MONGO_URI` | Your MongoDB Atlas connection string (use a database only this store uses) |
| `MONGO_DB_NAME` | e.g. `print_n_gift_db` |
| `JWT_SECRET` | A random string of at least 32 characters |
| `CLIENT_URL` | The storefront URL, e.g. `https://yourdomain.in` (also used for CORS) |
| `EXTRA_CLIENT_URLS` | Other allowed storefront URLs, comma separated (e.g. the `www.` version) |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | From your Razorpay dashboard |
| `RAZORPAY_WEBHOOK_SECRET` | The secret you set on the webhook in Razorpay (required) |
| `SMTP_*`, `EMAIL_FROM` | Optional: enables password-reset emails |

### `client/.env.production`
| Variable | What to set |
|---|---|
| `VITE_API_URL` | Your API address, e.g. `https://api.yourdomain.in/api`. If empty, the site calls `/api` on its own domain. |

### Payments (Razorpay payment links)
Open an enquiry in the admin panel. In the **Payments** panel you can:
- **Send a payment link** for the full amount, an advance (50% is suggested), or the balance. The link opens WhatsApp with a ready message, and Razorpay also sends it by SMS (and email when the customer gave one).
- **Record a UPI, cash or bank payment** you received directly.
- See the **Quote · Paid · Balance** summary. The first payment moves the enquiry to *Order confirmed*.

Paid links are picked up in three ways, so a payment is never missed:
1. The Razorpay webhook (production).
2. The signed redirect when the customer returns to `/payment-status`.
3. Opening the enquiry in admin, or pressing **Refresh**.

Setup:
1. Razorpay Dashboard → **Account & Settings → API Keys**. Generate keys (Test first, then Live after KYC) and put them in `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`.
2. Set `CLIENT_URL` to the storefront URL. Customers are returned to `CLIENT_URL/payment-status` after paying.
3. Dashboard → **Webhooks** → add `https://api.yourdomain.in/api/payment/razorpay/webhook` with the events `payment_link.paid`, `payment_link.expired` and `payment_link.cancelled`. Also add `payment.captured`, `payment.failed` and `order.paid` if you use the legacy checkout. Use the same secret as `RAZORPAY_WEBHOOK_SECRET`.

### First admin in production
Auto-seeding is off in production. Create your admin with:

```bash
cd server
node src/utils/createAdmin.js you@yourdomain.in "a-strong-password" "First" "Last"
```

Then sign in, open **Admin → Settings** and fill in the store name, support email and phone, delivery charges, payment options, and the legal name, GSTIN and address that appear on invoices.

### Products and GST
Set the HSN code and GST rate on each product (Admin → Products). They differ by item, e.g. printed mugs and t-shirts have different codes.

## Tests

```bash
cd server
npm test      # API tests on an in-memory MongoDB; never touches a real database
```

```bash
cd client
npm run build # production build into client/dist
```

## Branding

- Logo and favicon: `client/public/logo.svg`, `client/public/favicon.svg`
- Product placeholder image: `client/public/images/placeholder.svg`
- Colours and fonts: the tokens at the top of `client/src/styles/index.css`
- Store name and contact details: Admin → Settings (fallbacks in `client/src/config/siteConfig.js`)
- Order numbers use the `PNG-` prefix (`server/src/utils/orderNumberGenerator.js`)
