# Tielora: competitor report

**Date:** 28 Nov 2026
**Scope:** What Tielora has actually built (from the code, not the plans), compared with the five tools that matter most to engineering teams in Oman and the Gulf.
**How sure we are:** Every claim carries a tag. [Certain] means checked in the code or in an official or vendor page. [Likely] means more than one review site or secondary source says it. [Guessing] means it's reasoning, with no direct evidence behind it.
**Earlier work:** This report builds on `docs/competitor-analysis/report-2026-09-01.md` and `docs/user-testing/research.md`, and corrects one claim from them (see section 6).

**Evidence caveat:** The big review sites (G2, Capterra, TrustRadius) and Wrench's own website blocked direct page reads this time. Review findings therefore come from search-engine summaries of those pages, not from reading every review in full. Reddit search turned up no useful threads for these enterprise tools. Their users talk on review sites and LinkedIn, not Reddit.

---

## 1. What this app is and who it's for

Tielora is a web app for engineering companies that coordinate work across disciplines (Mechanical, Electrical, Instrumentation, Civil, Process, HSE and so on). A project holds main tasks. Each main task is split into discipline tasks, and those carry required documents with a full revision history. A main task's progress is always calculated from its discipline tasks and is never typed in by hand. A task can't be closed while a required document is missing, unless a manager overrides it on the record. Other features: stages that unlock in order, an audit trail, outside-contractor accounts limited to their own tasks (with an end date and a sign-off step), noticeboards, daily briefs, Slack/Teams messages, SharePoint/OneDrive attachments, Microsoft sign-in, a Teams tab, PDF and PowerPoint status reports, and an optional AI assistant. The interface is English only, and the price is one flat USD $249/month for Pro. It started as Oman LNG's internal tool, so the natural first buyers are Omani and Gulf oil and gas, energy and EPC firms and their contractors. [Certain: repo docs, `prisma/schema.prisma`, `src/lib/plan-limits.ts`]

---

## 2. Top 5 competitors

| # | Name | Link | Where | Price | What it is, in one line |
|---|---|---|---|---|---|
| 1 | Oracle Aconex | https://www.oracle.com/construction-engineering/aconex/ | Global; the usual system on big Gulf EPC jobs | Quote only, usually priced per project. One third-party estimate is $1,000 to $10,000+ a month per project [Likely] | The "neutral" document control and correspondence system shared by owner, contractors and suppliers on large projects |
| 2 | Wrench SmartProject | https://www.wrenchsp.com | **Gulf-focused** (ADNOC, PDO and Oman projects) | Not published. One unofficial listing says from about $30/user/month for the document module [Guessing] | Engineering document management plus project control for oil and gas EPC. Already used in Oman |
| 3 | Bentley ProjectWise | https://www.bentley.com/software/projectwise/ | Global; engineering and infrastructure design firms | "Contact us". One 2026 review site says from $312/user/year [Likely] | Shared file and drawing store for design teams, tied closely to Bentley's design software |
| 4 | Procore | https://www.procore.com/en-ae/pricing | Global, with a Dubai office since 2022 | Quote only, based on yearly construction volume. Estimates are about $15k to $30k a year for small contractors, with unlimited users [Likely] | All-in-one construction management: drawings, RFIs, submittals, field reports, money |
| 5 | Smartsheet (stands in for "Excel plus email") | https://www.smartsheet.com/pricing | Global | Pro $9, Business $19 per member/month (yearly billing). Guests are free on Business [Certain] | Spreadsheet-style project tracker that many engineering teams use instead of a specialist tool |

**Also looked at, not in the top 5:**
- **Autodesk Construction Cloud (Docs/Build):** Build is listed at $165/user/month. There are very few reviews, and it is strongest for Autodesk/BIM design teams.
- **Asite:** Has Saudi and UAE data centres and sells into Gulf property and construction. No evidence turned up of Asite selling into oil and gas.
- **monday.com, Asana, ClickUp:** Covered in the September report.

No Oman-built competitor turned up in English or Arabic searches. [Likely]

---

## 3. Per competitor

### 3.1 Oracle Aconex

