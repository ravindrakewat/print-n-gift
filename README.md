# Print-N-Gift

Online store for personalised prints and gifts: custom mugs, photo frames, t-shirts, cushions and corporate gifts.

- **Frontend (`client/`):** React 18, Vite, React Router, plain CSS design system
- **Backend (`server/`):** Node.js, Express, MongoDB (Mongoose), JWT auth, Razorpay payments, GST invoices
- **Admin panel:** `/admin` for products, orders, shipments, invoices, coupons, reviews, banners, reports and store settings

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

### Razorpay webhook
In the Razorpay dashboard, add a webhook pointing to `https://api.yourdomain.in/api/payment/razorpay/webhook` with the events `payment.captured`, `payment.failed` and `order.paid`. Use the same secret as `RAZORPAY_WEBHOOK_SECRET`.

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
