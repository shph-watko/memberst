# ormorstore — Owner setup

The application is deployed as the Cloudflare Worker `memberst`. Its D1 database is `memberst-db`; its R2 bucket is `memberst-assets`.

## 1. First-time shop setup

Open the website URL and complete the one-time owner setup page. You will need:

- **First-time setup code** — supplied separately by the project owner/deployer. Do not publish it.
- **Owner Google email** — use the exact Google account that should receive Super Admin privileges.
- **Google OAuth Client ID** — a Web application OAuth Client ID ending in `.apps.googleusercontent.com`.
- **PromptPay number** — phone number or national ID registered to PromptPay.
- **PromptPay account name** — verify the account holder name carefully.

The setup page can only be completed once. The first successful Google sign-in from the owner email receives Super Admin access.

## 2. Google sign-in configuration

1. Open Google Cloud Console and select or create a project.
2. Configure the OAuth consent screen and publish/test it according to the accounts that should be allowed to sign in.
3. Create an OAuth Client ID with application type **Web application**.
4. Add the shop's Worker URL to **Authorized JavaScript origins**. Example: `https://memberst.<your-workers-subdomain>.workers.dev`.
5. Copy the Client ID and enter it into the first-time setup page.
6. Test sign-in using the owner account and a separate member account.

This app uses Google Identity Services credential sign-in. It does not provide email/password registration.

## 3. Gmail notification setup

1. Use the Gmail address that should send order notifications.
2. Enable 2-Step Verification on that Google account.
3. Create an App Password in the Google Account security settings (if Google offers it for the account).
4. Sign in as the shop owner and open **More → Store Settings → Gmail notifications**.
5. Enter the sender Gmail address and the App Password. Enable email notifications and save.
6. Use **Send test email** to verify delivery.
7. Set administrator notification recipients where needed.

The App Password is stored encrypted by the Worker and is never returned to the settings screen. Do not paste it into a public repository, support ticket, or customer message.

## 4. Shop configuration

From **More → Store Settings**, confirm:

- Store display name, contact email, phone and support link.
- PromptPay number, PromptPay type and account name.
- Payment deadline in minutes.
- Minimum agent withdrawal amount.
- Terms of service, privacy policy and refund policy.
- Gmail sender and administrator notification recipients.

The payment QR is generated from the PromptPay number and each order's exact amount. The customer still has to upload a payment slip. An administrator must verify the actual incoming payment before changing its payment status to paid.

## 5. Add products

Open **More → Product Management** and create items.

For each item, configure:
- Product name, SKU, category and description.
- Retail price and optional agent price.
- Cost (visible to admins only).
- Product type: premium app, game top-up, font, digital item or other.
- Product photo.
- Customer fields as JSON when a game or service needs an ID.

Example customer fields:
```json
[
  { "name": "player_id", "label": "Player ID", "required": true },
  { "name": "server_id", "label": "Server ID", "required": true }
]
```

Game top-ups and other fulfilment are manual. Administrators must perform the work and update the order status themselves.

## 6. Announcements and attachments

Open **More → Store Announcements**:
- Write with the visual document editor or switch to HTML.
- Use headings, bold, italic, underline, lists, alignment and links.
- Upload multiple attachments.
- PDF attachments can be previewed in the announcement and downloaded.
- Mark an announcement as important or choose it as the first homepage announcement.
- Preview before publishing.
- Draft, publish or archive an announcement.

Uploaded files are stored in the dedicated R2 bucket. The application enforces a 25 MB per-file upload limit in this release.

## 7. Agents

1. A member submits an agent application from **More → Agent System**.
2. An administrator reviews it from **Agent Management**.
3. Approve and set commission type/value and the minimum withdrawal.
4. The agent can copy a referral link from their dashboard.
5. Commissions are created when referred orders are marked as paid.
6. Agents request withdrawals from the dashboard; administrators review and record payment.

Before launch, set realistic commission rules and verify withdrawal details manually.

## 8. Important operational rules

- Do not mark an order paid based only on an uploaded image. Check the actual bank/PromptPay receipt first.
- Do not use automatic game top-up. This system is designed for manual fulfilment.
- Never ask customers for Google passwords or Gmail App Passwords.
- Deliver purchased app access or digital files only through the member order view or another secure, authorized channel.
- Keep the owner account secure and do not give Super Admin access to staff.
- Configure the refund, cancellation, warranty and licensed-content terms before accepting real orders.

## 9. Local development

Requirements: a recent Node.js LTS version and npm.

```bash
npm install
npm run check
npm run dev
```

For deployment from a developer machine, authenticate Wrangler with the shop's Cloudflare account and run:

```bash
npm run deploy
```

Do not commit secret values or the Gmail App Password. Resource bindings are declared in `wrangler.jsonc`.

## 10. Before accepting real payments

- [ ] Owner Google account receives Super Admin role.
- [ ] A regular Google account can register as Member.
- [ ] PromptPay number and account name are correct.
- [ ] Test a low-value QR and compare the amount/recipient in the banking app before paying.
- [ ] Slip upload and admin review work.
- [ ] Customer receives email after payment review and fulfilment.
- [ ] Admin receives order and slip notifications.
- [ ] Products and delivery instructions are accurate.
- [ ] Agent commission and withdrawal rules are tested with dummy orders.
- [ ] Announcements, attachments, PDF preview and download work.
- [ ] Privacy/refund/terms pages are completed.
