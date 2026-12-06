# Tielora — who the users are and what they will want (refreshed 28 Nov 2026)

**In one paragraph.** Tielora has not had real users yet. This refresh replaces the 7 Sep 2026 version. Three things have changed since then. The fixes from the September testing round appear to be in the code now. A competitor report written today (`docs/competitors/competitor-report-2026-11-28.md`) shows that the Gulf buyer runs projects through a **document register and a formal review cycle**, and neither exists in Tielora. And this round's web searches worked, so several old guesses now have sources behind them. The headline finding is that **the person missing from the September research is the document controller.** That person keeps the master list of deliverables, chases each discipline for status, and logs every hand-over between companies. Aconex and Wrench are bought for that person's job. Tielora serves the manager and the engineer well, but has nothing yet for the controller's main work: reviewer return codes, document numbers and a register a client will accept.

How to read the tags:
- **[Certain]**: checked in this repo (file and line) or on a page I actually fetched.
- **[Likely]**: a search-engine summary of a page I could not open in full, or a vendor's own claim.
- **[reasoning]**: my own judgement, with no direct source.
- **S#** points to the source list at the end. **M#** points to a Mobbin flow.

---

## 0. What changed since the 7 Sep 2026 version (short history)

**Confirmed**
- External access is Tielora's real edge, but the wording needs correcting (see "Wrong" below). It is free outsiders who **see only their own work, lose access automatically and need sign-off**, at a flat price. S1 §6 [Certain]
- Excel and email really are the status quo. One page I fetched describes the deliverables list as one that *"usually lives in a spreadsheet that one document controller maintains… updated from status emails each discipline lead sends when they remember to"*, and says a slipping drawing *"goes unnoticed until procurement or construction is already blocked"*. S3 [Certain that the page says this; it is a vendor page]. In September this was the research's biggest unverified premise, so this is the most important upgrade.
- Ramadan hours in Oman's private sector are now sourced: Muslim employees work at most **6 hours a day and 30 hours a week**. The 2026 notice was issued 10 Feb 2026. S9, S10 [Likely: snippet only, because the official Oman News Agency page failed a certificate check]
- VAT is now sourced: Oman charges 5% on electronic services, and a VAT-registered Omani business buyer accounts for it itself under the "reverse charge" rule. S11 [Likely]

**Wrong in the September file**
- *"No competitor offers no-extra-seat outside access"* was wrong. Procore (unlimited users) and Smartsheet (free guests on Business) both let outsiders in at no seat cost. S1 §6 [Certain: competitor report, citing the pricing pages]
- *"Nothing is ever emailed"* is no longer true. The October round added a daily and weekly email, with each person's settings on their own account page. `docs/decisions/owner-answers-2026-09-30.md:16-19`, `src/components/account/email-preferences-card.tsx` [Certain]
- September's must-have list did not include document review, document numbering or transmittals (formal hand-over records). The competitor report ranks review and numbering as the two biggest gaps. S1 §4 [Certain that they are missing from the code: `prisma/schema.prisma:652-699` gives a Document a title and a category only, and there is no review table]

**New since September**
- The three September specs look **built**, even though their "Status: NOT BUILT" lines (dated 28 Sep) were never updated. The dependency card now has "Add dependency" and "Remove" (`src/components/tasks/dependencies-card.tsx:44-70`). A shared phone card exists (`src/components/ui/phone-card.tsx`) with its own screen tests (`src/app/__tests__/phone-cards-screens.test.tsx`). [Likely: the code is there, but no new user-testing round has confirmed it]
- Shipped in October: Microsoft sign-in, a Teams tab, PDF and PowerPoint status reports, and an optional AI assistant. Pricing is settled at $249 a month flat, contractors are never counted as people, and Pro allows up to 50 contractors and 100 office staff. `owner-answers-2026-09-30.md:7-12` [Certain]
- A Gulf-built competitor, **Wrench SmartProject**, is already used on Omani oil and gas projects, sometimes because the project owner required it. S1 §3.2 [Likely: vendor press releases]

---

## 1. Personas

These are composites built from the evidence cited. Wherever a line has thin evidence, it says so.