**What they do better than us**
- **Formal document review cycles.** A workflow sends a document to several reviewers, and comments are kept in one central list across every review round. A "review matrix" picks the reviewers automatically from the document's details. [Certain: Aconex help pages]
- **Transmittals.** These are formal, logged hand-overs of documents from one company to another, and the document lands in the receiving company's register. They even work with people who don't use Aconex. [Certain: Aconex help]
- **Supplier document control.** It handles thousands of vendor documents from hundreds of suppliers on large projects. [Likely: e-mj.com]
- **Proven results in oil and gas.** One EPC firm reports review cycles 50% shorter and close-out and data-book preparation 75% faster. [Likely: vendor case study in MEED]
- **Accepted by Gulf owners.** Duqm (Oman) project job adverts ask for Aconex experience by name. [Certain: job listing]

**What their users love:** Document control and workflow strength. Being able to reach documents anytime and anywhere. A trusted record between companies. [Likely: G2 summary; SelectHub; Capterra 4.4/5 from about 216 reviews]

**What their users hate**
- The interface is dated and hard to find your way around without training. [Likely: repeated on G2, Capterra and SelectHub]
- It is slow, especially with very large files. [Likely: Capterra]
- It is expensive and slow to roll out. G2 lists about 5 months to implement and the top cost band. [Likely: G2]

### 3.2 Wrench SmartProject (the Gulf one)

