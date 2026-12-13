# Phase N — name screening

Date of all checks: 2026-12-12. Working name until a decision: "the platform".

> **This is a screening, not legal clearance.** It finds obvious conflicts only. Before you spend money on the brand (domain, logo, registration), get a search from a trademark attorney.

## 1. Brief

- **What it is.** A private link service. Guests upload photos and videos straight into the owner's Google Drive, and they open private galleries to view and download (W-044, W-065, W-071, W-131, W-144, W-146).
- **Who it is for.** One owner who collects and hands out files, and the guests of that owner: friends, clients and event attendees. The owner sees who came and what they did (W-229, W-292, W-295).
- **Tone.** Calm, trustworthy and quiet. Warm, but not playful.

Name rules (from the brief): 1–2 words; easy to say and spell; works as a URL slug; the core word is not drop, box, drive, photo(s), transfer, share, cloud, file(s) or send; not a word that another file-sharing product owns.

## 2. Candidates (30)

A model brainstorm made the raw list. I did the cut and wrote the rationale below.

| Style | Names |
| --- | --- |
| Coined | Denva, Vintera, Nivara, Sledra, Norva, Solven, Alven, Rovik, Borelo, Velra |
| Compound | Northfolio, Trailkeep, Sledway, Pineden, Amberden, Waypost, Northpost, Cedarkeep, Warmkeep, Cabinpost |
| Metaphor | Cairn, Lodge, Hearth, Alcove, Mantel, Alder, Linden, Musher, Snowshoe, Stillroom |

**Domain, GitHub and npm check for all 30.** Every `.com` is registered. The cut therefore uses free `.app` / `.io` and a free GitHub name.

| Name | .com | .app | .io | GitHub | npm |
| --- | --- | --- | --- | --- | --- |
| Denva | taken | taken | free | taken | taken |
| Vintera | taken | free | free | taken | free |
| Nivara | taken | taken | taken | taken | free |
| Sledra | taken | free | free | taken | free |
| Norva | taken | taken | taken | taken | free |
| Solven | taken | taken | taken | taken | free |
| Alven | taken | taken | taken | taken | free |
| Rovik | taken | taken | taken | taken | free |
| Borelo | taken | free | free | taken | free |
| Velra | taken | taken | taken | taken | taken |
| Northfolio | taken | taken | free | taken | free |
| Trailkeep | taken | taken | free | free | free |
| Sledway | taken | free | free | free | free |
| Pineden | taken | free | free | free | free |
| Amberden | taken | free | free | free | free |
| Waypost | taken | taken | taken | taken | taken |
| Northpost | taken | taken | taken | taken | free |
| Cedarkeep | taken | taken | free | free | free |
| Warmkeep | taken | free | free | free | free |
| Cabinpost | taken | free | free | free | free |
| Cairn, Lodge, Hearth, Alcove, Mantel, Alder, Musher, Snowshoe, Stillroom | taken | taken | taken | taken | taken (npm free for Stillroom) |
| Linden | taken | taken | free | taken | taken |

Method (read-only GET requests; a 404 means not registered):
- `.com` — `https://rdap.verisign.com/com/v1/domain/<name>.com`
- `.app` — `https://pubapi.registry.google/rdap/domain/<name>.app`
- `.io` — `https://rdap.identitydigital.services/rdap/domain/<name>.io`
- GitHub — `https://api.github.com/users/<name>`; npm — `https://registry.npmjs.org/<name>`
- Control test: the nonsense name `zqxvplorkt9` returned 404 on all three domain registries.

## 3. Cut to 10

| Name | Rationale |
| --- | --- |
| Cabinpost | A small, safe place in the woods where things arrive and wait for you. |
| Amberden | Amber keeps things preserved; a den is a protected home. |
| Sledway | The sled carries the load along a known route; it fits the old husky identity. |
| Pineden | A quiet den in the pines; warm, private and calm. |
| Borelo | A coined, soft word ("boreal"); short and easy to own. |
| Trailkeep | The keeper of the trail; files stay safe along the way. |
| Warmkeep | A warm, safe store for things that matter to people. |
| Sledra | A short coined name from "sled"; fast and light. |
| Cedarkeep | Cedar protects what it stores; "keep" says safe. |
| Vintera | From Nordic "vinter" (winter); quiet and premium. |

