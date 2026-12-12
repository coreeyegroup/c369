# Connect369 — project analysis (short)

Reviewed: `MLM-Software-Master-Prompt.md`, `Member-Program-Tour-Blueprint-Updated.md`, `Connect369-Phased-Build-Plan.md`. The `uploads/` folder was empty. Status: design only. There is no repository, code, integration or deployment yet.

## What the project is
A tour-first direct-selling platform. It has a public storefront, a shared order and ledger model, Member commissions on verified retail sales only, separate Freelancer work fees, and a configurable Commission Control Center covering every common plan family. It expands later to products and services. The planned stack is Next.js + NestJS (TypeScript), PostgreSQL, an outbox with workers, and hosted payments (Razorpay among the candidates). Delivery runs in 11 gated phases (0–10). The first build slice is one synthetic departure with publish → quote → hold → last-seat contention.

## Strengths
- Strong compliance posture. Earnings come only from retail sales, with zero awards for enrollment or placement, independent customer purchases, and counsel sign-off gates.
- Finance-grade design: integer paise, append-only double-entry journals, frozen snapshots, idempotency, maker/checker approval, and worked fixtures that can become tests directly.
- Clear separation of the booking, payment, supplier, commission and Freelancer state machines.

## Gaps and inconsistencies
1. **Two phase numberings.** The blueprint has phases 0–5 and the build plan has phases 0–10. The instructions pick the build plan.
2. **Broken source link.** The build plan's "Source design" link points to a ChatGPT library file. The project-files copy should be the source of truth.
3. **Roles drift.** The master prompt's runtime roles include supplier operator and compliance. The build plan's Phase 1 role list omits them. Freelancer and plan author were added later.
4. **Missing inputs:** the Sunflower plan sheet, real supplier quotes, the entity name, the operator/agent decision, the provider, hosting and the repository. All are pending, so engineering must run on labelled synthetic data.
5. **Size vs. capacity.** The brief lists about 20 specialist roles and the full plan catalogue, but it has no team size, budget or timeline. For Claude-assisted delivery, this is the main risk to the work limits. Hence the instructions use bounded tasks and checkpoints.
6. **Freelancer scope** (dual roles, whether Freelancers can also earn commissions) is still undecided.

## Key risks
- **Legal (highest).** India's Consumer Protection (Direct Selling) Rules, 2021 prohibit pyramid schemes and money-circulation schemes, and require that earnings come from the sale of goods or services. Binary, Matrix and deep multi-level plans attract regulatory scrutiny: what matters is what the plan rewards, not just that a product exists ([Moneylife](https://www.moneylife.in/article/products-do-not-make-an-mlm-compliant-the-real-test-is-what-it-rewards/81376.html), [Taxmann](https://www.taxmann.com/post/blog/regulation-of-direct-selling-and-prohibition-of-multi-level-marketing-pyramid-scheme/), [KS&K 2026 overview](https://ksandk.com/consumer/direct-selling-regulation-in-india-2026/)). The design keeps every family available but gates activation on counsel review. The Prize Chits and Money Circulation Schemes (Banning) Act, 1978, state-level monitoring, and the travel, GST/TCS and DPDP obligations also need counsel confirmation. *This is not legal advice.*
- **Commercial.** Tour margins are thin, and the examples show a 1–8% contribution on ticket value. Payout caps of 20–30% of contribution, plus FX and cancellations, can erase the award budget. Validate the four margin sheets before choosing rates.
- **Payment-provider acceptance.** Payment providers may decline or restrict MLM-style businesses. Confirm onboarding early, and keep the payment and payout adapters swappable.
- **Financial correctness.** Refund replay across closed periods, binary carry, and hybrid caps are the defect hotspots. The fixtures must be automated before any payout.

## Recommendation
Treat the build plan as the delivery spine. Use `alignment/Connect369-Claude-Instructions.md` as the standing instructions. Start with Phase 0 decisions in parallel with the Phase 1 + first-slice engineering work on synthetic data. Get counsel review of the plan families before Phase 5 activation work, not after.