**What they do better than us**
- **Already inside Omani oil and gas.** Al Adrak, a Muscat engineering-construction firm, moved to it in 2024. SPETCO picked it for a 15-year PDO gas project. Hicho uses it on an Oman client project after recommendations from local users. ADNOC has made its contractors use it for "close to a decade". [Likely: vendor press releases, so read them as the vendor's own claims]
- **Owner-mandated adoption.** At least one contractor (Archirodon) switched "at the insistence of" ADNOC. [Likely: vendor news] In this market the owner often picks the tool, and contractors follow.
- **Wide scope.** Document management, EPC deliverable tracking, project control, a "digital PMO", links to the company's main finance system, an AI advisor and a free iPhone app. [Likely: directory listings and the App Store]

**What their users love:** A clear interface (once learned), easy progress tracking, the finance-system link. [Likely: G2 summaries]

**What their users hate:** It is slow ("one screen loading at a time"), very slow after updates, a steep learning curve, uploading bills of quantities is painful, server downtime, and logging out when idle. Its G2 average is only about **3.1/5 from roughly 94 reviews**. [Likely: G2 review summaries]

### 3.3 Bentley ProjectWise

**What they do better than us:** Large design files and drawings, 2D and 3D model reviews, deep links to Bentley's design software, detailed permissions and auditable revision workflows. [Likely: review summaries]

**What their users love:** Secure sharing, permissions and an auditable revision history. It suits very large projects. [Likely: Capterra 4.2/5 (31 reviews); G2 3.8/5 (43)]

**What their users hate:** Slow uploads and slow opening of big files. A clunky interface with a steep learning curve (Capterra ease-of-use is only 3.6/5). Workflows that are hard to configure. It is a pain to use outside Bentley's own software. [Likely: repeated across Capterra, G2 and TrustRadius]

### 3.4 Procore

**What they do better than us:** Drawings and markup, RFIs (formal technical questions), submittals, daily field logs, mobile apps, money and contracts. **Unlimited users, including clients, subcontractors and vendors, on every contract.** [Certain: Procore pricing page] It has a Dubai office and a Mubadala partnership. Its regional focus is the UAE and Saudi Arabia, and nothing turned up about Oman. [Certain: press releases]

**What their users love:** Everything organised in one place with shared documents, and strong collaboration. [Likely: Capterra 4.5/5 from about 2,680 reviews]

**What their users hate:** Cost, which is the most-cited complaint. Price rises at renewal (reports range from 2–5% up to 10–14% a year). Prices are not published. It is heavy for small or routine maintenance work, and it has a learning curve. [Likely: Capterra, GetApp, Software Advice, pricing analyses]

### 3.5 Smartsheet (the "we just use a spreadsheet" option)

**What they do better than us:** It feels like Excel, so teams learn it fast. Bulk editing in a grid. It is flexible for any process. Guests and contributors are free on Business. [Certain: pricing page] [Likely: Capterra]

**What their users love:** It "takes the chaos out of project coordination", and it is quick to onboard if you know spreadsheets. [Likely: G2 review; Capterra summary. G2 4.4/5 from about 22,500 reviews]

**What their users hate:** Price and licensing. On Capterra, 46% of 330 negative reviews mention cost, minimum seat purchases and key features locked behind higher plans. A steep learning curve once you get into formulas (about 1,180 G2 mentions). Patchy support. [Likely: Capterra and G2 summaries] It also has no idea of disciplines, required documents or revision control, and that gap is the space Tielora fills. [Guessing, based on what the product is for]

---

## 4. Features we're missing, ranked by how much they matter

1. **Formal document review and approval cycles**
   - **What it is:** Send a document revision to named reviewers. Each reviewer returns a code such as "Approved / Approved with comments / Rejected, resubmit". Comments are kept in one list per revision, and the document goes back to the person who wrote it.
   - **Why it matters:** This is the core daily job of document controllers on Gulf oil and gas projects. Aconex and Wrench are bought mainly for it, and PDO job adverts describe this work. Today Tielora can only check that a required document *exists* and that a contractor's *task* is signed off. It has no step for approving the document itself.
   - **Who has it:** Aconex, Wrench, ProjectWise, Procore (as submittals), Asite.
   - **Effort:** Large.
   - **Confidence:** [Certain] that it's missing (no review data in the schema). [Likely] that it matters most.

2. **Document numbering, status codes and a deliverables register (an "MDR")**
   - **What it is:** Each document gets a project document number, a revision code (A, B, 0, 1…), a status (Issued for Review, Issued for Construction…), the discipline, and a planned date. The whole list can be exported as the register clients ask for.
   - **Why it matters:** Owners like PDO and OLNG run the job off this list. Tielora's documents only have a title and an optional category. [Certain: schema]
   - **Who has it:** Aconex, Wrench (EPC deliverables), ProjectWise, Asite.
   - **Effort:** Medium.
   - **Confidence:** [Likely]

3. **Transmittals between companies**
   - **What it is:** A logged "we formally sent you these revisions on this date" record, which can go to a client or a contractor, including someone without an account.
   - **Why it matters:** It is the contractual record of hand-over. The September user research already guessed that contractors trust Aconex because it acts as a "defensible record".
   - **Who has it:** Aconex, Wrench, Asite.
   - **Effort:** Medium (it builds on number 1 and number 2).
   - **Confidence:** [Likely]

4. **A data-hosting answer for Oman and the Gulf, plus a security pack**
   - **What it is:** Hosting in the region (or a clear plan for it), and a ready one-page security sheet covering where data lives, backups, two-factor sign-in, audit trail and a route to ISO 27001.
   - **Why it matters:** Oman's personal-data law has been fully enforced since February 2026, with wider reach from September 2026. Oman's telecom regulator restricts moving *sensitive* data out of the country without approval. Asite advertises Saudi and UAE data centres, and AWS and Google are building in-country options in Oman. Tielora runs on Railway, outside the region. Oil and gas IT teams will ask about this. [Likely that they'll ask, Guessing about how much it blocks a sale]
   - **Who has it:** Asite (Gulf data centres); Aconex (Oracle regional cloud) [Guessing for Aconex].
   - **Effort:** Large to host in-country, Small for the security sheet.
   - **Confidence:** [Likely]

5. **Viewing and marking up drawings in the browser**
   - **What it is:** Open a PDF or drawing, draw clouds and comments on it, and save the marked-up copy as a new revision.
   - **Why it matters:** Reviewing a document usually means marking it up. Without this, reviewers download the file, mark it up elsewhere and upload it again.
   - **Who has it:** Procore, ACC, ProjectWise, Aconex.
   - **Effort:** Medium to Large.
   - **Confidence:** [Likely] (this was also a gap in September)

6. **Technical queries / RFIs**
   - **What it is:** A formal question to another discipline or the client, with a due date, an answer and a status, linked to a task or a document.
   - **Why it matters:** It is standard on EPC jobs ("TQs"). Tielora's comments come close but have no formal open, answered and closed states.
   - **Who has it:** Procore, Aconex (as mail types), ACC.
   - **Effort:** Medium.
   - **Confidence:** [Likely]

7. **Bring in work from Excel or Primavera P6, and copy a project as a template**
   - **What it is:** Import a task list or schedule instead of typing it in. Start a new project as a copy of an old one.
   - **Why it matters:** The status quo is spreadsheets (Smartsheet's whole appeal), and Gulf oil and gas schedules tend to live in P6. Neither an import nor a "copy project" exists in the code. [Certain that it's missing] [Guessing about P6 use, which is common knowledge but wasn't checked this run]
   - **Who has it:** Smartsheet (import), Procore and ACC (project templates).
   - **Effort:** Medium.
   - **Confidence:** [Likely]

8. **A phone app that works on site with patchy signal**
   - **What it is:** An installable app that works offline.
   - **Why it matters:** Procore, Wrench and ACC all have store apps. Tielora is a well-built phone website but has no offline mode. This matters less for office coordination than for field work.
   - **Who has it:** Procore, Wrench, ACC.
   - **Effort:** Large.
   - **Confidence:** [Guessing] about how much it matters

9. **An Arabic interface**
   - **What it is:** The app's screens available in Arabic.
   - **Why it matters:** No evidence that buyers ask for it. Gulf oil and gas engineering works in English, and none of the five competitors leads with Arabic. Keep it low unless a buyer asks.
   - **Effort:** Medium.
   - **Confidence:** [Guessing]

---

## 5. Traps to avoid

- **Hidden, quote-only pricing with yearly rises.** This is Procore's most-cited complaint, and Aconex, ProjectWise and Wrench all hide their prices too. Keep the published flat price. [Likely]
- **Charging per seat for outside people, and minimum seat purchases.** Smartsheet's biggest negative theme is minimums and features locked behind higher plans. Keep contractors free. [Likely]
- **Slowness with big files and heavy screens.** This is the top complaint about Aconex, ProjectWise and Wrench alike. If document review (gap number 1) gets built, keep uploads and previews fast. Never load one screen at a time. [Likely]
- **Months-long roll-outs and setup that needs a consultant.** Aconex takes about 5 months, and ProjectWise workflows are described as "too difficult for most users". A review workflow should come with sensible ready-made steps, not a blank designer. [Likely]
- **A dated, cluttered interface that needs training.** This is repeated for Aconex and ProjectWise. Don't bolt on every module. [Likely]
- **Becoming a field and finance suite.** Procore's breadth is why small and maintenance teams call it heavy. Stay focused on coordination and documents. [Guessing]

---

## 6. What we already do better (don't remove these)

- **Progress you can't fake.** A main task's progress is always calculated from its discipline tasks, and completion is blocked until required documents and dependencies are done, except through a recorded override. None of the five enforces this. [Certain: code; Likely: competitors]
- **Discipline-first structure out of the box,** with oil and gas and construction templates at sign-up, instead of a blank folder tree or spreadsheet. [Certain]
- **A tightly scoped contractor seat.** A contractor sees only their own tasks, never the team list, and their access can end on a date. Their "done" waits for a lead's sign-off, which re-checks every rule. **Correction to the September report:** Procore (unlimited users) and Smartsheet (free guests) *do* let outside companies in at no extra seat cost. So Tielora's edge is not "free outsiders". The edge is **free outsiders who see only their own work, expire automatically and need sign-off**, at a flat price. [Certain: Procore and Smartsheet pricing pages]
- **A published flat price** ($249/month) and self-serve sign-up, against four quote-only rivals. [Certain]
- **Fast and simple.** The competitors' biggest shared complaint is slowness and clunkiness. Tielora has phone-friendly screens, daily briefs, and Teams/Slack/Microsoft 365 sign-in and attachments. [Certain: code; Likely: competitors]
- **Revisions and audit trail can never be edited or deleted,** on the free plan too. [Certain]
- **One-click PDF and PowerPoint status reports** built from the same numbers the screens show. [Certain]

---

## 7. Sources

- Aconex reviews: https://www.capterra.com/p/220249/Oracle-Aconex/reviews/ ; https://www.g2.com/products/oracle-aconex ; https://www.g2.com/compare/procore-vs-oracle-aconex ; https://www.selecthub.com/p/construction-management-software/aconex/
- Aconex features: https://help.aconex.com/mail/what-is-the-difference-between-a-document,-a-transmittal,-and-a-/ ; https://help.aconex.com/high-compliance-environments/workflows/ ; https://help.aconex.com/document-processes-release/ ; https://help.aconex.com/aconex-essentials/invite-an-aconex-user-onto-a-project/ ; https://www.oracle.com/construction-engineering/aconex/datasheet/
- Aconex pricing estimate: https://softabase.com/software/construction/oracle-aconex
- Aconex oil and gas case: https://www.meed.com/oracle-aconex-cloud-platform-epfc-corp/ ; supplier docs: https://www.e-mj.com/?p=3589
- Oman document-control job adverts (Aconex/ProjectWise named; PDO distribution matrices): https://orionjobs.com/job/document-controller ; https://m.naukrigulf.com/document-controller-jobs-in-oman-in-petroleum-development-oman-9-to-14-years-n-cd-10000198-jid-171125501451
- Wrench in Oman and the UAE: https://www.wrenchsp.com/news/al-adrak-moves-to-wrench-smartproject-edms/ ; https://www.wrenchsp.com/news/spetco-selects-wrench-smartproject-for-15-year-pdo-oman-gas-project/ ; https://wrenchsp.com/news/hicho-to-implement-wrench-edms-on-client-project-in-oman ; https://wrenchsp.com/news/rejlers-to-use-smartproject-edms-on-adnoc-project ; https://wrenchsp.com/news/archirodon-to-use-wrench-smartproject-for-project-collaboration-and-management-on-489m-bab-oil-field-project
- Wrench reviews, features and pricing: https://g2.com/products/wrench-smartproject/reviews ; https://www.capterra.co.uk/reviews/141056/wrench ; https://apps.apple.com/us/app/-/id1471983516 ; https://www.sourceforge.net/software/product/Wrench-SmartProject ; https://www.saasworthy.com/product/wrenchsp
- ProjectWise reviews and pricing: https://www.capterra.com/p/205660/ProjectWise/reviews/ ; https://www.g2.com/products/ProjectWise/reviews ; https://www.trustradius.com/products/bentley-projectwise ; https://thedigitalprojectmanager.com/de/tools/bentley-projectwise-bewertung-2026-vorteile-nachteile-funktionen-preis/ ; https://bentley.com/software/projectwise
- Procore pricing and Gulf presence: https://www.procore.com/pricing ; https://www.procore.com/en-gb/pricing ; https://www.getonecrew.com/post/procore-pricing ; https://www.businesswire.com/news/home/20210706005056/en/Procore-Expands-into-the-Middle-East-North-Africa-Through-Strategic-Partnership-with-Existing-Investor-Mubadala ; https://www.enterprisetimes.co.uk/2022/09/29/procore-opens-first-office-in-middle-east/ ; https://research.verdantix.com/insights/report/market-insight--cms-expansion-in-the-middle-east
- Procore reviews: https://capterra.com/p/56250/Procore/reviews/ ; https://www.getapp.com/construction-software/a/procore/reviews/ ; https://softwareadvice.com/construction/procore-profile/ ; https://checkthat.ai/brands/procore/reviews
- Smartsheet: https://www.smartsheet.com/pricing ; https://www.capterra.com/p/79104/Smartsheet/reviews/6035670/ ; https://www.g2.com/survey_responses/smartsheet-review-3532057
- Autodesk Build/Docs: https://www.capterra.com/p/255145/Autodesk-Build/pricing/ ; https://www.g2.com/products/autodesk-forma-formerly-autodesk-construction-cloud/pricing ; https://www.capterra.com/p/255147/Autodesk-Docs/
- Asite in the Gulf: https://asite.com/news/asite-named-as-top-supplier-in-the-mena-region
- Oman data rules: https://cms.law/en/omn/legal-updates/oman-personal-data-protection-law-entering-the-enforcement-phase ; https://www.tamimi.com/law-update/the-technology-issue-2026/articles/from-local-compliance-to-global-reach-omans-bold-new-data-protection-law/ ; https://www.mondaq.com/data-protection/1540350/navigating-the-new-telecommunications-regulatory-authority-tra-regulations-on-cloud-computing-and-data-centres-in-oman-legal-implications-and-subscriber-challenges ; https://www.zawya.com/en/economy/gcc/omani-firms-can-adopt-ai-while-keeping-data-at-home-f473fnr9
- Earlier in-repo research: `docs/competitor-analysis/report-2026-09-01.md`, `docs/user-testing/research.md`
