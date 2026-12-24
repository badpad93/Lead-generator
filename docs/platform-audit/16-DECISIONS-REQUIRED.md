# 16 — Decisions Required

These are business decisions the code cannot answer. Each has a recommendation; the decision is yours. The four that block Phase 0–2 are marked **⚑**.

| # | Decision | Options | Recommendation | Why it matters | Blocks |
|---|---|---|---|---|---|
| **D1 ⚑** | Operators' bank details were publicly retrievable (SEC-03). Do we need to notify anyone? | Legal review → notify / no notice | **Get legal advice this week.** Check access logs if Vercel or Supabase retain them | Possible statutory obligations; trust | Nothing technical, but time-sensitive |
| **D2 ⚑** | Public access model | (a) Gate almost everything · (b) Public marketing + **public teasers**, gate details/actions · (c) Mostly open | **(b)** | SEO and acquisition vs value protection (02 §9) | Phase 2 |
| **D3** | Equipment fee policy | 5% broker + 2.9% processing on all equipment · no fees anywhere · fees only on third-party (manufacturer) listings | **Fees only on third-party listings**, shown as one all-in price | Today the same product class costs 7.9% more on one path | Catalog consolidation (Phase 6) |
| **D4 ⚑** | Which location-acquisition models to keep (today 5+) | Pay-per-lead · P2P listings · placement contracts marketplace · weekly Location Services · VC concierge (request-location) | Keep **two**: (1) a **location marketplace** (merging pay-per-lead, P2P and placement contracts into one listing type, with locators as sellers) and (2) **Location Services** (done-for-you, recurring). Retire routes-for-sale as a separate system | Five overlapping models confuse locators and operators and starve each other's supply | Locator workspace (Phase 4–5) |
| D5 | Locator verification | Email only · ID + W-9 at approval · ID at first payout | **Browse immediately; agreement before first submission; W-9 + ID at first payout** | Balances fraud risk against activation | Locator onboarding |
| D6 | Lead Generator ($9.99/mo, billing broken) | Fix billing · free metered lead magnet · remove | **Free, metered (e.g. 25 searches/month) lead magnet** for registered operators; upsell Location Services | One-time payment currently buys permanent access; Places costs unmetered | Phase 1 quick fix |
| D7 | Featured operator ($29.99/mo, checkout broken) | Rebuild on QuickBooks recurring · drop | **Drop now**; revisit once the directory is public and has traffic | No value without directory traffic | Phase 1 quick fix |
| D8 | AI assistant / business plans / commerce quotes (flag-off) | Launch · keep dormant · archive | **Decide within Phase 3**: launch only inside the new-operator launch plan; otherwise archive | ~100 files of maintenance for zero users | Phase 3 |
| D9 | Payroll / HR / time clock inside the platform | Keep · move to a payroll provider | **Move out** | Most sensitive data on the platform; not core | Phase 7 |
| D10 | Analytics destination | Own events table only · plus PostHog · plus GA4 | **Own events table + PostHog** (funnels, retention; self-hostable). GA4 only if paid ads need it | Measurement plan (12 §6) | Phase 1 |
| D11 | Operator/business member purchasing | No limits · per-member spend limit · approval above threshold | **Per-member spend limit set by the owner** | Delegated purchasing for coffee and supplies | Phase 4 |
| D12 | Payout / refund dual control | Single admin · second approver above $X | **Second approver above a threshold you set** | Fraud and error protection | Phase 3 |
| D13 | Brand in customer-facing copy | Vending Connector · Apex AI Vending · Vendera · VendHub appear today | **Vending Connector everywhere**; the operating legal entity named once in footer/legal | Trust and recognition | Phase 2 |
| D14 | Workspace set | Your 8-workspace proposal · **5 customer workspaces + Staff console** (06 §1) | **5 + Staff**: Operator (new/established modes), Locator, Business (coffee + vending), Supplier, Staff | Less to build and maintain; preserves the coffee → vending cross-sell | Phase 3–4 |
| D15 | Lender / financing-partner workspace | Now · when a lender integration exists | **Later** | No lender API today | — |
| D16 | Coffee application & agreement | Keep the application · remove it and enforce the agreement at first order | **Remove the application**; enforce the agreement before the first brewer order | The application auto-approves, so it adds friction without value | Phase 1–2 |
| D17 | Social login providers | Google + Microsoft + Yahoo · Google + Microsoft | **Drop Yahoo** | Extra attack surface (unsigned state), low use | Phase 1 |
| D18 | Storefront customer enrollment | Invite-only · allow "request access" | **Allow request access**, approved by the operator | Lets operators acquire customers from their own page | Phase 5 |
| D19 | Locator public profiles (names, headshots, hourly rates on `/locators`) | Public · registered only | **Public only with each locator's explicit consent**; otherwise show "matched specialist" | Privacy and poaching risk | Phase 2 |
| D20 | Coffee wholesale pricing visibility | Public · registered · approved business only | **Registered** (list prices public on marketing pages; tier pricing after signup) | Lead capture vs transparency | Phase 2 |
