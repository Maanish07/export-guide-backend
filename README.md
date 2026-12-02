# Bharat Export Blueprint backend

Matches the frontend endpoints POST /api/create-order and POST /api/verify-payment. No separate database; customer details live in Razorpay order notes.

1. Install Node.js 22+, run `npm install`.
2. Copy `.env.example` to `.env` and configure all values. Generate a random secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
3. Run `npm start`. For local testing set BACKEND_URL=http://localhost:3000 and serve the frontend via HTTP; add its origin to SHOPIFY_URL (comma-separated origins supported). Do not use a file:// origin.
4. Deploy the files to a private GitHub repo and create a Render Web Service. Build: npm install. Start: npm start. Add environment variables in Render, using its actual HTTPS URL for BACKEND_URL. Do not commit .env.
5. Set SHOPIFY_URL to the actual storefront origin (include custom domain if used). Replace BACKEND_URL in the existing frontend JS with the deployed backend URL.
6. Configure Razorpay test keys and automatic capture. Upload PDF to Google Drive, set the file to Anyone with the link / Viewer, and set PDF_DRIVE_LINK.
7. Test all buy buttons, invalid form inputs, failed/dismissed checkout, successful test payment, retry verification and PDF access. Only switch to live keys after checking merchant activation and platform terms.

Limitations: No webhook, automatic email delivery, durable recovery or refund handling beyond checking refund status during initial verification. If the customer closes the page before verification, manual support is needed. Add a real support contact and privacy/refund policies before launch. Google Drive links are shareable after purchase. Signed access tokens expire after 24 hours. This backend is syntax-checked, not live payment tested. Verify hosting proxy setup if deploying outside Render.
# export-guide-backend