### A. Rashid: general manager or project manager at a 20–200 person engineering contractor (the buyer)
- **Goal:** one number he can read out on Sunday morning, and no more surprises in client meetings. [reasoning]
- **Context:** he works Sunday to Thursday, with a short day in Ramadan (S9). His client is an owner such as PDO or OLNG, and that owner often chooses the document system the contractor must use (S1 §3.2 [Likely]). Microsoft 365 is the office suite [reasoning: still unsourced].
- **Device:** a laptop in the office and his phone between site visits. The September testers found the phone usable but saw the deadline column cut off (S2 [Certain]).
- **Language:** English for work. Gulf oil and gas runs its documents in English, and no competitor leads with Arabic. S1 §4 item 9 [Guessing in the source]
- **What would make him leave:**
  - Numbers on screen that disagree with each other. Every September tester lost trust at that point (S2 [Certain]); the fix has been specced and appears built.
  - The client mandates Aconex or Wrench, so Tielora becomes a second system to keep up to date. [reasoning, supported by S1 §3.2]
  - Slowness. This is the top complaint about all three incumbents. S1 §5 [Likely]

### B. Fatima: discipline lead or engineer (the daily user)
- **Goal:** get her discipline's deliverables accepted, not just uploaded. [reasoning]
- **Context:** she produces drawings and datasheets that go to the client for review. Each comes back with a code such as "Approved with comments" or "Revise and resubmit", and she resubmits a new revision. S20 [Likely]
- **Device:** a desktop for drawings. She uploads from her phone on site, which worked well in September testing (S2 [Certain]).
- **Language:** English.
- **What would make her leave:** if Tielora shows "1 of 1 complete" when the client has actually rejected the drawing, Tielora is lying to her manager. A tick only means the file exists, not that it was accepted. [reasoning, based on S1 §4 item 1]

### C. Huda: document controller (NEW; missing in September)
- **Goal:** a master register in which every deliverable has a number, a revision, a status and a planned date, and that she can export for the client. S3, S4, S5 [Certain for S3; Likely for the others]
- **Context:** today she keeps the register in Excel, using lookup formulas, and updates it from discipline emails (S3 [Certain]). She sends transmittals (formal hand-over records) by email, which are *"hard to track and harder to prove receipt"* (S7 [Likely]). Chasing replies by hand *"consumes significant Document Controller and PM time"* (S6 [Likely]). Oman job adverts ask for Aconex experience by name (S1 §3.1 [Certain in the source]). An owner's procedure (a copy of a PDO document) defines a "Document Deliverables Register" together with numbering, status codes and revision rules (S21 [Likely; unverified third-party copy]).
- **Device:** a desktop with two screens. [reasoning]
- **Language:** English. [reasoning]
- **What would make her leave:** no document numbers, no status codes and no export in the client's format, because she would still need her spreadsheet. She is often the person who decides, informally, whether a tool sticks. [reasoning]
- **Evidence strength:** moderate. Mostly vendor pages and job adverts. No document controller has been interviewed.

### D. Ahmed: subcontractor or vendor with time-limited access (the outsider)
- **Goal:** submit his part, get sign-off, and keep proof of what he submitted. [reasoning]
- **Context:** in Procore's own blog (fetched, 13 Mar 2026), subcontractors say that after a project closes they find they were *"simply renting access"*, and lose the records they need for claims and warranty work (S8 [Certain that the page says this]). Guest access in other tools is criticised as *"not… a smooth or reliable workflow for external collaborators in a compliance-driven context"* (S15 [Likely]). Separate logins for the portal and the project send people in circles (S16 [Likely]).
- **Device:** a phone or laptop, with his own company's tools as well. [reasoning]
- **Language:** English. [reasoning]
- **What would make him leave:**
  - Losing access with no warning and no copy of his own submissions. S8 [Certain]
  - Being told "Incorrect email or password" when his access has actually ended (S2, P3 [Certain]). I could not confirm in the code that this message has been fixed. [reasoning]
- **Evidence strength:** still the weakest persona. It is supported by competitor content and reviews, not by any contractor's own words about Tielora.

---

## 2. Ranked wishlist (Kano)

"Built?" is checked against the code as of today. "Spec?" means one of the three files in `Agents/docs/specs/tielora/` already covers it.

### Must-have (they leave without it)