The other 20 fell out because all their domains and handles are taken, or because the word is common (Lodge, Hearth, Cairn, Alcove and similar). Common words carry a high conflict risk.

## 4. Screening of the 10

### 4.1 Products (web search, 2026-12-12)

One search per name: `"<name>" app OR software OR company`.

| Name | Result |
| --- | --- |
| Cabinpost | No product. Near: Cabinet (document management), Cabin-Tech (monitoring). Different names. |
| Amberden | No product. Near: AmberApp, Amber Studio. Different names. |
| Sledway | No product. |
| Pineden | No product. Near: PineDev Studio, PineStem. Different names. |
| Borelo | No product. **Near: Gorelo** (MSP software, https://apps.apple.com/us/app/gorelo/id1509939109). One letter different, in software. |
| Trailkeep | No product. Near: TrailCheck, TrailCare (trail apps). |
| Warmkeep | No product. Near: "Keep Warm" (heated socks app). |
| Sledra | No product. |
| Cedarkeep | **Eliminated.** Cedarkeep LLC publishes the iPhone app "Raising Intentionally" (https://mwm.ai/apps/raising-intentionally/6787457425). USPTO: no hit. |
| Vintera | **Eliminated.** Vintera Systems Limited is a UK software company (https://vinterasystems.pages.dev). USPTO: VYNTERA (classes 38/42, serial 99405456); VISTERA, VANTERA and SINTERA (class 9). |

App Store, Play Store, Product Hunt and npm: the web search included App Store pages. npm is in the table in section 2. I did not search Play Store or Product Hunt one by one.

### 4.2 Trademarks

Scope: live marks in Nice classes 9, 35, 38 and 42.

- **USPTO.** Search at https://tmsearch.uspto.gov. I used the same search request that the site's search box sends. Query: `<name>~1 OR <name>*` on the word mark (spelling within one letter, or the name as a prefix). Only live marks in the four classes are listed.
- **WIPO Global Brand Database** (https://branddb.wipo.int/en/similarname, "Fuzzy" brand name). Top 30 results by relevance. Only marks in the four classes that are not ended are listed. This database includes EUIPO records. I did not open TMview separately.
- **India IP office** (https://tmrsearch.ipindia.gov.in/tmrpublicsearch/). **Not done.** The site needs an OTP sign-in with an e-mail or a mobile number, plus a CAPTCHA. The owner must do this check.

| Name | USPTO (live, 9/35/38/42) | WIPO (not ended, 9/35/38/42) |
| --- | --- | --- |
| Cabinpost | none | none (23 results in total) |
| Amberden | none | none in top 30 (1,227 in total) |
| Sledway | SKEDWAY, class 9, serial 87799066 | none in top 30 (2,206 in total) |
| Pineden | INEDEN, class 9 (social app), serial 50064961 | FINEDEN, classes 9/35/38/42, France, registered |
| Borelo | none | none in top 30 (1,609 in total) |
| Trailkeep | TRAILKEEPER NETWORK, class 35, serial 88669073; CATSKILL TRAILKEEPER, class 35 | TravelKeep, class 9, Australia, pending; TrailBee, class 42, UK |
| Warmkeep | FARMKEEP, class 42, serial 99601145 | FARMKEEP, classes 9/42, USA, pending |
| Sledra | SEDRA SOLUTIONS, class 42, serial 98280200 | none in top 30 (2,327 in total) |

**Two-word check (USPTO).** The search above reads a name as one word. A mark written as two words ("CABIN POST") does not match it. Phrase searches: `"cabin post"`, `"amber den"`, `"sled way"` and `"pine den"` found no marks at all. A control search, `"drop box"`, found 5 marks, so the method works. For Borelo, `borello OR borel OR boreal` found live BOREAL marks in class 9 (serials 90016553 and 73059638). "Borelo" and "Boreal" look and sound alike. This is a medium risk.

USPTO record links: `https://tsdr.uspto.gov/#caseNumber=<serial>&caseType=SERIAL_NO`. Examples: SKEDWAY 87799066, INEDEN 50064961, FARMKEEP 99601145, SEDRA SOLUTIONS 98280200, TRAILKEEPER NETWORK 88669073, BOREAL 90016553.

### 4.3 Handles

- GitHub: see section 2.
- X and Instagram: **not verifiable without sign-in.** Not checked.

### 4.4 Meaning

The model check found no bad meaning in Hindi, Spanish, Portuguese, French, German, Arabic, Mandarin (pinyin) or Japanese. **This is an unverified model check.** No dictionary source supports it yet.

## 5. Survivors

| Name | Rationale | Conflicts found | Free domains |
| --- | --- | --- | --- |
| **Cabinpost** | A safe place where things arrive and wait. | None found. | .app, .io; GitHub and npm free |
| **Amberden** | Amber preserves; a den protects. | None found. | .app, .io; GitHub and npm free |
| **Borelo** | Coined from "boreal"; short and soft. | Product name Gorelo (software), one letter different. US marks BOREAL in class 9 look and sound similar. | .app, .io; npm free; GitHub taken |
| **Sledway** | The sled carries the load on a known route. | US mark SKEDWAY (class 9) sounds similar. | .app, .io; GitHub and npm free |
| **Pineden** | A quiet den in the pines. | US mark INEDEN (class 9); French mark FINEDEN (classes 9/35/38/42). | .app, .io; GitHub and npm free |

Eliminated at screening: Cedarkeep and Vintera (existing products); Trailkeep, Warmkeep and Sledra (near marks in the same classes, and fewer free names).

## 6. Not done (open)

- India trademark search: needs the owner's OTP sign-in and a CAPTCHA.
- TMview as a separate site (the WIPO search includes EUIPO data).
- X and Instagram handles.
- Dictionary sources for the meaning check.
- WIPO "Phonetic" mode (only "Fuzzy" was run).

## 7. Decision

Pending. The owner picks one name.

## 8. Round 2: Arkura (owner's proposal, 2026-12-12)

The owner rejected the survivors in section 5 and asked for names from Latin, Greek or Japanese. The owner then proposed **Arkura**: "ar" from Latin *arcula* (a small chest for valuables) + Japanese *kura* (蔵, a traditional storehouse). Meaning: "a storehouse for treasured things". Latin *cura* ("care") is also inside the name.

### Domains, handles and packages

| Check | Result | Source |
| --- | --- | --- |
| arkura.com | **taken**: registered 2022-08-06 at Unstoppable Domains; renews 2027-08-06 | https://rdap.verisign.com/com/v1/domain/arkura.com |
| arkura.app | **taken**: registered 2026-03-04 at Namecheap | https://pubapi.registry.google/rdap/domain/arkura.app |
| arkura.io | **taken**: registered 2026-09-19 at Cloudflare | https://rdap.identitydigital.services/rdap/domain/arkura.io |
| getarkura.com / .app / .io | free | same registries |
| arkura-app.com / .app / .io | free | same registries |
| GitHub `arkura` | **taken**: an organization from 2021 with 0 public repositories | https://api.github.com/users/arkura |
| npm `arkura` | free | https://registry.npmjs.org/arkura |

### Products (web search)

`"Arkura"` found no product, company or app. The near results are Akrura (a figure in Hindu mythology), Arkera (a village in India) and Archura (a spirit in Turkic myth). The domains above are registered, but the search found no product on them. That can change.

### Trademarks

USPTO, search `arkura~1 OR arkura*` and variants (https://tmsearch.uspto.gov). Live marks in or near classes 9, 35, 38 and 42:

| Mark | Class | Owner and goods | Serial | Risk |
| --- | --- | --- | --- | --- |
| ARKRA | 9 | Arkra LLC: storage media, backup drives, security tokens. Registered 2025. | 99170133 | **Medium.** Storage is in the same area. The sound is close ("ARK-ra" and "ar-KOO-ra"). |
| ARCURA | 42 | Arcura Therapeutics (China): pharmaceutical research. New application, 2026-09-24. | 50127068 | Low to medium. The sound is almost the same, but the field is far. |
| ARKTURA | 42, 40 | Arktura LLC: furniture design. | 85506600 | Low. A different field. |
| AKURA | 9 | ATL Technology: cable connectors. | 88125658 | Low. |
| ANKURA | 35, 42 and others | Ankura Consulting group. | 90841143 and others | Low. A different sound and field. |

The two-word search `"ark kura" OR "arc kura"` found no marks.

WIPO Global Brand Database (https://branddb.wipo.int):
- The Fuzzy search found 1,288 results. In the top 30, one live mark is in the four classes: **ARURA**, class 35, India, registered. The other near names (ARUKURA, ARKUR) are in other classes or are not live.
- The Phonetic search found 16,999 results. The top 30 have no live mark in the four classes.

India IP office: not done (OTP sign-in and CAPTCHA). The WIPO data includes some Indian records, for example ARURA.

### Meaning

- "Arkura" has no entry in Wiktionary (https://en.wiktionary.org/wiki/arkura: page does not exist).
- "kura" has entries in 33 languages (https://en.wiktionary.org/wiki/kura). The negative ones:
  - **Finnish:** "mud, dirt", and informally "trash, something worthless".
  - **Pitjantjatjara:** "bad, useless".
  - **Yoruba:** "a hopeless person".
- Neutral or harmless meanings: Polish, Slovak and Slovene "hen"; Malay "tortoise"; Indonesian "spleen"; Turkish "lot, draw"; Swedish "to huddle"; Tagalog "parish priest"; Māori "red" and "school".
- Japanese ある蔵 (*aru kura*) means "there is a storehouse". This sound supports the name.
- Hindi: the name sounds like Akrura, a respected figure in Hindu mythology. The association is positive.
- Inside "Arkura" the "kura" part is less clear than the word alone. A Finnish speaker can still hear it.

### Summary for Arkura

- **For:** a real meaning in Latin and Japanese that fits the product; easy to say; no product found; no exact trademark found.
- **Against:** all three main domains and the GitHub name are taken; ARKRA (class 9, storage) is close; "kura" is negative in Finnish slang.

## 9. Decision: Arukura (2026-12-12)

The owner chose **Arukura**. It is Arkura with a "u", so the name reads the same in both directions (a palindrome: a-r-u-k-u-r-a). Meaning: Latin *arcula* (small chest for valuables) + Japanese *kura* (蔵, storehouse). Japanese ある蔵 (*aru kura*) means "there is a storehouse". Home: `arukura.losthusky.qzz.io` (the owner's subdomain).

| Check | Result | Source |
| --- | --- | --- |
| arukura.com / .app / .io | **all free** (not registered) | Verisign, Google Registry and Identity Digital RDAP |
| GitHub `arukura` | taken | https://api.github.com/users/arukura |
| npm `arukura` | free | https://registry.npmjs.org/arukura |
| Web search `"Arukura"` | no product. Near: Arakura (suburb in New Zealand; mountain and shrine in Japan) | web search |
| USPTO `arukura~1 OR arukura* OR "aru kura"` | ARUKORA, class 25 (clothing), live, serial 98868992. No mark in classes 9/35/38/42. | https://tmsearch.uspto.gov |
| WIPO exact `arukura` | **ARUKURA, Japan, class 3 (cosmetics), registered 2021-10-11, no. 6454387**, owned by a private person | https://branddb.wipo.int |
| WIPO fuzzy (691 results, top 30) | Arumura, UK, classes 18/25/28/35, registered 2019 | https://branddb.wipo.int |

Risk: low. The exact Japanese mark is in cosmetics, far from software. The meaning notes for "kura" in section 8 apply here too (Finnish slang "mud, trash").

Not done: India trademark search, X and Instagram handles. Do these before any public launch or spend.

This is a screening, not legal clearance. Get a trademark attorney's search before you spend money on the brand. The free domains can be registered by anyone at any time; registering them is the owner's decision.

**Creative TLDs (2026-12-13):** RDAP says arukura is unregistered on all of these: .cloud, .space, .studio, .gallery, .photos, .photo, .pics, .pictures, .camera, .media, .box, .storage, .digital, .site, .page, .link, .one, .to, .ai, .art, .design, .ink, .house, .zone, .store, .online, .xyz, .live, .tokyo, .moe and .dev. Each registry was checked with a known-taken control name. Prices are from Porkbun's public list for first year and renewal; premium pricing is not checked. Nothing was bought.

**Owner decision (2026-12-13):** Arukura launches on `arukura.losthusky.qzz.io`. `arukura.link` is the likely future domain. Trademark checks are skipped and not needed.
