# Jain Shop Manager Online

A bilingual (Hindi/English) online inventory and shop-management starter for Electrical, Hardware, Pipe/Plumbing and Paint shops.

## Features
- Admin login (password hash stored in SQLite; JWT-based session)
- Product stock, brand, barcode/SKU, purchase cost, selling price, GST %, low-stock threshold
- Sales entry with automatic stock deduction, invoice number, payment method and customer name
- Delete a sale to reverse its stock movement
- Purchase entry with automatic stock addition and purchase-rate update
- Supplier / market rate list
- Customer records
- Dashboard, low-stock alerts, 30-day best sellers, daily sales and estimated gross-profit report
- CSV exports for products, sales, purchases, rates and customers
- Hindi / English interface switch
- SQLite database stored on disk

## Run locally
Requires Node.js 20+.

```bash
npm install
cp .env.example .env
# Edit ADMIN_PASSWORD and JWT_SECRET in .env before first run
npm start
```
Open http://localhost:3000

Default first-run credentials if you do not edit `.env`:
- username: `admin`
- password: `ChangeMe123!`

Change these before exposing the app to the internet. The initial account is created only when the users table is empty.

## Deploy online on Render (recommended starter route)
1. Create a private GitHub repository and upload this project.
2. In Render, create a **Web Service** from that repository.
3. Build command: `npm install`
4. Start command: `npm start`
5. Add environment variables:
   - `ADMIN_USER` = your chosen admin username
   - `ADMIN_PASSWORD` = a long unique password (set before first deployment)
   - `JWT_SECRET` = a long random secret
   - `DATA_DIR` = `/var/data`
6. Add a **Persistent Disk** mounted at `/var/data` (SQLite database is stored there).
7. Deploy and open the Render URL.

Important: a persistent disk may be a paid hosting feature and Render plan/pricing can change. Check current hosting terms before choosing a plan. Do not deploy with the sample password or sample JWT secret.

## Important limitations / next production steps
- This is a deployable starter project, not a live published website. You must connect your own hosting account and deploy it to receive a public URL.
- The current invoice number is a record number; the app does not yet generate a print-ready, tax-compliant GST invoice PDF. Confirm GST invoice fields, tax split, HSN/SAC and state rules with your accountant before issuing official invoices.
- GST % is stored with products but tax calculation is not yet included in sales totals.
- "Smart advice" is based on stock and sales rules; it is not an external generative-AI service.
- Supplier prices are manually entered; there is no automatic live supplier price feed.
- Barcode scanner support is keyboard-wedge style: focus the barcode field and scan. Camera-based scanning is not included.
- Add HTTPS (provided by the host), regular database backups, strong credentials, and access restrictions before real business use.
- For multi-user roles, audit logs, password reset, cloud backups, and robust invoice/returns workflows, extend before using at scale.