| # | What they'll want | Why | Evidence | Built? | Spec? |
|---|---|---|---|---|---|
| 1 | One system of record for discipline deliverables, replacing Excel and email | The status quo is a spreadsheet plus status emails, and slips are found too late | S3 [Certain], S6 [Likely], S19 [Likely] | **Yes** (core product) | n/a |
| 2 | Numbers that agree everywhere | All September testers lost trust here | S2 [Certain] | **Likely yes**: specced and the code changed; not re-tested | dashboard-numbers-that-agree |
| 3 | A formal review on each document revision, with reviewer return codes (Approved / Approved with comments / Revise and resubmit) | This is the controller's core job, and Aconex and Wrench are bought for it | S1 §4 #1 [Certain that it is missing], S20 [Likely], M1, M2, M3 | **No** | **No** |
| 4 | Document numbers, revision codes, status and planned date, in an exportable deliverables register | Owners run the job from this list, and Excel registers produce duplicates and stale entries | S1 §4 #2, S4 [Likely], S5 [Likely], S21 [Likely] | **No**: a document has a title and a category only (`schema.prisma:652-663`) | **No** |
| 5 | Sequencing: this task waits on that one | September P1; one of the reasons a firm buys | S2 [Certain] | **Likely yes** (`dependencies-card.tsx`) | dependencies-and-honest-gates |
| 6 | An append-only revision history and audit trail | The trust anchor | S2 "What worked well" [Certain] | **Yes** | n/a |

### Expected (they assume it is there)

| # | What they'll want | Why | Evidence | Built? | Spec? |
|---|---|---|---|---|---|
| 7 | Bring in an existing Excel task list or register, and copy an old project as the starting point for a new one | Retyping a live project is the switching cost; leading tools have a CSV import with a preview screen | S1 §4 #7 [Certain that it is missing], S18 [Likely], M4, M5 | **No** | **No** |
| 8 | A reason when something is marked "Blocked", and a way to cancel a task created by mistake | September P2s: managers can't act on the bare word "Blocked", and mistakes inflate the counts forever | S2 [Certain] | **No**: no reason field; no cancel action for main or discipline tasks (`src/server/actions/` has only `softDeleteDocument`) | **No** (both out of scope in the dependencies spec) |
| 9 | Transmittals: a logged record of "we formally sent you these revisions on this date" | The contractual hand-over record; email transmittals are hard to prove | S1 §4 #3, S7 [Likely] | **No** | **No** |
| 10 | Phone screens that show deadline and status | September P1 | S2 [Certain] | **Likely yes** (`phone-card.tsx`) | phone-cards-and-safe-text |
| 11 | A one-page security and data-location sheet for oil and gas IT teams | Oman's personal data law is now in force, and the telecom regulator limits moving sensitive data abroad; Tielora is hosted outside the region | S1 §4 #4 [Likely] | **No** (Small for the sheet, Large for hosting in the region) | **No** |
| 12 | A clear message to a contractor whose access ended, and an end date he can see | Fear of silent lockout; September P3 | S2 [Certain], S8 [Certain] | **Partly**: admins see "Expired / Extend"; the contractor's own message is unconfirmed | **No** |

### Delighters (they tell a friend)

