# ormorstore — memberst

ระบบร้านค้าดิจิทัลและสมาชิกสำหรับ ormorstore

## Stack
- Cloudflare Worker: `memberst`
- Cloudflare D1: `memberst-db`
- Cloudflare R2: `memberst-assets`
- Google Identity Services: Google-only sign-in
- Gmail SMTP: App Password (TLS)

## Features
- Google-only member sign-in
- Products, categories, PromptPay QR, slip review and manual fulfilment
- Member profiles, orders and notifications
- Agent applications, referrals, commissions and withdrawals
- Owner/admin console and audit history
- Rich announcements (visual editor + HTML), file attachments, PDF preview/download
- R2-backed uploads and private delivery
- Minimal pastel blue and cream responsive UI with bottom navigation

## First-time setup
See [SETUP.md](./SETUP.md). Google OAuth client ID, owner email and PromptPay details are required before accepting orders. Gmail delivery requires a Gmail App Password configured by the owner.