| # | What they'll want | Why | Evidence | Built? | Spec? |
|---|---|---|---|---|---|
| 13 | A contractor can download a record of everything he submitted before his access ends | It answers the "renting access" fear directly | S8 [Certain] | **No** (only the admin's whole-workspace export exists: `workspace-export.ts`) | **No** |
| 14 | Mark up drawings in the browser | Reviewers otherwise download, mark up elsewhere and re-upload | S1 §4 #5 [Likely] | **No** | **No** |
| 15 | Offline upload on site | Fieldwire has it, with caveats (log in before going offline; no offline mode in the Windows app) | S17 [Likely] | **No** | **No** |
| 16 | Turn a WhatsApp decision into a recorded item | Gulf site teams run daily work through WhatsApp, spreadsheets and photos, and messages can be deleted, which weakens the audit trail | S12 [Likely, snippet only], S13 [Likely] | **No** | **No**. Evidence is thin; test before building. [reasoning] |
| 17 | One-click PDF and PowerPoint status reports, a Teams tab, Microsoft sign-in | They fit the Microsoft-heavy office | `owner-answers-2026-09-30.md` [Certain] | **Yes** (October round) | n/a |

---

## 3. Predicted change requests (first month)

| What they'll say | Screen | Why we expect it |
|---|---|---|
| "The checklist says complete, but the client rejected Rev B. Where do I record the client's code?" | Discipline task → required documents | Wishlist #3. S20 [Likely] |
| "Where's the document number? Our client's procedure gives every drawing a number." | Upload dialog and document table | Wishlist #4. S21 [Likely] |
| "Can I export the register in our client's format?" | Project → Documents | S3 [Certain], S4 [Likely] |
| "I have 300 deliverables in Excel. I'm not typing them in." | New project / new main task | Wishlist #7. S1 §4 #7 [Certain that it is missing] |
| "Why does it just say 'Blocked'? Blocked by what?" | Discipline task header and the Brief | S2 P2 [Certain] |
| "I created a duplicate and can't get rid of it." | Main task page | S2 P2 [Certain] |
| "The contractor says his password is wrong, but his access just ended." | Login page | S2 P3 [Certain] |
| "Our IT team wants to know where the data is stored." | Before the sale: pricing and security page | S1 §4 #4 [Likely] |
| "During Ramadan our people work six hours, so the deadline warnings look harsher than they should." | Dashboard, "Due soon" and briefs | S9 [Likely]. Whether anyone actually minds is [reasoning]. |

---

## 4. Local facts that change the design

- **Weekend and Ramadan.** The work week runs Sunday to Thursday [reasoning: well known, not re-sourced]. During Ramadan, Muslim private-sector staff work at most 6 hours a day and 30 hours a week (S9, S10 [Likely]). The daily brief and the "due soon" window should count working days, not calendar days. [reasoning]
- **VAT.** 5% on electronic services. A VAT-registered business buyer accounts for it itself under the reverse-charge rule (S11 [Likely]). Paddle's invoices must show the buyer's VAT number. [reasoning]
- **The owner picks the system.** On big jobs, the owner (PDO, ADNOC) often requires a named document system for all contractors (S1 §3.2 [Likely]). Tielora's opening is therefore the contractor's **internal** coordination and smaller jobs, plus exporting to the owner's system, not replacing it. [reasoning]
- **WhatsApp.** Gulf site teams run daily work through WhatsApp (S12 [Likely]).
- **Language.** English-only fits for now (S1 §4 #9 [Guessing in the source]; `CONVENTIONS.md:188` [Certain]).
- **Currency.** OMR with 3 decimals, cash on delivery and payment screenshots do not apply here. This is a USD business-to-business subscription. [reasoning]

---

## 5. Prior art on Mobbin (how leading apps handle the same jobs)

- **Document approval:** M1 Wrike's approval panel shows "0/2" approvers with Approve and Reject buttons on the item. M2 Aboard shows "Request approval" with an "Approved by 0 of 4" count on each document. M3 GitBook shows a "Request review" dialog with chosen reviewers and an "In review" badge. None of them has engineering return codes. Tielora would need the code ("Approved with comments") on top of approve and reject. [reasoning]
- **Import:** M4 Asana's CSV import shows a preview, *"Here's a preview of your Asana project"*, with a column type per field before anything is created. M5 Todoist's import is one drop zone with *"Your CSV file must be UTF-8 encoded"*. Asana's preview-first pattern suits a register of hundreds of rows. [reasoning]
- **Guest access:** M6 Height shows the guest labelled "Guest" and its access level in the share panel. M7 Notion marks the guest with a "Guest" badge and "Can comment". Neither shows an end date. Tielora already has end dates, which is the edge worth showing on screen. [reasoning]

---

## 6. The top 3 questions a real user-testing round should settle

1. **Would a contractor's team run their *internal* coordination in Tielora when the client already requires Aconex or Wrench?** Or is a second system a deal-breaker unless Tielora can export into the client's format? Only real buyers can answer this.
2. **For a document controller, which comes first: numbered registers or review return codes?** And is a review cycle only useful once the client's reviewers log in too?
3. **Do contractors feel the end date and sign-off as protection or as friction?** And would they pay attention to a "download my submissions" button?

---

## 7. Critic's pass (gaps I looked for and what I did)

- **Persona with the least evidence:** Ahmed, the contractor. I added the Procore subcontractor article (fetched) and guest-access reviews. He is still not backed by a contractor's own words about this kind of tool.
- **Comparable products never looked at:** DocBoss (a supplier document tool) and Kissflow came up in searches. I fetched only the Kissflow page. The Aconex help pages were already covered by the competitor report.
- **Claims resting only on my own judgement:** "Microsoft 365 dominates Gulf firms" and "Sunday to Thursday week". Both are left as [reasoning].
- **Video:** no YouTube walkthrough of Aconex or Wrench came up in search, so no Higgsfield video analysis ran. Nothing was generated.
- **Could not fetch (snippet only):** Oman News Agency (certificate error), Gulf Today (403 Forbidden). Capterra and G2 were not attempted, because the competitor report records them as blocked.

---

## Sources

| # | Source | Type | Date |
|---|---|---|---|
| S1 | `docs/competitors/competitor-report-2026-11-28.md` | repo doc | 28 Nov 2026 |
| S2 | `docs/user-testing/report.md` | repo doc | 7 Sep 2026 |
| S3 | https://kissflow.com/appstore/engineering-deliverable-management | fetched (vendor) | undated |
| S4 | https://blogs.opentext.com/understanding-the-master-document-register-within-an-engineering-capital-project | snippet (vendor) | undated |
| S5 | https://wrenchsp.com/managing-the-master-documents-list-register | snippet (vendor) | undated |
| S6 | https://www.designingbuildings.co.uk/wiki/Why_document_control_still_fails_UK_construction_projects | snippet | undated |
| S7 | https://blogs.opentext.com/improve-transmittal-management-three-things-document-controllers-want-know/ | snippet (vendor) | undated |
| S8 | https://www.procore.com/blog/what-subs-lose-when-gc-closes-project | fetched (vendor) | 13 Mar 2026 |
| S9 | https://www.omanobserver.om/article/1184189/oman/labour/ramadhan-working-hours-announced-in-oman (official text at omannews.gov.om could not be fetched: certificate error) | snippet | Feb 2026 |
| S10 | https://gulfbusiness.com/en/2026/oman/ramadan-2026-oman-date-working-hours-announced/ | snippet | Feb 2026 |
| S11 | https://pwc.com/m1/en/services/tax/me-tax-legal-news/2022/sultanate-of-oman-vat-guide-on-e-commerce.html | snippet | Sep 2022 |
| S12 | https://www.gulftoday.ae/business/2026/06/23/how-planradar-is-helping-construction-teams-build-a-clearer-record-of-work | could not fetch (403), snippet only | 23 Jun 2026 |
| S13 | https://constructionmanagement.co.uk/consumer-messaging-apps-among-project-teams-thumbs-up-or-thumbs-down/ | snippet | undated |
| S14 | https://www.capterra.com/p/220249/Oracle-Aconex/reviews/ | snippet | 2023–2026 reviews |
| S15 | https://www.smartsuite.com/blog/smartsheet-review (quoting G2 reviews) | snippet | undated |
| S16 | https://www.capterra.com/p/2030/e-Builder-Enterprise/reviews/?page=2 | snippet | undated |
| S17 | https://help.fieldwire.com/hc/en-us/articles/360040415932 | snippet (vendor) | undated |
| S18 | https://www.eng-tips.com/threads/struggling-project-management.495534/post-8807301 | snippet (forum) | undated |
| S19 | https://reddit.birdcat.cafe/r/projectmanagement/controversial (r/projectmanagement mirror, "is excel that overused everywhere?") | snippet, partial mirror | undated |
| S20 | https://www.projectteam.com/hubfs/Status%20Picklist%20Summarized%20Definitions.pdf | snippet | undated |
| S21 | https://pdfcoffee.com/pdo-3-pdf-free.html (an unverified copy of a PDO document) | snippet | undated |
| M1 | Wrike, "Adding an approval": https://mobbin.com/flows/7cbd6cb9-9c2c-48a2-a112-8f844ca695d2 | Mobbin | — |
| M2 | Aboard, "Requesting document approvals": https://mobbin.com/flows/28af979c-c45a-4a0d-9183-a05335b99e1b | Mobbin | — |
| M3 | GitBook, "Adding a change request": https://mobbin.com/flows/3db142eb-78ed-4b51-9026-40066aadcfc3 | Mobbin | — |
| M4 | Asana, "Importing a CSV file": https://mobbin.com/flows/60b503e2-8e1e-4588-9503-c33f170dbfbf | Mobbin | — |
| M5 | Todoist, "Importing from CSV": https://mobbin.com/flows/3a9080e1-7722-4774-984d-bce11f878b97 | Mobbin | — |
| M6 | Height, "Inviting a guest": https://mobbin.com/flows/04f7ae38-6037-4034-b356-f84041938e57 | Mobbin | — |
| M7 | Notion, "Inviting a guest": https://mobbin.com/flows/dd458c76-9c8e-4edb-802b-0f06a16ef0b9 | Mobbin | — |

---

## Hand-off

**Spec next, in this order:**
1. Wishlist #4, **numbered deliverables register with export**. It is the foundation the review cycle and transmittals build on.
2. Wishlist #3, **document review with return codes**.
3. Wishlist #7, **Excel import and copy-a-project**.

All three store new kinds of information, and `docs/CONVENTIONS.md:292` says the schema is frozen. Each one therefore needs the owner's approval for a schema change before it is built.

**Runners-up:** #8, a Blocked reason and Cancel task (proven in testing, but each also needs a schema change), and #12, a contractor's "your access ended" message (small).

**`ui-designer` should see:** the review panel with its return codes (#3), the register table and its phone card (#4), and the import preview (#7).

**Housekeeping:** the three existing specs in `Agents/docs/specs/tielora/` still say "NOT BUILT", but the code suggests they are built. A re-test round should confirm this before anyone trusts those status lines.
