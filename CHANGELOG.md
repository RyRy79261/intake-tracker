# Changelog

## [1.55.0](https://github.com/RyRy79261/intake-tracker/compare/v1.54.0...v1.55.0) (2026-12-25)


### Features

* **care:** email doctors their code and limit access by time of day ([#510](https://github.com/RyRy79261/intake-tracker/issues/510)) ([d56b8d3](https://github.com/RyRy79261/intake-tracker/commit/d56b8d33b52cd3a3c0f06650b98bdd62c2301379))

## [1.54.0](https://github.com/RyRy79261/intake-tracker/compare/v1.53.0...v1.54.0) (2026-12-25)


### Features

* **mcp:** let Claude set up and manage doctor access ([#508](https://github.com/RyRy79261/intake-tracker/issues/508)) ([d8861fa](https://github.com/RyRy79261/intake-tracker/commit/d8861fa1fe1032d6483a3a1b9bcbbd8cc81eb6c6))

## [1.53.0](https://github.com/RyRy79261/intake-tracker/compare/v1.52.0...v1.53.0) (2026-12-24)


### Features

* **care:** EKG views for the doctor, one entry per meal, and a new sign-in email ([#506](https://github.com/RyRy79261/intake-tracker/issues/506)) ([9633de9](https://github.com/RyRy79261/intake-tracker/commit/9633de952242401321acffb7005eb8f49320c5fa))

## [1.52.0](https://github.com/RyRy79261/intake-tracker/compare/v1.51.0...v1.52.0) (2026-12-24)


### Features

* **care:** let a doctor read a chosen part of the logs ([512ed72](https://github.com/RyRy79261/intake-tracker/commit/512ed723fef795ed5c5dbcd79ebc67a242bf479d))
* **medications:** start dates, new meds in titration plans, switch to as needed ([#499](https://github.com/RyRy79261/intake-tracker/issues/499)) ([43298f4](https://github.com/RyRy79261/intake-tracker/commit/43298f445c1232c1fef0c50a3949819ddad0cc9c))

## [1.51.0](https://github.com/RyRy79261/intake-tracker/compare/v1.50.0...v1.51.0) (2026-11-25)


### Features

* **metrics:** show the redesigned Metrics window in production ([#495](https://github.com/RyRy79261/intake-tracker/issues/495)) ([cf47dfd](https://github.com/RyRy79261/intake-tracker/commit/cf47dfd2ccddfe807cf079a3b8862cc65fc82bf5))

## [1.50.0](https://github.com/RyRy79261/intake-tracker/compare/v1.49.0...v1.50.0) (2026-11-25)


### Features

* **metrics:** prototype the Metrics redesign as a doctor-style report with an Analysis tab ([#491](https://github.com/RyRy79261/intake-tracker/issues/491)) ([1503292](https://github.com/RyRy79261/intake-tracker/commit/1503292d5745122be4bb269d23644d199a863550))

## [1.49.0](https://github.com/RyRy79261/intake-tracker/compare/v1.48.3...v1.49.0) (2026-11-10)


### Features

* **mcp:** journal, readings, doses and stock in the Claude connector ([#484](https://github.com/RyRy79261/intake-tracker/issues/484)) ([aa6788a](https://github.com/RyRy79261/intake-tracker/commit/aa6788a9419b405fc9d5d0328c564de596a2aff7))

## [1.48.3](https://github.com/RyRy79261/intake-tracker/compare/v1.48.2...v1.48.3) (2026-11-07)


### Bug Fixes

* **mcp:** refuse GET on the MCP endpoint instead of holding a stream open ([#479](https://github.com/RyRy79261/intake-tracker/issues/479)) ([d5a56ee](https://github.com/RyRy79261/intake-tracker/commit/d5a56eeaf4fb3abbb7ca253c4ce3c5fd99b6dbf8))

## [1.48.2](https://github.com/RyRy79261/intake-tracker/compare/v1.48.1...v1.48.2) (2026-11-03)


### Bug Fixes

* **journal:** keep an unrated entry unrated after a sync pull ([#477](https://github.com/RyRy79261/intake-tracker/issues/477)) ([3be0d47](https://github.com/RyRy79261/intake-tracker/commit/3be0d47e8742794e2a3c01b1972e6578869d4e5f))

## [1.48.1](https://github.com/RyRy79261/intake-tracker/compare/v1.48.0...v1.48.1) (2026-11-03)


### Bug Fixes

* **voice:** leave out item kinds the open app does not know ([#474](https://github.com/RyRy79261/intake-tracker/issues/474)) ([984afd2](https://github.com/RyRy79261/intake-tracker/commit/984afd221a74ff5bce164162119ae3e424ae319b))

## [1.48.0](https://github.com/RyRy79261/intake-tracker/compare/v1.47.0...v1.48.0) (2026-11-03)


### Features

* **journal:** medical journal with voice entries, a doctor's printout, and text encrypted at rest ([#471](https://github.com/RyRy79261/intake-tracker/issues/471)) ([deb7905](https://github.com/RyRy79261/intake-tracker/commit/deb79059a233a7a5019ebdf1d33b675af7a736c5))

## [1.47.0](https://github.com/RyRy79261/intake-tracker/compare/v1.46.1...v1.47.0) (2026-11-01)


### Features

* **bp:** show calculated MAP and proportional pulse pressure ([#465](https://github.com/RyRy79261/intake-tracker/issues/465)) ([93bcd9f](https://github.com/RyRy79261/intake-tracker/commit/93bcd9f0b6dc5ac997d71e33e6249dac06944563))

## [1.46.1](https://github.com/RyRy79261/intake-tracker/compare/v1.46.0...v1.46.1) (2026-10-26)


### Bug Fixes

* **native:** send the Google sign-in code to the app, not the Chrome web copy ([#459](https://github.com/RyRy79261/intake-tracker/issues/459)) ([06e1df9](https://github.com/RyRy79261/intake-tracker/commit/06e1df94740579da3cbb772615650176dba12fd3))

## [1.46.0](https://github.com/RyRy79261/intake-tracker/compare/v1.45.0...v1.46.0) (2026-10-23)


### Features

* **voice:** ask about drug interactions by voice ([#454](https://github.com/RyRy79261/intake-tracker/issues/454)) ([ac1cf49](https://github.com/RyRy79261/intake-tracker/commit/ac1cf497584959757129d5af0d13a0885926b73a))


### Bug Fixes

* **deps:** bump next to 16.4.2 for October 2026 security release ([#455](https://github.com/RyRy79261/intake-tracker/issues/455)) ([95afe63](https://github.com/RyRy79261/intake-tracker/commit/95afe63923f4205ac353725869c73eaea4395121))

## [1.45.0](https://github.com/RyRy79261/intake-tracker/compare/v1.44.0...v1.45.0) (2026-10-22)


### Features

* **meds:** "Apply from" schedule edits keep past days ([#450](https://github.com/RyRy79261/intake-tracker/issues/450)) ([8ed4581](https://github.com/RyRy79261/intake-tracker/commit/8ed4581a90f59248f0f896c6685d7266bfc00a3b))
* **meds:** medicine lookup uses your conditions, shows each strength's look ([#452](https://github.com/RyRy79261/intake-tracker/issues/452)) ([581631a](https://github.com/RyRy79261/intake-tracker/commit/581631a3b15e631f2c02d54c835ff352a66e5ceb))

## [1.44.0](https://github.com/RyRy79261/intake-tracker/compare/v1.43.0...v1.44.0) (2026-10-20)


### Features

* **meds:** reschedule a dose or a slot to any time ([#448](https://github.com/RyRy79261/intake-tracker/issues/448)) ([dd431c9](https://github.com/RyRy79261/intake-tracker/commit/dd431c950b35560969ef4d5ea6c84787d289aa61))

## [1.43.0](https://github.com/RyRy79261/intake-tracker/compare/v1.42.0...v1.43.0) (2026-10-20)


### Features

* **meds:** mark all doses sheet, late window and same-day missed ([#446](https://github.com/RyRy79261/intake-tracker/issues/446)) ([02ef8da](https://github.com/RyRy79261/intake-tracker/commit/02ef8da623861e598bde4922585552c6af4b0632))

## [1.42.0](https://github.com/RyRy79261/intake-tracker/compare/v1.41.0...v1.42.0) (2026-10-19)


### Features

* **voice:** log doses, refills and unlisted medicines by voice ([#444](https://github.com/RyRy79261/intake-tracker/issues/444)) ([f2fb242](https://github.com/RyRy79261/intake-tracker/commit/f2fb242e1746b27fb89cb853e67851b4b1ad3406))

## [1.41.0](https://github.com/RyRy79261/intake-tracker/compare/v1.40.4...v1.41.0) (2026-10-18)


### Features

* **mcp:** log meals and drinks from Claude chat ([#440](https://github.com/RyRy79261/intake-tracker/issues/440)) ([19157af](https://github.com/RyRy79261/intake-tracker/commit/19157af1e0cdbe1e3268435165d16ac0f91abdee))

## [1.40.4](https://github.com/RyRy79261/intake-tracker/compare/v1.40.3...v1.40.4) (2026-10-17)


### Bug Fixes

* **voice:** one voice item contract and one parsed-entry logger; whole-number amounts ([#8](https://github.com/RyRy79261/intake-tracker/issues/8), [#6](https://github.com/RyRy79261/intake-tracker/issues/6)) ([#428](https://github.com/RyRy79261/intake-tracker/issues/428)) ([b079c4b](https://github.com/RyRy79261/intake-tracker/commit/b079c4b06a72a785dc003675cf369d93a12d101d))

## [1.40.3](https://github.com/RyRy79261/intake-tracker/compare/v1.40.2...v1.40.3) (2026-10-16)


### Bug Fixes

* **drinks:** raise every old drink's water row to its full volume (Dexie v26) ([#425](https://github.com/RyRy79261/intake-tracker/issues/425)) ([7d6bc8b](https://github.com/RyRy79261/intake-tracker/commit/7d6bc8b76d3a55789a133ccf98752312667f7d86))

## [1.40.2](https://github.com/RyRy79261/intake-tracker/compare/v1.40.1...v1.40.2) (2026-10-11)


### Bug Fixes

* **ui:** label per-100ml fields so the unit and basis are clear ([#420](https://github.com/RyRy79261/intake-tracker/issues/420)) ([f151408](https://github.com/RyRy79261/intake-tracker/commit/f151408142dd452bd39fd5f6e88c251e64a84537))

## [1.40.1](https://github.com/RyRy79261/intake-tracker/compare/v1.40.0...v1.40.1) (2026-10-03)


### Bug Fixes

* **ai:** keep the medicine lookup at high effort and give it a 120 s deadline ([#415](https://github.com/RyRy79261/intake-tracker/issues/415)) ([e86952f](https://github.com/RyRy79261/intake-tracker/commit/e86952f42ef7f6281a3ca52fc3b604da5c185b77))
* **ai:** run the medicine lookup at medium effort so it ends before the deadline ([#412](https://github.com/RyRy79261/intake-tracker/issues/412)) ([7febe58](https://github.com/RyRy79261/intake-tracker/commit/7febe5882cd0da9540ec30561ae9e635258be740)), closes [#336](https://github.com/RyRy79261/intake-tracker/issues/336)
* **ui:** stop a long preset name overflowing the coffee/alcohol grid ([#411](https://github.com/RyRy79261/intake-tracker/issues/411)) ([3dfe91f](https://github.com/RyRy79261/intake-tracker/commit/3dfe91ff1add4e77f42f9674026529e97c89d63e)), closes [#408](https://github.com/RyRy79261/intake-tracker/issues/408)

## [1.40.0](https://github.com/RyRy79261/intake-tracker/compare/v1.39.1...v1.40.0) (2026-10-02)


### Features

* **voice:** refresh one review row with AI from its edited description ([#409](https://github.com/RyRy79261/intake-tracker/issues/409)) ([76e11ef](https://github.com/RyRy79261/intake-tracker/commit/76e11ef37686a9cfa5227aa63f081c0f8ed6c70c))

## [1.39.1](https://github.com/RyRy79261/intake-tracker/compare/v1.39.0...v1.39.1) (2026-10-01)


### Bug Fixes

* **ai:** stop voice parse timing out on every log ([#407](https://github.com/RyRy79261/intake-tracker/issues/407)) ([7384daf](https://github.com/RyRy79261/intake-tracker/commit/7384dafa6fe87150eda47b2ba032ab82772c3420)), closes [#406](https://github.com/RyRy79261/intake-tracker/issues/406)
* **shell:** swipe along the sys-bar order on a phone ([#404](https://github.com/RyRy79261/intake-tracker/issues/404)) ([ab9c80a](https://github.com/RyRy79261/intake-tracker/commit/ab9c80a333f551bf21c7d876030f014979dbcd4c))

## [1.39.0](https://github.com/RyRy79261/intake-tracker/compare/v1.38.0...v1.39.0) (2026-10-01)


### Features

* **ui:** desktop mode with free resizable windows ([#399](https://github.com/RyRy79261/intake-tracker/issues/399)) ([d55b57a](https://github.com/RyRy79261/intake-tracker/commit/d55b57af0286ab63c0e0440b2f73e306f7490254))
* **ui:** ward console redesign ([#398](https://github.com/RyRy79261/intake-tracker/issues/398)) ([cafa9df](https://github.com/RyRy79261/intake-tracker/commit/cafa9df65df19e1530a1455badff039109630db0))


### Bug Fixes

* book drinks at full volume as fluid intake ([#401](https://github.com/RyRy79261/intake-tracker/issues/401)) ([2fe6224](https://github.com/RyRy79261/intake-tracker/commit/2fe6224a26dbc4220a2836cea1368512523b3a67))

## [1.38.0](https://github.com/RyRy79261/intake-tracker/compare/v1.37.1...v1.38.0) (2026-09-28)


### Features

* **settings:** week starts on Monday by default, as a synced setting ([#377](https://github.com/RyRy79261/intake-tracker/issues/377)) ([2783830](https://github.com/RyRy79261/intake-tracker/commit/27838309b34559c20fd86f05ec4443b235cd8933))

## [1.37.1](https://github.com/RyRy79261/intake-tracker/compare/v1.37.0...v1.37.1) (2026-09-27)


### Bug Fixes

* **deps:** patch 20 Dependabot alerts with bounded overrides ([#373](https://github.com/RyRy79261/intake-tracker/issues/373)) ([5b9d396](https://github.com/RyRy79261/intake-tracker/commit/5b9d39671945a3126a427858ef478b17f2026641))
* no reload on reconnect, plain-English AI text, audit leftovers ([#375](https://github.com/RyRy79261/intake-tracker/issues/375)) ([d956cf8](https://github.com/RyRy79261/intake-tracker/commit/d956cf84df350690d3f7323c3645d409ee4a6b20))

## [1.37.0](https://github.com/RyRy79261/intake-tracker/compare/v1.36.6...v1.37.0) (2026-09-26)


### Features

* **ai:** write medicine lookup results in ASD-STE100 plain English ([#365](https://github.com/RyRy79261/intake-tracker/issues/365)) ([882eb07](https://github.com/RyRy79261/intake-tracker/commit/882eb0760982151967c8cc39cbd61ed7569fac2a))

## [1.36.6](https://github.com/RyRy79261/intake-tracker/compare/v1.36.5...v1.36.6) (2026-09-26)


### Bug Fixes

* audit follow-up — owner decisions, synced settings, sodium sources ([#362](https://github.com/RyRy79261/intake-tracker/issues/362)) ([b19f6f0](https://github.com/RyRy79261/intake-tracker/commit/b19f6f01f9bad5d64a42964514896190c24dd159))

## [1.36.5](https://github.com/RyRy79261/intake-tracker/compare/v1.36.4...v1.36.5) (2026-09-26)


### Bug Fixes

* 2026-09 logic and data audit fixes ([#359](https://github.com/RyRy79261/intake-tracker/issues/359)) ([8a74bcc](https://github.com/RyRy79261/intake-tracker/commit/8a74bcc09437208ad3064a6f1197980b03fb0714))

## [1.36.4](https://github.com/RyRy79261/intake-tracker/compare/v1.36.3...v1.36.4) (2026-09-17)


### Bug Fixes

* **sync:** three stalls that kept a deleted record from syncing ([#355](https://github.com/RyRy79261/intake-tracker/issues/355)) ([c2ded42](https://github.com/RyRy79261/intake-tracker/commit/c2ded426e44495ddfd623ee40fa3fdd4aa7b4cac))

## [1.36.3](https://github.com/RyRy79261/intake-tracker/compare/v1.36.2...v1.36.3) (2026-09-16)


### Bug Fixes

* **native:** stop Android bouncing to system settings on every cold start ([#345](https://github.com/RyRy79261/intake-tracker/issues/345)) ([f6ccb32](https://github.com/RyRy79261/intake-tracker/commit/f6ccb32021d524c5df9b05e0db86e86c4189ac99))

## [1.36.2](https://github.com/RyRy79261/intake-tracker/compare/v1.36.1...v1.36.2) (2026-09-08)


### Bug Fixes

* unblock deep analysis (Opus 4.7 sampling 400) and the MCP sign-in loop ([#333](https://github.com/RyRy79261/intake-tracker/issues/333)) ([30a7a8e](https://github.com/RyRy79261/intake-tracker/commit/30a7a8e7be9db69b1b4dc8fb66fda8045b10fae1))

## [1.36.1](https://github.com/RyRy79261/intake-tracker/compare/v1.36.0...v1.36.1) (2026-08-10)


### Bug Fixes

* **sync:** allow fractional inventory stock and transaction amounts ([#328](https://github.com/RyRy79261/intake-tracker/issues/328)) ([8d7f51b](https://github.com/RyRy79261/intake-tracker/commit/8d7f51b4c2662fb4310a474be418738f69c55420)), closes [#327](https://github.com/RyRy79261/intake-tracker/issues/327)

## [1.36.0](https://github.com/RyRy79261/intake-tracker/compare/v1.35.1...v1.36.0) (2026-08-08)


### Features

* **web:** flag in-app reports that ask for data to move ([#320](https://github.com/RyRy79261/intake-tracker/issues/320)) ([074f1e2](https://github.com/RyRy79261/intake-tracker/commit/074f1e2515f310c72e04b527dab2186771612418))


### Bug Fixes

* **intake:** give liquid volume a single owner to stop duplicate water entries ([#323](https://github.com/RyRy79261/intake-tracker/issues/323)) ([3070320](https://github.com/RyRy79261/intake-tracker/commit/3070320ea6859e67191ce6041a655b694ad03b07))

## [1.35.1](https://github.com/RyRy79261/intake-tracker/compare/v1.35.0...v1.35.1) (2026-08-04)


### Bug Fixes

* **ai:** source every caffeine value by search instead of recall ([#318](https://github.com/RyRy79261/intake-tracker/issues/318)) ([4469d9c](https://github.com/RyRy79261/intake-tracker/commit/4469d9c168a2f3de8c5261272d610dff153a4c86))

## [1.35.0](https://github.com/RyRy79261/intake-tracker/compare/v1.34.2...v1.35.0) (2026-08-03)


### Features

* **web:** show actual water total against full allowance in Today summary ([#305](https://github.com/RyRy79261/intake-tracker/issues/305)) ([b1a097b](https://github.com/RyRy79261/intake-tracker/commit/b1a097b64dcf6b2ee6a639cfbd7ff3429d1d8dfe))


### Bug Fixes

* **ci:** exclude .next/dev from turbo build outputs ([#316](https://github.com/RyRy79261/intake-tracker/issues/316)) ([87ec260](https://github.com/RyRy79261/intake-tracker/commit/87ec260f9952f145595d7146ebfac055cba9afec))
* **ci:** unpin broken pnpm 11.13.0 release ([#317](https://github.com/RyRy79261/intake-tracker/issues/317)) ([a99d915](https://github.com/RyRy79261/intake-tracker/commit/a99d915e86d786f6f2bc86e950ca302ee55cf6ec))
* **mobile:** move native OAuth callback off /auth so the verifier exchange runs ([#297](https://github.com/RyRy79261/intake-tracker/issues/297)) ([1af0164](https://github.com/RyRy79261/intake-tracker/commit/1af0164500dade23cd78cda02a7ea31e443303cb))
* **web:** show Today totals against the configured target with buffer usage ([#309](https://github.com/RyRy79261/intake-tracker/issues/309)) ([ab4ac3e](https://github.com/RyRy79261/intake-tracker/commit/ab4ac3e591408b6844841844c83a489a03a84704))

## [1.34.2](https://github.com/RyRy79261/intake-tracker/compare/v1.34.1...v1.34.2) (2026-07-22)


### Bug Fixes

* **analytics:** clamp nutrient-scan payload to shared request caps ([#288](https://github.com/RyRy79261/intake-tracker/issues/288)) ([9672e26](https://github.com/RyRy79261/intake-tracker/commit/9672e265389b132ca144aa4510811d891d19dfac))
* **voice:** surface real save errors + recover from severed IndexedDB connection ([#287](https://github.com/RyRy79261/intake-tracker/issues/287)) ([#289](https://github.com/RyRy79261/intake-tracker/issues/289)) ([97335f3](https://github.com/RyRy79261/intake-tracker/commit/97335f39a8cbba6a7845278c646700d6da380080))

## [1.34.1](https://github.com/RyRy79261/intake-tracker/compare/v1.34.0...v1.34.1) (2026-07-15)


### Bug Fixes

* **web:** restore Android APK publishing (force-static OG routes + CI export check) ([#283](https://github.com/RyRy79261/intake-tracker/issues/283)) ([4787e18](https://github.com/RyRy79261/intake-tracker/commit/4787e1829551d4b5ac04e23373504bfb3b331a36))

## [1.34.0](https://github.com/RyRy79261/intake-tracker/compare/v1.33.2...v1.34.0) (2026-07-14)


### Features

* as-needed (PRN) dose logging end-to-end — migration, write path + card button (B1+C4) ([#276](https://github.com/RyRy79261/intake-tracker/issues/276)) ([9e67869](https://github.com/RyRy79261/intake-tracker/commit/9e678694174a985445889331ba9aa3d0d690ba34))
* **intake:** event-time input on food/composable entry (PR-C1) ([#278](https://github.com/RyRy79261/intake-tracker/issues/278)) ([a2ebea1](https://github.com/RyRy79261/intake-tracker/commit/a2ebea181b49dcab3c414a1a995c0becf71f72a5))
* **mcp:** additive read surface — substance history + intake linkage + query-fn test harness (A0–A2) ([#273](https://github.com/RyRy79261/intake-tracker/issues/273)) ([085a0e9](https://github.com/RyRy79261/intake-tracker/commit/085a0e9c7cb5688e1b107bccfd4cee2aa5442d00))
* **web:** add Open Graph + Twitter share cards (dynamic next/og) ([#277](https://github.com/RyRy79261/intake-tracker/issues/277)) ([62304ef](https://github.com/RyRy79261/intake-tracker/commit/62304ef99026989a3edf2de997916589bcd97663))

## [1.33.2](https://github.com/RyRy79261/intake-tracker/compare/v1.33.1...v1.33.2) (2026-07-01)


### Bug Fixes

* **deps:** patch 48 Dependabot transitive alerts via pnpm overrides ([#265](https://github.com/RyRy79261/intake-tracker/issues/265)) ([500f9d7](https://github.com/RyRy79261/intake-tracker/commit/500f9d78ebf9cced7675746061b006a6bba08228))

## [1.33.1](https://github.com/RyRy79261/intake-tracker/compare/v1.33.0...v1.33.1) (2026-06-29)


### Bug Fixes

* **android:** disable Auto Backup of on-device health data (allowBackup=false) ([#253](https://github.com/RyRy79261/intake-tracker/issues/253)) ([fbd77aa](https://github.com/RyRy79261/intake-tracker/commit/fbd77aa793b35b06c0f271ba05d0260caa288f30))
* **mobile:** harden native OAuth bridge (post-merge review follow-ups) ([#250](https://github.com/RyRy79261/intake-tracker/issues/250)) ([130b380](https://github.com/RyRy79261/intake-tracker/commit/130b3805a2c82d1d70a90cb2d6c28dea408da4b9))
* **sync:** stop a single un-writable record from wedging the sync engine forever ([#254](https://github.com/RyRy79261/intake-tracker/issues/254)) ([45ff32f](https://github.com/RyRy79261/intake-tracker/commit/45ff32f54a3e80637a1fc3c76d0128efa30cd584))

## [1.33.0](https://github.com/RyRy79261/intake-tracker/compare/v1.32.4...v1.33.0) (2026-06-19)


### Features

* **mobile:** in-app native Google sign-in (Custom Tab + App Link bridge) ([#248](https://github.com/RyRy79261/intake-tracker/issues/248)) ([d6c8fdf](https://github.com/RyRy79261/intake-tracker/commit/d6c8fdf9a7be9ef061bff4350e2a754bba714214))

## [1.32.4](https://github.com/RyRy79261/intake-tracker/compare/v1.32.3...v1.32.4) (2026-06-19)


### Bug Fixes

* scope Delete Account to Settings and harden sync against malformed records ([#246](https://github.com/RyRy79261/intake-tracker/issues/246)) ([d3ec3f3](https://github.com/RyRy79261/intake-tracker/commit/d3ec3f3bc587424940d5c2da2f875a1db0f1f00f))

## [1.32.3](https://github.com/RyRy79261/intake-tracker/compare/v1.32.2...v1.32.3) (2026-06-18)


### Bug Fixes

* **ci:** auto-build + attach the Android APK on every release-please release ([#241](https://github.com/RyRy79261/intake-tracker/issues/241)) ([4975f6a](https://github.com/RyRy79261/intake-tracker/commit/4975f6a6b9c00f797e5b7b576f0408de0cb6fa41))
* **mobile:** load the live site in the Capacitor shell so in-app auth works ([#242](https://github.com/RyRy79261/intake-tracker/issues/242)) ([33ffbd4](https://github.com/RyRy79261/intake-tracker/commit/33ffbd454b402a25b1abd89a41469995f8cc767a))

## [1.32.2](https://github.com/RyRy79261/intake-tracker/compare/v1.32.1...v1.32.2) (2026-06-17)


### Bug Fixes

* **android:** repair the Capacitor APK pipeline after the monorepo migration ([#238](https://github.com/RyRy79261/intake-tracker/issues/238)) ([f43f24b](https://github.com/RyRy79261/intake-tracker/commit/f43f24be3d64f64b17303b82c392a8c58e18a409))
* **security:** resolve open CodeQL alerts (XSS/open-redirect, clear-text logging, dead conditionals) ([#239](https://github.com/RyRy79261/intake-tracker/issues/239)) ([5d8779b](https://github.com/RyRy79261/intake-tracker/commit/5d8779b3e91e0204d13d856e7d8a1b262344cecf))

## [1.32.1](https://github.com/RyRy79261/intake-tracker/compare/v1.32.0...v1.32.1) (2026-06-07)


### Bug Fixes

* **ai:** dissolved sugar/sodium must not displace a drink's fluid volume ([#201](https://github.com/RyRy79261/intake-tracker/issues/201)) ([d9c02d2](https://github.com/RyRy79261/intake-tracker/commit/d9c02d2d74cd6be8e811f690dcb30cfc7e941259))

## [1.32.0](https://github.com/RyRy79261/intake-tracker/compare/v1.31.0...v1.32.0) (2026-06-02)


### Features

* add data & account deletion flows with time-framed record wipe ([#199](https://github.com/RyRy79261/intake-tracker/issues/199)) ([cf2ed74](https://github.com/RyRy79261/intake-tracker/commit/cf2ed74baf6f444cd510b2cd550ccb88d3aa8250))

## [1.31.0](https://github.com/RyRy79261/intake-tracker/compare/v1.30.0...v1.31.0) (2026-06-01)


### Features

* add privacy policy page and legal disclaimers ([#192](https://github.com/RyRy79261/intake-tracker/issues/192)) ([ba5ce97](https://github.com/RyRy79261/intake-tracker/commit/ba5ce9745c2f281833916d54c2049daa056d33bc))

## [1.30.0](https://github.com/RyRy79261/intake-tracker/compare/v1.29.0...v1.30.0) (2026-05-31)


### Features

* split dashboard recent food entries into two rows ([#189](https://github.com/RyRy79261/intake-tracker/issues/189)) ([033ec6d](https://github.com/RyRy79261/intake-tracker/commit/033ec6d5dffa0d946c21a67de4d858ec9587fda5))


### Bug Fixes

* correct CLAUDE_MODELS premium ID from claude-opus-4-6 to claude-opus-4-8 ([#187](https://github.com/RyRy79261/intake-tracker/issues/187)) ([01b9636](https://github.com/RyRy79261/intake-tracker/commit/01b963668fcac5f5e05b4bf3ada3f035ef1e59cd))

## [1.29.0](https://github.com/RyRy79261/intake-tracker/compare/v1.28.0...v1.29.0) (2026-05-30)


### Features

* upgrade to Next.js 16 + React 19, replace next-pwa with Serwist ([63ffdb1](https://github.com/RyRy79261/intake-tracker/commit/63ffdb11e8892afb17d4775f4f099c5e8883cc50))


### Bug Fixes

* apply CodeRabbit auto-fixes ([836ee48](https://github.com/RyRy79261/intake-tracker/commit/836ee483ea6e6256c7094229cd58bca26c3a0970))
* **deps:** restore @babel/core and babel-loader (next-pwa worker build) ([105cdc9](https://github.com/RyRy79261/intake-tracker/commit/105cdc9b3f4b1c3cbce9b7d2ab51e14deebb4d4d))
* **edit:** surface 'Invalid date/time' toast instead of throwing on bad input ([5b97693](https://github.com/RyRy79261/intake-tracker/commit/5b976939b576ff6b774283c39bdd6bda51276f34))
* **review:** associate Amount label with Select; correct date-range JSDoc ([dff3578](https://github.com/RyRy79261/intake-tracker/commit/dff3578b2185dec0dd62a41f772a16a9374b73de))
* **sw:** verify message origin in service worker handler ([575e0e1](https://github.com/RyRy79261/intake-tracker/commit/575e0e1da98951865e4179198c79c2da740f4ec4))

## [1.28.0](https://github.com/RyRy79261/intake-tracker/compare/v1.27.0...v1.28.0) (2026-05-28)


### Features

* **liquids:** edit caffeine, alcohol, sugar inline for any drink ([2a6093f](https://github.com/RyRy79261/intake-tracker/commit/2a6093f4e08ab898eb3355fe921c677279554446))
* **liquids:** edit caffeine, alcohol, sugar inline for any drink ([e75ffbf](https://github.com/RyRy79261/intake-tracker/commit/e75ffbf6bf409f8f890c31dc3aa8adc8d0c6ab37))


### Bug Fixes

* **recent-entries:** make InlineEditFormShell ids per-instance ([05a0a3e](https://github.com/RyRy79261/intake-tracker/commit/05a0a3e64572f084687331497ce33a09c9a62b94))
* **voice:** disable launch bar button when hidden ([e16e37c](https://github.com/RyRy79261/intake-tracker/commit/e16e37c46bd01262a80e493994e292cb8b94a720))
* **voice:** disable launch bar button when hidden ([43edc76](https://github.com/RyRy79261/intake-tracker/commit/43edc763fafab3f9d4fc4ad3fb51d8329b58158b))

## [1.27.0](https://github.com/RyRy79261/intake-tracker/compare/v1.26.0...v1.27.0) (2026-05-27)


### Features

* **analytics:** add on-the-fly nutrient bias scan to summary tab ([dad3dd4](https://github.com/RyRy79261/intake-tracker/commit/dad3dd435b242a79273c33751d6d885da653615f))


### Bug Fixes

* **nutrient-bias:** trim review nits — log dump, confirm gate, copy ([ed95bd6](https://github.com/RyRy79261/intake-tracker/commit/ed95bd6d0e2729aebbb9585aaf2c8eb71c9270b7))


### Reverts

* **mcp:** restore 24h access-token TTL ([5e71050](https://github.com/RyRy79261/intake-tracker/commit/5e71050c70ee26e2619c756f425031eb1b181fb5))

## [1.26.0](https://github.com/RyRy79261/intake-tracker/compare/v1.25.0...v1.26.0) (2026-05-27)


### Features

* **insights:** add deep-research mode via Anthropic Message Batches ([44a88e4](https://github.com/RyRy79261/intake-tracker/commit/44a88e40285e5606ad66412def456182d894bd28))
* **insights:** deep mode now mandates web search + medication-aligned analysis ([66b8a9c](https://github.com/RyRy79261/intake-tracker/commit/66b8a9c00251a54ba5722dbfbf66ec79f4873297))
* **insights:** move full report into a dedicated reading dialog ([79592df](https://github.com/RyRy79261/intake-tracker/commit/79592df2210c6f429c9f209d0f4665e61c6c8774))
* **optional-trackers:** make sugar + potassium toggleable ([0996ea2](https://github.com/RyRy79261/intake-tracker/commit/0996ea2d4f9063e0f5944b89998d5f20dfd608e8))
* **potassium:** track potassium intake on food entries ([39b46fa](https://github.com/RyRy79261/intake-tracker/commit/39b46fa6f75ff7937eb4955f39a162d642926b07))
* **potassium:** track potassium intake on food entries ([de0c70e](https://github.com/RyRy79261/intake-tracker/commit/de0c70ed71760941b18cf98430a3a5672c050b0c))


### Bug Fixes

* **ci:** install WebKit alongside Chromium for the mobile-safari E2E project ([cb66312](https://github.com/RyRy79261/intake-tracker/commit/cb663123ba81299de37cb5a2fc6d7541876e5d60))
* **debug,intake:** sort raw logs by date, label inline edit inputs ([539164a](https://github.com/RyRy79261/intake-tracker/commit/539164a2dd853c61a869ebc72e48f33a24d97ca7))
* **debug,intake:** sort raw logs by date, label inline edit inputs ([d37b2b8](https://github.com/RyRy79261/intake-tracker/commit/d37b2b822bc80b50da483933b08838c0fac3bed1))
* **e2e:** bump CI webServer timeout from 120s to 300s ([75107d2](https://github.com/RyRy79261/intake-tracker/commit/75107d20f3e94af74b38c8c0ccb88eb246012c8d))
* **insights:** address CodeRabbit findings + CI table-count ([38c6cb7](https://github.com/RyRy79261/intake-tracker/commit/38c6cb7ff2a2e8a73ecc2896bde6c509501d9c5d))
* **insights:** apply schema delta as 0015 instead of rewriting 0014 ([8b1a81f](https://github.com/RyRy79261/intake-tracker/commit/8b1a81f7a63477254b9f8acf28d6955e070475d7))
* **insights:** raise max_tokens and detect truncation ([fe3e52a](https://github.com/RyRy79261/intake-tracker/commit/fe3e52ae96a593a4b52bd242e75b3986fe4f644b))
* **insights:** respect completeInsightJob CAS-loss return ([c162d52](https://github.com/RyRy79261/intake-tracker/commit/c162d52eec1a6e1148ef02c667b893f957fd351e))
* **insights:** unblock e2e + XSS guard sources + propagate CAS-loss ([1467507](https://github.com/RyRy79261/intake-tracker/commit/14675078a8c123dfa9b8196e00f3d314ebb12c45))
* **insights:** widen response caps + drop two UI rough edges ([c5a96e8](https://github.com/RyRy79261/intake-tracker/commit/c5a96e8105e99a350657fb61c5949cb08f938c58))
* **mcp:** shorten access-token TTL to 15m, document refresh race ([09d1414](https://github.com/RyRy79261/intake-tracker/commit/09d14143e3571f2cc7f33fe58fc2bc3fa30088f8))
* **mcp:** stop rotating refresh tokens so client doesn't get locked out ([4770524](https://github.com/RyRy79261/intake-tracker/commit/4770524d524c6fea4a91af101604561a964aedd2))
* **mcp:** stop rotating refresh tokens so client doesn't get locked out ([1717283](https://github.com/RyRy79261/intake-tracker/commit/17172831a89dad3dafcdceeefde24160c8c5b954))


### Reverts

* **e2e:** drop mobile-safari project to unblock CI ([58738c0](https://github.com/RyRy79261/intake-tracker/commit/58738c06380eadb430a77f45d38a6a9ae50f87a6))
* **e2e:** remove auth + intake-lifecycle specs to isolate failure ([e781d4d](https://github.com/RyRy79261/intake-tracker/commit/e781d4d812fc4d051a23aad31eff9fbb1c4b0801))

## [1.25.0](https://github.com/RyRy79261/intake-tracker/compare/v1.24.4...v1.25.0) (2026-05-24)


### Features

* cache AI insight reports with previous-assessment comparison ([b6c0e79](https://github.com/RyRy79261/intake-tracker/commit/b6c0e792412232d136f3d7ae83882fb044aef7b0))


### Bug Fixes

* address review findings on insight-report cache wiring ([8991cde](https://github.com/RyRy79261/intake-tracker/commit/8991cde6ef8bbee7eb426b9b1f9b845ca9772f77))
* **auth:** install neon auth middleware for verifier exchange ([4bb5c26](https://github.com/RyRy79261/intake-tracker/commit/4bb5c2607400ba221d706813abea1f2ca69c444d))
* **mcp:** bypass csp form-action by html-redirecting from consent post ([8911727](https://github.com/RyRy79261/intake-tracker/commit/89117278f5cca015cfee6a7d7a694a60ffd47c62))
* **mcp:** bypass csp form-action by html-redirecting from consent post ([b8f30b0](https://github.com/RyRy79261/intake-tracker/commit/b8f30b00a13ec184327baafa576c72c8cfd900f2))
* **migration:** make insight_reports 0013 idempotent to tolerate preview replay ([88b33c3](https://github.com/RyRy79261/intake-tracker/commit/88b33c3375607d2b095733d424bcb191b9b3697b))
* **pwa:** guard against splash-screen hang on standalone install ([d1eb9d6](https://github.com/RyRy79261/intake-tracker/commit/d1eb9d6acfe204590a6183cfb4a8cdff62f686dd))
* **swipe-nav:** stop tall next-page skeleton from leaking scroll ([e42884d](https://github.com/RyRy79261/intake-tracker/commit/e42884df462e255b43bc84f15f65755d77f86bbc))
* **swipe-nav:** stop tall next-page skeleton from leaking scroll ([f234baf](https://github.com/RyRy79261/intake-tracker/commit/f234baff456f84978a80dc077f93c26f2dae7ab0))
* **voice:** link food sodium/sugar/water to the eating record ([0a3a8f4](https://github.com/RyRy79261/intake-tracker/commit/0a3a8f4d689c57bc490696c36496ee46a43cdbd6))
* **voice:** link food sodium/sugar/water to the eating record ([e600641](https://github.com/RyRy79261/intake-tracker/commit/e6006412072db07ce125b9de51d893249f299498))

## [1.24.4](https://github.com/RyRy79261/intake-tracker/compare/v1.24.3...v1.24.4) (2026-05-23)


### Bug Fixes

* **auth:** auto-forward to callbackurl when session already exists ([ddd64a3](https://github.com/RyRy79261/intake-tracker/commit/ddd64a3f3e55fa9050cc076700853fdf45d92e60))

## [1.24.3](https://github.com/RyRy79261/intake-tracker/compare/v1.24.2...v1.24.3) (2026-05-23)


### Bug Fixes

* **mcp:** bounce unauth users through /auth page, not POST-only api ([7a7d827](https://github.com/RyRy79261/intake-tracker/commit/7a7d8273720951193e3998eb92bd6cd9eeb72f28))
* **mcp:** derive scheme from request when forwarded headers absent ([8960a37](https://github.com/RyRy79261/intake-tracker/commit/8960a374eae594432f9542910e1fde5f2be81da5))
* **mcp:** prefer request host over vercel_url for oauth issuer ([97ad6db](https://github.com/RyRy79261/intake-tracker/commit/97ad6dbca22461d258af444bf3857e63faaeb613))

## [1.24.2](https://github.com/RyRy79261/intake-tracker/compare/v1.24.1...v1.24.2) (2026-05-23)


### Bug Fixes

* **ci:** gate MCP E2E spec behind RUN_MCP_E2E env var ([e71c6e9](https://github.com/RyRy79261/intake-tracker/commit/e71c6e9e0706da8d1b9a6d36a08a9e5af217f5da))
* **ci:** update schema verifier table count for MCP tables ([34b5807](https://github.com/RyRy79261/intake-tracker/commit/34b5807461e0f28dab4e02a2314277a5a0f6c8fc))
* **mcp:** address CodeRabbit review on PR [#146](https://github.com/RyRy79261/intake-tracker/issues/146) ([475d1c7](https://github.com/RyRy79261/intake-tracker/commit/475d1c71aa10019ee2c01a14c45ec0bb57ec3e2e))
* **mcp:** coderabbit pass 2 — DELETE in CORS, dedupe lookup ([04c57e4](https://github.com/RyRy79261/intake-tracker/commit/04c57e484392f031fa6b8d7823c110072dd745f7))

## [1.24.1](https://github.com/RyRy79261/intake-tracker/compare/v1.24.0...v1.24.1) (2026-05-23)


### Bug Fixes

* **a11y:** label the week-day selector chevron buttons ([edad451](https://github.com/RyRy79261/intake-tracker/commit/edad4514235351d1bafa45018690e7cd94c6328e))

## [1.24.0](https://github.com/RyRy79261/intake-tracker/compare/v1.23.2...v1.24.0) (2026-05-23)


### Features

* **voice:** track sugar in voice input pipeline ([3351c8b](https://github.com/RyRy79261/intake-tracker/commit/3351c8b5f7fbc2ddde8c902e5ad379fb366115a4))

## [1.23.2](https://github.com/RyRy79261/intake-tracker/compare/v1.23.1...v1.23.2) (2026-05-23)


### Bug Fixes

* use router.back() from help manual pages ([4e70c67](https://github.com/RyRy79261/intake-tracker/commit/4e70c679874535c0ada3dd46c40c3fdb07158fab))
* use router.back() from help manual pages ([8a41599](https://github.com/RyRy79261/intake-tracker/commit/8a415993953d6f668a12cc94f52a4bc37e471756))

## [1.23.1](https://github.com/RyRy79261/intake-tracker/compare/v1.23.0...v1.23.1) (2026-05-22)


### Bug Fixes

* **migration:** track 0011 in journal future-date cutoff ([e13ba97](https://github.com/RyRy79261/intake-tracker/commit/e13ba97b9ceaaa162be6f8cf4964a0d9e8fe5446))
* **test:** name renderHook wrapper to satisfy react/display-name ([7bd6caf](https://github.com/RyRy79261/intake-tracker/commit/7bd6caf4f90ae190dac7c52e669f61224a2c0b57))

## [1.23.0](https://github.com/RyRy79261/intake-tracker/compare/v1.22.0...v1.23.0) (2026-05-22)


### Features

* add first-time welcome dialog ([b84c68e](https://github.com/RyRy79261/intake-tracker/commit/b84c68ea3cbca74231637af2816992515f7d81fa))


### Bug Fixes

* **voice:** salvage valid items instead of 422-ing the whole parse ([9168620](https://github.com/RyRy79261/intake-tracker/commit/9168620da2ef888d14121e0fb4e59c74fa81fa6d))
* **voice:** salvage valid items instead of 422-ing the whole parse ([34513d4](https://github.com/RyRy79261/intake-tracker/commit/34513d462aaec05c56bab630e19588e3ffdf89d2))

## [1.22.0](https://github.com/RyRy79261/intake-tracker/compare/v1.21.0...v1.22.0) (2026-05-22)


### Features

* add sugar entry to drink logging and standardize sodium bar label ([359a54f](https://github.com/RyRy79261/intake-tracker/commit/359a54f833482efa330ce21791b15dadccdd6c67))
* add sugar entry to drink logging and standardize sodium bar label ([35f52ea](https://github.com/RyRy79261/intake-tracker/commit/35f52eab74a36165b2681ab5d2df7178a4397bcd))


### Bug Fixes

* add Sodium and Sugar left-side labels to Food card metric rows ([759a76d](https://github.com/RyRy79261/intake-tracker/commit/759a76d426f60f05c07dda06a45d5425d7a163ba))
* drop the "today" line from Food card metric rows ([c21beb3](https://github.com/RyRy79261/intake-tracker/commit/c21beb337f8bf92b2b42afd38c3168f6852765ea))
* **e2e:** mock the AI parse response with the current field names ([45a3c09](https://github.com/RyRy79261/intake-tracker/commit/45a3c097acfb5b7af606c4bceb895225a1769ff6))
* remove sugar entry from the Water tab ([600a03b](https://github.com/RyRy79261/intake-tracker/commit/600a03b1871a8d0c107a7623fa06c4730774ec89))
* use the header-style stacked metric for the Food card sugar bar ([d01071e](https://github.com/RyRy79261/intake-tracker/commit/d01071ed99850cb7a9b17b6953335e1748cf5ccb))

## [1.21.0](https://github.com/RyRy79261/intake-tracker/compare/v1.20.0...v1.21.0) (2026-05-22)


### Features

* add AI sugar estimation to food tracking ([0ec0803](https://github.com/RyRy79261/intake-tracker/commit/0ec08032037205f7195d4859b65210e006f456b5))
* add AI sugar estimation to food tracking ([5b8f855](https://github.com/RyRy79261/intake-tracker/commit/5b8f8558b4f059bfa116497405b83097137dd12d))
* add sugar to the analytics page, insights and correlations ([f440247](https://github.com/RyRy79261/intake-tracker/commit/f440247d1f5dff588ef11875776dbe592802e1ea))
* show sugar in the daily intake summary, rename Food card ([a264ec9](https://github.com/RyRy79261/intake-tracker/commit/a264ec9fa3d0e5f7653c2e23124af1c145f9e30e))


### Bug Fixes

* use consistent "sodium" wording in edit dialog screen-reader label ([6564bed](https://github.com/RyRy79261/intake-tracker/commit/6564bedf6d7692e17167fd71820a6939dc3a5a7a))

## [1.20.0](https://github.com/RyRy79261/intake-tracker/compare/v1.19.0...v1.20.0) (2026-05-22)


### Features

* add in-app user manual help section ([a5bc7f3](https://github.com/RyRy79261/intake-tracker/commit/a5bc7f3b38c81b7f09df9d6fc37e37ca39a71be0))

## [1.19.0](https://github.com/RyRy79261/intake-tracker/compare/v1.18.0...v1.19.0) (2026-05-22)


### Features

* add data-disclosure dialog before generating AI insights ([3d049f1](https://github.com/RyRy79261/intake-tracker/commit/3d049f11d1bdebc028bc860ff4ec1429bd4bdc3a))
* add data-disclosure dialog before generating AI insights ([55cee90](https://github.com/RyRy79261/intake-tracker/commit/55cee907c6a8d0038c0a57ea35ae0afd7a94d4bc))


### Bug Fixes

* correct insights dialog disclosure and disable guard ([9341cf2](https://github.com/RyRy79261/intake-tracker/commit/9341cf2c63e3fb07cf7ebe0c9e230aa61d9eeb80))

## [1.18.0](https://github.com/RyRy79261/intake-tracker/compare/v1.17.1...v1.18.0) (2026-05-21)


### Features

* **medications:** add multi-compound combination drug support ([9156a9b](https://github.com/RyRy79261/intake-tracker/commit/9156a9be5e721c1a4dccab66d80ffc88024a3d8d))


### Bug Fixes

* **medications:** correct combination-drug state and dose display ([9d7ac62](https://github.com/RyRy79261/intake-tracker/commit/9d7ac623d6bf225cadeaaaeb315068e0f74d1a0c))

## [1.17.1](https://github.com/RyRy79261/intake-tracker/compare/v1.17.0...v1.17.1) (2026-05-21)


### Bug Fixes

* **a11y:** give every dialog/drawer/sheet an accessible title ([3fc9f78](https://github.com/RyRy79261/intake-tracker/commit/3fc9f78c1c45e522de0e789246ff2e0ebf919353))
* **db:** bump migration 0009 timestamp so the migrator applies it ([7935991](https://github.com/RyRy79261/intake-tracker/commit/7935991c97a03d1cdcb805bff7d4f9b680b41189))
* **sync:** allow dose_time_edited in audit_logs action constraint ([4aa3034](https://github.com/RyRy79261/intake-tracker/commit/4aa30340662ef9a24b987185c15c7226bc8a8d92))
* **sync:** allow dose_time_edited in audit_logs action constraint ([d8bb191](https://github.com/RyRy79261/intake-tracker/commit/d8bb191ae1282569b2475069aa8f430f631da590))

## [1.17.0](https://github.com/RyRy79261/intake-tracker/compare/v1.16.0...v1.17.0) (2026-05-21)


### Features

* **medications:** improve dose-marking time flow ([cfb3f53](https://github.com/RyRy79261/intake-tracker/commit/cfb3f53197bf85a80da5874f8438c03da385b90d))
* **medications:** improve dose-marking time flow ([3727a15](https://github.com/RyRy79261/intake-tracker/commit/3727a15e688d599eb8ee8b41d0adfcea0ef0041d))


### Bug Fixes

* **medications:** validate dose time before storing timestamp ([14b1d46](https://github.com/RyRy79261/intake-tracker/commit/14b1d4601d95014cb748ba91decbcaabec0ec24d))

## [1.16.0](https://github.com/RyRy79261/intake-tracker/compare/v1.15.0...v1.16.0) (2026-05-21)


### Features

* **profile:** add opt-in to share active medications with AI insights ([5977a4b](https://github.com/RyRy79261/intake-tracker/commit/5977a4bd635c7283b3240ae12a1f5ab3bf3f3b8f))
* **profile:** add profile page with medical context for AI insights ([7951f9b](https://github.com/RyRy79261/intake-tracker/commit/7951f9bdf7ffc7142b72d89318530622ef652bd4))
* **profile:** add profile page with medical context for AI insights ([99020d8](https://github.com/RyRy79261/intake-tracker/commit/99020d83da18d7e10a2945e0cd5a2b70bd2d4e09))
* **profile:** back up and cloud-sync the medical profile; gate AI sharing behind consent ([6129e76](https://github.com/RyRy79261/intake-tracker/commit/6129e760180d6e7915a7e1c0ab0e58c60886770a))
* **profile:** make /profile a swipeable top-level route ([a8bab2f](https://github.com/RyRy79261/intake-tracker/commit/a8bab2ffc5e05374732b8ea9e246d20670b3dc84))


### Bug Fixes

* **alcohol:** record alcohol inputs as ABV % + volume, not standard drinks ([8be2284](https://github.com/RyRy79261/intake-tracker/commit/8be22841e5faed01757026599ce5c3eb46f02e53))
* **alcohol:** record alcohol inputs as ABV % + volume, not standard drinks ([80252a4](https://github.com/RyRy79261/intake-tracker/commit/80252a4a03ca84f28b56d1940d4a081159006b9d))
* **alcohol:** validate ABV range and harden derivation paths ([8798f59](https://github.com/RyRy79261/intake-tracker/commit/8798f59ac5f5345f19d967e5f42827d5a0daa031))
* **ci:** bump expected schema table count to 24 for user_profile ([47afcc4](https://github.com/RyRy79261/intake-tracker/commit/47afcc47d57ac33cf25773b08dfab0a9d1a90e86))
* **db:** make the user_profile migration idempotent and correctly ordered ([4026957](https://github.com/RyRy79261/intake-tracker/commit/4026957040efd0a5687b2ddbd9cacec47685cf9f))
* **header:** place the account indicator as the first nav item ([264e034](https://github.com/RyRy79261/intake-tracker/commit/264e034814aa30c19e10b377148e6edbefc67692))
* **medications:** make adding a brand a pure, non-destructive inventory action ([5c0ec53](https://github.com/RyRy79261/intake-tracker/commit/5c0ec5314776ba79f0f5f6be26c8b940ed2b186e))
* **profile:** treat a missing consent timestamp as not-consented ([bb1cc45](https://github.com/RyRy79261/intake-tracker/commit/bb1cc4549b9a9c67574606120ecddb426570d093))
* **ui:** keep focused inputs visible above the on-screen keyboard ([3cdc904](https://github.com/RyRy79261/intake-tracker/commit/3cdc9043be81805998c69e8fee0032eb5b525665))

## [1.15.0](https://github.com/RyRy79261/intake-tracker/compare/v1.14.1...v1.15.0) (2026-05-21)


### Features

* add cloud-sync parity indicator and guard incomplete exports ([3348f8f](https://github.com/RyRy79261/intake-tracker/commit/3348f8f8eb3f4361ca9c94d295a13f8868756947))
* add cloud-sync parity indicator and guard incomplete exports ([ffdefbe](https://github.com/RyRy79261/intake-tracker/commit/ffdefbe1241bf5cf4c64abd9ba87813d15f00804))
* align sync pulse dot with initial-sync parity state ([c5b32b6](https://github.com/RyRy79261/intake-tracker/commit/c5b32b6f6269a8c965a7c9aab041f815f656d95c))
* **sync:** pin pulse dot to dead corner with tap-to-reveal label ([c9341ea](https://github.com/RyRy79261/intake-tracker/commit/c9341ea6643811de04d32879f5a29ea683886916))


### Bug Fixes

* **sync:** enqueue inventory and phase writes for cloud sync ([777e5fb](https://github.com/RyRy79261/intake-tracker/commit/777e5fb6c4a0d36f57c97a05612f5a9187385285))
* **sync:** paginate pull with a compound (updatedAt, id) keyset cursor ([3e8c177](https://github.com/RyRy79261/intake-tracker/commit/3e8c17783e40b8dba2c6731a4abf1218b3f2b777))

## [1.14.1](https://github.com/RyRy79261/intake-tracker/compare/v1.14.0...v1.14.1) (2026-05-21)


### Bug Fixes

* prevent stray gestures from breaking layout during rapid swipe navigation ([479f7cc](https://github.com/RyRy79261/intake-tracker/commit/479f7cc03d87645ae2f2757c48dcb490698e3065))

## [1.14.0](https://github.com/RyRy79261/intake-tracker/compare/v1.13.0...v1.14.0) (2026-05-21)


### Features

* **analytics:** add Summary dashboard and fix local analytics issues ([be3ee15](https://github.com/RyRy79261/intake-tracker/commit/be3ee1545274517aa28e47c49b4bad38c2de52d5))

## [1.13.0](https://github.com/RyRy79261/intake-tracker/compare/v1.12.0...v1.13.0) (2026-05-21)


### Features

* add configurable shake-to-report tolerances ([1667201](https://github.com/RyRy79261/intake-tracker/commit/16672014c7869813e718f6480ae9e88040ab2e17))
* add shake gesture to open the bug report dialog ([0cad935](https://github.com/RyRy79261/intake-tracker/commit/0cad9355c21ed31c939be7ee7ee918640a73699e))
* add shake gesture to open the bug report dialog ([ee43bb3](https://github.com/RyRy79261/intake-tracker/commit/ee43bb353aee55ffcf6032712a1acf4c00e4d318)), closes [#96](https://github.com/RyRy79261/intake-tracker/issues/96)
* collapse shake tolerance controls into a dropdown ([9deae7f](https://github.com/RyRy79261/intake-tracker/commit/9deae7f4f29b05be8e9588577b6c5e8f7d7d4a63))


### Bug Fixes

* dose counter shows full daily total regardless of time ([923049a](https://github.com/RyRy79261/intake-tracker/commit/923049aaa328c943cd1c918b5c33701c07bf5e05))
* dose counter shows full daily total regardless of time ([f5d6c81](https://github.com/RyRy79261/intake-tracker/commit/f5d6c81fbe55e9a65b3fa731fe51ad15f5fbe4a3)), closes [#95](https://github.com/RyRy79261/intake-tracker/issues/95)
* make shake detection rotation-invariant ([aee1a46](https://github.com/RyRy79261/intake-tracker/commit/aee1a46ae75052af5f4a03f71f40960fbd11f6e9))
* match Neon preview branch naming for PR cleanup ([1c60367](https://github.com/RyRy79261/intake-tracker/commit/1c603673ffb8f693611c7b922c11debb81a83227))
* request iOS motion permission for default-on shake gesture ([24c24f6](https://github.com/RyRy79261/intake-tracker/commit/24c24f6696ed4d4fc06eb8375d7630774f5021cf))

## [1.12.0](https://github.com/RyRy79261/intake-tracker/compare/v1.11.2...v1.12.0) (2026-05-20)


### Features

* add in-app bug reporter that files structured GitHub issues ([5434989](https://github.com/RyRy79261/intake-tracker/commit/54349891c6a1e953fad952cb46991b358e6ebede))


### Bug Fixes

* address review feedback on the bug reporter ([7f73740](https://github.com/RyRy79261/intake-tracker/commit/7f73740f4f3d566c0ed58b8a99103f4a29aa7e35))

## [1.11.2](https://github.com/RyRy79261/intake-tracker/compare/v1.11.1...v1.11.2) (2026-05-20)


### Bug Fixes

* **auth:** mirror authenticated users into neon_auth.users_sync ([a035625](https://github.com/RyRy79261/intake-tracker/commit/a035625a00345da47fd9dcc9e1438db9f60dc50b))
* **auth:** mirror authenticated users into neon_auth.users_sync ([be11452](https://github.com/RyRy79261/intake-tracker/commit/be11452ce4d9c23c75761cd7aa74b466e44dae49))

## [1.11.1](https://github.com/RyRy79261/intake-tracker/compare/v1.11.0...v1.11.1) (2026-05-19)


### Bug Fixes

* **swipe-nav:** remove floating page-name hint pills during swipe ([b287b92](https://github.com/RyRy79261/intake-tracker/commit/b287b92124f65e21759d197cdd73ea00afcca457))
* **swipe-nav:** remove floating page-name hint pills during swipe ([2cdcaba](https://github.com/RyRy79261/intake-tracker/commit/2cdcabaea28cd8c1ef5556f47659c01ebf2a8d39))

## [1.11.0](https://github.com/RyRy79261/intake-tracker/compare/v1.10.0...v1.11.0) (2026-05-19)


### Features

* **ai:** user-supplied API keys with sharing + usage tracking ([e2629b8](https://github.com/RyRy79261/intake-tracker/commit/e2629b8ff676b16009fe7db9ff480138394a5d0c))
* **swipe-nav:** redo skeletons to actually mirror each page ([dad4986](https://github.com/RyRy79261/intake-tracker/commit/dad4986ea567eb7e479a577959cae26369a2a8ba))
* **swipe-nav:** restore destination skeleton peek during drag ([3d7e1c0](https://github.com/RyRy79261/intake-tracker/commit/3d7e1c08d7e9f4390c0b266fca0784896003e5f0))
* **swipe-nav:** route-specific skeleton layouts ([c0da5e2](https://github.com/RyRy79261/intake-tracker/commit/c0da5e2daef33061a1180ae1a79bc02f1460a126))
* **swipe-nav:** stationary header + skeleton peek during drag ([57d9c73](https://github.com/RyRy79261/intake-tracker/commit/57d9c735493e95b70b6389b3b5118d4b23d6526f))


### Bug Fixes

* **a11y:** hide decorative swipe-nav hint pills from screen readers ([1528fb2](https://github.com/RyRy79261/intake-tracker/commit/1528fb2b905f59e885c3d51924d55b5429c2274e))
* **ai:** address CodeRabbit review on user-API-keys PR ([7fbb626](https://github.com/RyRy79261/intake-tracker/commit/7fbb626e7893bbe2306b489be88332ab39b6b9d3))
* **ci:** bump verify-schema EXPECTED_TABLE_COUNT to 23 ([eb6db3d](https://github.com/RyRy79261/intake-tracker/commit/eb6db3de65f94e6594aeb1a446688737c02e4bf1))
* **medications:** auto-close wizard when leaving /medications ([89fcee4](https://github.com/RyRy79261/intake-tracker/commit/89fcee4ce27d155169cefe356a40234521ed3eff))
* **settings:** gate cloud sync controls on auth state ([2418d00](https://github.com/RyRy79261/intake-tracker/commit/2418d0014e7d863263631da857466243d7cef59b))
* **swipe-nav:** drop redundant slide-in after commit ([ee7c4b4](https://github.com/RyRy79261/intake-tracker/commit/ee7c4b44e79a129aeea017fdd03882186673dcc9))
* **swipe-nav:** drop skeleton strip, restore single-page slide ([195f090](https://github.com/RyRy79261/intake-tracker/commit/195f090413cf9a969fb67458436ce15772c00384))
* **swipe-nav:** lift home floating bars out of the swipe transform ([8da019d](https://github.com/RyRy79261/intake-tracker/commit/8da019dca4b5e9e77805198a192b17a495469f33))
* **swipe-nav:** lift medications FAB + wizard out of swipe transform ([289442c](https://github.com/RyRy79261/intake-tracker/commit/289442cf942b1068e91da6bc838a28ff6a7e6622))
* **swipe-nav:** set skeleton resting offset via CSS left, not transform ([0d145fc](https://github.com/RyRy79261/intake-tracker/commit/0d145fc45e1848e0c4503b57042e0e29c1322bc7))
* **swipe-nav:** use vw-based skeleton offsets to fix stuck overlays ([2c908db](https://github.com/RyRy79261/intake-tracker/commit/2c908dbc92fe4bd699d9ee176d9bee87001c4c12))

## [1.10.0](https://github.com/RyRy79261/intake-tracker/compare/v1.9.1...v1.10.0) (2026-05-19)


### Features

* **about:** move creator copy into existing AboutDialog ([6cfe32b](https://github.com/RyRy79261/intake-tracker/commit/6cfe32ba8e6b6ef5674d1cbf7d9b4cceceb4343b))
* **debug:** add error log capture, environment info, and SW/push diagnostics ([2944ef0](https://github.com/RyRy79261/intake-tracker/commit/2944ef0da94b09b1d28c89210fc450d059b8b2d8))
* **settings:** add About section component and README story ([95b62d6](https://github.com/RyRy79261/intake-tracker/commit/95b62d61d6bc8740a20a3bece4affed2dfb0dc91))
* **settings:** add About section component and README story ([19b8ac2](https://github.com/RyRy79261/intake-tracker/commit/19b8ac2e6f186f3d44b76cc697b4a44252a8a20a))
* **settings:** move App Updates to its own tab ([0d16fb7](https://github.com/RyRy79261/intake-tracker/commit/0d16fb7612084dd2093f722a71e624fcaceb0286))
* **settings:** wire AboutAppSection into System group with creator copy ([a062d90](https://github.com/RyRy79261/intake-tracker/commit/a062d900cd9d9c25bbc80b3de2ae2dd7d250224b))


### Bug Fixes

* address CodeRabbit review on neon-pr-cleanup + handleSkipWaiting ([39f6ae7](https://github.com/RyRy79261/intake-tracker/commit/39f6ae7f477b24292552b07175e4bffdc119c66b))
* **ci:** reference NEON_PROJECT_ID as a repository variable ([6f82063](https://github.com/RyRy79261/intake-tracker/commit/6f82063bd6d3e7dbf67e7f3e51a949b4dd33a9aa))
* **debug:** address CodeRabbit review comments ([b45a1fb](https://github.com/RyRy79261/intake-tracker/commit/b45a1fbe02617c46b55c58b98cc4f1b06fda6f15))
* **debug:** stack error-log header to prevent horizontal overflow ([8e24fb0](https://github.com/RyRy79261/intake-tracker/commit/8e24fb0153e26c7d24e5ae14b73fc0ec786796b0))
* **settings:** rename App Updates tab to System ([65d5499](https://github.com/RyRy79261/intake-tracker/commit/65d549935b6712abef0a1fd53bbdb2921e0dec9f))

## [1.9.1](https://github.com/RyRy79261/intake-tracker/compare/v1.9.0...v1.9.1) (2026-05-18)


### Bug Fixes

* remove auth middleware gate and restore optional auth behavior ([142689b](https://github.com/RyRy79261/intake-tracker/commit/142689b59a85d6a0cf98a90b9bb341d45a2e9507))

## [1.9.0](https://github.com/RyRy79261/intake-tracker/compare/v1.8.1...v1.9.0) (2026-05-18)


### Features

* throttle PIN unlock attempts with exponential backoff ([8e0e418](https://github.com/RyRy79261/intake-tracker/commit/8e0e4180dfbbae205337f138c3145bcee14eddad))


### Bug Fixes

* **e2e:** correct expected toast for food entry without note ([3217a7b](https://github.com/RyRy79261/intake-tracker/commit/3217a7be90f5baf442bdd0bb7eae6ffcf6720064))
* **eating:** treat limit=0 as empty result, matching urination/defecation ([34178e7](https://github.com/RyRy79261/intake-tracker/commit/34178e7a67ac1eddcdd92442c8471d5cf66666a5))
* **food:** require sodium before enabling save in food entry form ([bb93f65](https://github.com/RyRy79261/intake-tracker/commit/bb93f655d187fcaca41588bb08eaf77372783e61))
* guard useNowTick against non-positive intervalMs ([840d6be](https://github.com/RyRy79261/intake-tracker/commit/840d6be20a7b85a90848063e97d5ca11c78a711b))
* **liquids:** show name input on Coffee/Alcohol tabs when signed out ([7b78265](https://github.com/RyRy79261/intake-tracker/commit/7b78265ed55fd199bf1afe1f659e2350dee1b7d7))
* **medications:** address CodeRabbit quick-win findings ([fcb8f14](https://github.com/RyRy79261/intake-tracker/commit/fcb8f1499a7b866fb19118192057af7165f55445))
* **pin:** apply lockout throttle to changePin and removePin ([d6ef356](https://github.com/RyRy79261/intake-tracker/commit/d6ef3561a5de0de7e17283581dfd4fbded9ff851))
* prune expired buckets in the rate limiter ([373205d](https://github.com/RyRy79261/intake-tracker/commit/373205d6a83c7f6fdcdcbde457ee2c22ef1ba9ad))
* return 400 instead of 500/502 on malformed JSON ([7ee88be](https://github.com/RyRy79261/intake-tracker/commit/7ee88be226f915ea89b8a12efbef44bd70b64e07))
* route remaining AI handlers through parseJsonBody ([3bd9936](https://github.com/RyRy79261/intake-tracker/commit/3bd9936cb97edc16b4aeb8e2de7497a018e8a7d6))
* route substance-enrich through parseJsonBody for 400 on bad JSON ([94cf87d](https://github.com/RyRy79261/intake-tracker/commit/94cf87d89282396525a76d98e97a3fde71928e67))
* soft-delete urination and defecation records ([d6903b9](https://github.com/RyRy79261/intake-tracker/commit/d6903b9b8c0156f89b9ad282b011087bbe37f860))
* treat limit=0 as empty result in urination/defecation reads ([b7e6860](https://github.com/RyRy79261/intake-tracker/commit/b7e6860d0f7155d382f730611859c47988cffa63))

## [1.8.1](https://github.com/RyRy79261/intake-tracker/compare/v1.8.0...v1.8.1) (2026-05-17)


### Reverts

* **icons:** restore custom droplet glyph ([99b8cf0](https://github.com/RyRy79261/intake-tracker/commit/99b8cf086c13ddf235256c5be290b7b50f4f4607))

## [1.8.0](https://github.com/RyRy79261/intake-tracker/compare/v1.7.0...v1.8.0) (2026-05-17)


### Features

* **auth:** hide AI- and push-gated UI when signed out ([60b2cc9](https://github.com/RyRy79261/intake-tracker/commit/60b2cc99d60dbd2870862c78a5694dd6d963e428))
* **auth:** make landing offline-first; gate AI & push behind a sign-in modal ([a7dfc4d](https://github.com/RyRy79261/intake-tracker/commit/a7dfc4d878451cc9a77545a36e2656be88f5dcd7))
* **auth:** make landing offline-first; gate AI & push behind a sign-in modal ([dcb6bfc](https://github.com/RyRy79261/intake-tracker/commit/dcb6bfc7025a398a01ed2b506600e45be9cc62f9))
* **auth:** surface AI approval status separately from sign-in ([b2d964d](https://github.com/RyRy79261/intake-tracker/commit/b2d964d9d54cd7b96f52f1a4720ef7846acf54e9))
* graduate voice from experimental + swap export/import icons ([f488da5](https://github.com/RyRy79261/intake-tracker/commit/f488da5a79e327ed4345b42ae0f42305f77502c1))


### Bug Fixes

* **auth:** address review findings on auth modal flow ([2e76fc3](https://github.com/RyRy79261/intake-tracker/commit/2e76fc3e9c47185564c80df5bb993854b3d530a1))
* **auth:** close local dialog before opening Privy modal ([bdb172a](https://github.com/RyRy79261/intake-tracker/commit/bdb172a127a9fec5848726ba4ec0ccb7d367f9f3))
* **auth:** split whitelist denial from token failure end-to-end ([34c9bf2](https://github.com/RyRy79261/intake-tracker/commit/34c9bf227d6e54ffb4f591bab7e2daf75721449a))
* **auth:** tighten useAiAccess against token failures and cache leaks ([7430b42](https://github.com/RyRy79261/intake-tracker/commit/7430b42c44db204fbb21c32d25abfb4b23c01716))
* **push:** guard against null access token after auth ([ca424be](https://github.com/RyRy79261/intake-tracker/commit/ca424bed02c76869150ee405f862a8ea23ea3500))
* **voice:** route through useAiFetch so logged-out users see sign-in modal ([b512e78](https://github.com/RyRy79261/intake-tracker/commit/b512e7832eb54d19afd08e76897c7b3240a4201d))

## [1.7.0](https://github.com/RyRy79261/intake-tracker/compare/v1.6.0...v1.7.0) (2026-05-17)


### Features

* **voice:** restyle launch bar and review action buttons ([1f0cf41](https://github.com/RyRy79261/intake-tracker/commit/1f0cf410f3b4f05e73d77da30a28f6c2dd422f27))
* **voice:** restyle launch bar and review action buttons ([6f1c787](https://github.com/RyRy79261/intake-tracker/commit/6f1c787c7755e96451bc0a0aa94496a954758cc9))


### Bug Fixes

* **voice:** disable Reject all when no pending rows ([06e75fc](https://github.com/RyRy79261/intake-tracker/commit/06e75fcf6a5fb6233fc3353275583ac846bda804))

## [1.6.0](https://github.com/RyRy79261/intake-tracker/compare/v1.5.2...v1.6.0) (2026-05-17)


### Features

* **experimental:** voice health metrics dictation panel ([ca280ec](https://github.com/RyRy79261/intake-tracker/commit/ca280ec41b40d6b020822693193556f56e27c58a))
* **experimental:** voice health metrics dictation panel ([81b5200](https://github.com/RyRy79261/intake-tracker/commit/81b5200441917d60e2142dbcf05377e9254c50bd))


### Bug Fixes

* **voice-parse:** raise Claude per-call timeout to 60s ([41a485f](https://github.com/RyRy79261/intake-tracker/commit/41a485f62a0281c99c6c53e2873092ec0ba2e757))
* **voice-parse:** scope Anthropic SDK 10-min default timeout to 30s per call ([5dcf75d](https://github.com/RyRy79261/intake-tracker/commit/5dcf75d9d99c170fb653bbccc3a7953382b293bb))
* **voice:** address review findings — timeout, retry-on-failure, shadcn select, recorder leak ([21bdb20](https://github.com/RyRy79261/intake-tracker/commit/21bdb2087bdfbc093ec71e43726626fdecd13cbc))

## [1.5.2](https://github.com/RyRy79261/intake-tracker/compare/v1.5.1...v1.5.2) (2026-05-08)


### Bug Fixes

* **ai+ui:** downgrade Opus model + show substance input for coffee/alcohol edits ([32c8380](https://github.com/RyRy79261/intake-tracker/commit/32c838098a226782186f77acf755a89532dea376))

## [1.5.1](https://github.com/RyRy79261/intake-tracker/compare/v1.5.0...v1.5.1) (2026-05-08)


### Bug Fixes

* address PR review feedback on inline edit forms ([d6bd7e5](https://github.com/RyRy79261/intake-tracker/commit/d6bd7e5b68b77adb14715bf26c9f437ebdb83dbe))
* expose missing fields in inline edit forms ([63feb85](https://github.com/RyRy79261/intake-tracker/commit/63feb855c8cf67a8669948e4fb6f996b768d7c77))

## [1.5.0](https://github.com/RyRy79261/intake-tracker/compare/v1.4.0...v1.5.0) (2026-05-08)


### Features

* **auth:** add temporary emergency bypass code ([1fe4419](https://github.com/RyRy79261/intake-tracker/commit/1fe4419d5f8728e51875f25e379d7f1cd570fb7c))


### Bug Fixes

* **ai:** address PR review on food/drink lookup routes ([79be01e](https://github.com/RyRy79261/intake-tracker/commit/79be01e68e64ac9ac9ce12a0aca391f1597db016))
* **ai:** use Opus + web search + metric units for food/drink lookups ([857f945](https://github.com/RyRy79261/intake-tracker/commit/857f94514c3f75da6e94a08057653c6d86d16809))
* **ai:** use Opus + web search + metric units for food/drink lookups ([2dfc4ed](https://github.com/RyRy79261/intake-tracker/commit/2dfc4ed7b7d48abf366122632a37b5278e151317))
* **auth:** trust Privy-timeout not navigator.onLine for offline grace ([7d8a74f](https://github.com/RyRy79261/intake-tracker/commit/7d8a74f70c4b02aed964b4bb1750869397e5c208))
* **auth:** trust Privy-timeout not navigator.onLine for offline grace ([1b1b14c](https://github.com/RyRy79261/intake-tracker/commit/1b1b14c54a5294667f3654579fdabc8d8975bea8))
* **auth:** unstick offline users who can't reach the bypass form ([c6c7cff](https://github.com/RyRy79261/intake-tracker/commit/c6c7cffccaecd3d2ff6240ae92d516d69721599f))
* **auth:** unstick offline users who can't reach the bypass form ([4ed8af9](https://github.com/RyRy79261/intake-tracker/commit/4ed8af9b3ede99ab96a5808288a03f5bdd8d37a1))
* **pwa:** auto-bypass when offline + SPA nav online ([588c420](https://github.com/RyRy79261/intake-tracker/commit/588c420bc4f5353e20229a68f822226418011a68))
* **pwa:** auto-bypass when offline + SPA nav online ([f856082](https://github.com/RyRy79261/intake-tracker/commit/f856082aa72c80f853749ade6506ddf93e640ea2))
* **pwa:** cache pages on link nav and precache static routes ([c98b0ae](https://github.com/RyRy79261/intake-tracker/commit/c98b0ae344c34b6535fe703640714200e8ac22d5))
* **pwa:** cache pages on link nav and precache static routes ([d94e2c1](https://github.com/RyRy79261/intake-tracker/commit/d94e2c113a00b15f2a013a4388c2c5569ad0df63))
* **pwa:** explicitly register /sw.js so offline actually works ([84dc82f](https://github.com/RyRy79261/intake-tracker/commit/84dc82ff4872e43d432f9efa391bfe1d948514f1))
* **pwa:** make app usable offline for extended trips ([83e1c97](https://github.com/RyRy79261/intake-tracker/commit/83e1c97553b54e05f319d7314ae5e0b33bd55d45))
* **pwa:** make app usable offline for extended trips ([647af1c](https://github.com/RyRy79261/intake-tracker/commit/647af1c9e26021260027ce8ddc95d6f74391781d))
* **pwa:** make offline actually usable (SW register + nav + bypass URL) ([6c5f0cb](https://github.com/RyRy79261/intake-tracker/commit/6c5f0cb44aa8f9a7a678b1311b3e87622da618df))
* **pwa:** nav + bypass work offline ([ad59c72](https://github.com/RyRy79261/intake-tracker/commit/ad59c72b335378e2cecc6c0c469d5daff3f66e58))


### Reverts

* remove offline auth bypass and follow-up PWA patches ([8d3304d](https://github.com/RyRy79261/intake-tracker/commit/8d3304da3a73b6cd8ab1275937451ba93d1c60a7))
* remove offline auth bypass and follow-up PWA patches ([85da990](https://github.com/RyRy79261/intake-tracker/commit/85da990fee224090306616e3493cb80e8abd14aa))

## [1.4.0](https://github.com/RyRy79261/intake-tracker/compare/v1.3.0...v1.4.0) (2026-04-11)


### Features

* **quick-260410-ho9:** add caffeine and alcohol rows to weekly summary grid (GH-35) ([c3386d5](https://github.com/RyRy79261/intake-tracker/commit/c3386d5f766e5c03308a646217b37cdb444951a1))
* **quick-260410-ho9:** ai parse returns explicit salt vs sodium indicator (GH-33) ([761a320](https://github.com/RyRy79261/intake-tracker/commit/761a32083a1d9ab7cd755b17f78bcb3e21dc0ef3))
* **quick-260410-ho9:** display heart rate and BP delta in quick view header ([287e9ef](https://github.com/RyRy79261/intake-tracker/commit/287e9ef4fafeaaeb038399db504a2ae4b1464dd7))
* **quick-260410-ho9:** inline editing replaces modal dialogs in card components (GH-34) ([08bdf96](https://github.com/RyRy79261/intake-tracker/commit/08bdf96abae34f1c0508f33915b3be1810cf68f4))
* show beverage labels in recent entries and add water tab presets ([1900d1e](https://github.com/RyRy79261/intake-tracker/commit/1900d1ee7d7c918f31430daab7c228aea1ce21c7))


### Bug Fixes

* address CodeRabbit review findings (a11y, types, keys) ([6c8d5f7](https://github.com/RyRy79261/intake-tracker/commit/6c8d5f7b81b342e8f18eeea2d1c63056e2d674c9))
* address CodeRabbit review findings (a11y, types, keys) ([9fd7e52](https://github.com/RyRy79261/intake-tracker/commit/9fd7e5294d7d676e6ac7a651eb7da2f67b1247f3))
* **quick-260410-ho9:** remove default auto-generated insights (GH-32) ([7491f97](https://github.com/RyRy79261/intake-tracker/commit/7491f97269e9d2c81c0680f79852c920660a9fc0))
* resolve issues [#31](https://github.com/RyRy79261/intake-tracker/issues/31)-[#35](https://github.com/RyRy79261/intake-tracker/issues/35) (BP view, insights, AI salt, inline edit, weekly summary) ([81eaf78](https://github.com/RyRy79261/intake-tracker/commit/81eaf78ec192fffee799ae6c58fff93000e556b6))
* use shadcn Checkbox component in BP inline edit form ([5378d5f](https://github.com/RyRy79261/intake-tracker/commit/5378d5f9e2d7c33096ebde8b032df909b5bff6c1))

## [1.3.0](https://github.com/RyRy79261/intake-tracker/compare/v1.2.0...v1.3.0) (2026-04-09)


### Features

* **260409-hqu:** add Footer Items drag-reorder list to Quick Nav settings ([7a15ffe](https://github.com/RyRy79261/intake-tracker/commit/7a15ffe2df7b76d243387373cb15aab3ed55b65f))
* **260409-hqu:** add quickNavItems to settings store ([e61550d](https://github.com/RyRy79261/intake-tracker/commit/e61550d5f958edb7dfef82c6d8ad064411e5b1a6))
* configurable quick-nav footer with drag-reorder ([393c896](https://github.com/RyRy79261/intake-tracker/commit/393c8964d7115b625b8ae4ebbf5bc40d27f1ef38))


### Bug Fixes

* **260409-hqu:** count full beverage volume as water intake ([6701286](https://github.com/RyRy79261/intake-tracker/commit/6701286076305ff0ee927adea0b5a9b3b22cf4d1))
* **260409-hqu:** narrow quick-nav footer to 6 root-card items ([e8d0efe](https://github.com/RyRy79261/intake-tracker/commit/e8d0efe5f8c3b589591e6410b7b4cafbde4da9c0))

## [1.2.0](https://github.com/RyRy79261/intake-tracker/compare/v1.1.0...v1.2.0) (2026-04-09)


### Features

* **01-02:** extend Prescription with compound fields, Dexie v16 ([6c8f88d](https://github.com/RyRy79261/intake-tracker/commit/6c8f88dbc0b63cf32f92ae59ba18dd88ef44fe95))
* **01-05:** compound details drawer with AI refresh diff, expandable indication ([3209139](https://github.com/RyRy79261/intake-tracker/commit/3209139ab9c941407bbdb3540a29a18932fbc957))
* **01-07:** settings restructure with accordion presets, remove dead sections ([23ab603](https://github.com/RyRy79261/intake-tracker/commit/23ab6036cabe28bbab9f5ec5dabce7332245d120))
* **260409-0l6:** move recent entries to card level, add beverage quick-set sizes ([e950009](https://github.com/RyRy79261/intake-tracker/commit/e95000994afae46984a673d688f27e09044a836f))
* liquid tracker bug fixes and UX improvements ([cac4350](https://github.com/RyRy79261/intake-tracker/commit/cac43507dac195088bc328a03097333e21514ad5))


### Bug Fixes

* **01-01:** remove caffeine/alcohol from quick-nav, wrap med tabs, stack export buttons ([12835d0](https://github.com/RyRy79261/intake-tracker/commit/12835d007d66cadf960b5367e9016f7b5a45d3b1))
* **01-03:** inventory deduction, creation-day filter, Mark All time picker ([e6ce7c3](https://github.com/RyRy79261/intake-tracker/commit/e6ce7c3a3b1e8e1a524a11d3b339039c6e38c2c4))
* **01-04:** dose formatting to parenthetical, brand name display, pill organizer collapsed view ([49b77fa](https://github.com/RyRy79261/intake-tracker/commit/49b77fa3e693f527b6be3f0f36b703d572615044))
* **01-06:** adherence excludes future doses, editable insight thresholds ([b8907f8](https://github.com/RyRy79261/intake-tracker/commit/b8907f83deae7f66ca4c7ce47f2da234ee70da74))
* **01:** revise plans based on checker feedback ([ee59284](https://github.com/RyRy79261/intake-tracker/commit/ee59284fce448bea71efc93bdbcc604b52ed3553))
* **260409-0l6:** prevent double water record on preset tap ([8ca6a7d](https://github.com/RyRy79261/intake-tracker/commit/8ca6a7d1214c963e1846a99863eaf1d5a0f647f6))
* truncate long labels in recent entries list ([05a74a7](https://github.com/RyRy79261/intake-tracker/commit/05a74a7ae50f341f5c2354833b0ab36edd4cc53b))

## [1.1.0](https://github.com/RyRy79261/intake-tracker/compare/v1.0.0...v1.1.0) (2026-04-06)


### Features

* v1.4 Post-Release Fixes ([59dbdb6](https://github.com/RyRy79261/intake-tracker/commit/59dbdb69779a2a9eddf4eae86252cb367bf80f77))


### Bug Fixes

* **e2e:** update dashboard tests for food section restructure ([c071cfb](https://github.com/RyRy79261/intake-tracker/commit/c071cfb47a94826781e6dbb122f200a2379a2e34))
* **lint:** move db query from food-section to useSaltTotalsByGroupIds hook ([2a27932](https://github.com/RyRy79261/intake-tracker/commit/2a279324a8f8f914b9d6c74a1c775ce1698e7160))
* **presets:** make addLiquidPreset return generated UUID ([7c03b74](https://github.com/RyRy79261/intake-tracker/commit/7c03b749a000b58e9a68c9e4f19af3a434164737))
* **presets:** pass new preset ID to composable entry on save-and-log ([6b57b84](https://github.com/RyRy79261/intake-tracker/commit/6b57b840ac673c6a49c769b46a3b052298d189aa))
* **release:** sync version to 1.4.0 in manifest and package.json ([5984ba7](https://github.com/RyRy79261/intake-tracker/commit/5984ba796cd449826bb3ab2e21826bb001b6ea49))

## 1.0.0 (2026-04-06)


### Features

* **06-01:** add compound list and compound card components ([3241e3f](https://github.com/RyRy79261/intake-tracker/commit/3241e3f4b2edfb07361e9832dd7290c376bb69d6))
* **06-01:** restructure medication tabs and add shared utilities ([226836e](https://github.com/RyRy79261/intake-tracker/commit/226836e5c969f4b863976154b61aebb5f583dc03))
* **06-02:** add expanded compound card view and brand switch picker ([890a962](https://github.com/RyRy79261/intake-tracker/commit/890a962c8d1d1828dc7ce465855b48245fbd527c))
* **06-02:** wire expand/collapse into compound card with chevron ([4dee4e4](https://github.com/RyRy79261/intake-tracker/commit/4dee4e44c555b86bac656f248641feb9d980e693))
* **06-03:** add dose sub-components for schedule dashboard ([27bde99](https://github.com/RyRy79261/intake-tracker/commit/27bde99a011854348dba7fb1929d54e213f54f41))
* **06-03:** rebuild schedule view with DoseSlot data and inline actions ([672b50a](https://github.com/RyRy79261/intake-tracker/commit/672b50ac8f6085be38ed8c3f1c2c8883471c0ae9))
* **06-04:** dose detail dialog with Untake action and DoseSlot migration ([d2a17af](https://github.com/RyRy79261/intake-tracker/commit/d2a17af4cb0d0f411a208c13efea1884cc01b664))
* **06-04:** retroactive time picker and past-date Take flow ([dab144f](https://github.com/RyRy79261/intake-tracker/commit/dab144f617dfb9c40912547446544dc29f1e3d99))
* **06-05:** expanded card dosage display, add-med button, editable refills ([84a4dd5](https://github.com/RyRy79261/intake-tracker/commit/84a4dd59677075ac92859a3f6b5af2fbe21b3776))
* **06-06:** prescription card and prescriptions list view ([368ebf2](https://github.com/RyRy79261/intake-tracker/commit/368ebf2f400162a0e81ae490961638048db14caf))
* **06-06:** prescription detail drawer with phases and notes ([6c8cea3](https://github.com/RyRy79261/intake-tracker/commit/6c8cea32507e399b9f39a31f24ea0f07780e6646))
* **06-07:** AI auto-select dosage strength and prescription assignment flow ([75dcb72](https://github.com/RyRy79261/intake-tracker/commit/75dcb7245b8a65272019b300cc347290ebe3dee9))
* **06-07:** compound card shows prescription indication and medication count ([1761869](https://github.com/RyRy79261/intake-tracker/commit/17618695e282dcf193056df93273bf22197c44b8))
* **06.1-01:** redesign weight card with increment/decrement pattern ([3d88410](https://github.com/RyRy79261/intake-tracker/commit/3d88410bdd1247b766554bb94099e4b30e1ea125))
* **06.1-01:** reorganize BP card with expandable details section ([197e4f5](https://github.com/RyRy79261/intake-tracker/commit/197e4f53cdd03d829b0b803d7aeecebb1dd4d91e))
* **06.1-02:** replace eating card dialog with inline expandable details ([0364a43](https://github.com/RyRy79261/intake-tracker/commit/0364a430287869f1844fdaa316f638017dd3c10f))
* **06.1-02:** replace urination/defecation dialogs with inline amount buttons ([2f9ce80](https://github.com/RyRy79261/intake-tracker/commit/2f9ce80684f66b8e87f747e3ddf4f555fa871da7))
* **06:** restore prescription card with expand, fix dark mode dropdowns, AI refresh, last refill date ([a6a04dc](https://github.com/RyRy79261/intake-tracker/commit/a6a04dc8e2735691d7c66edff3c94d589cca91ec))
* **06:** titrations system, PRN meds, Rx grid layout, and medication settings ([ff71103](https://github.com/RyRy79261/intake-tracker/commit/ff71103194cb72cdb547646148e8b5be24813bab))
* **06:** UAT fixes — tab bar layout, prescription-first dosage step, schedule simplification, medication vs prescription separation ([ca8b4dd](https://github.com/RyRy79261/intake-tracker/commit/ca8b4dd3fecd27d60c25b341617905ab526936e9))
* **07-01:** create PhaseTimeline component with vertical timeline visualization ([5e785c4](https://github.com/RyRy79261/intake-tracker/commit/5e785c4166bb4fb6cb246bf5495e32f13d93337f))
* **07-01:** wire PhaseTimeline into PrescriptionDetailDrawer ([cfcb411](https://github.com/RyRy79261/intake-tracker/commit/cfcb411eafa69b6465e34f9f2aa37d6253724cff))
* **08-01:** add interaction-check API route and localStorage cache utility ([066c61f](https://github.com/RyRy79261/intake-tracker/commit/066c61f04fa2d59007a588386413eb78d0a1e759))
* **08-01:** add React hooks for interaction checking and prescription refresh ([85f9567](https://github.com/RyRy79261/intake-tracker/commit/85f9567caf70e556310fcb0b603fd4e37c24c6aa))
* **08-02:** add conflict check interstitial to add-medication wizard ([95c2385](https://github.com/RyRy79261/intake-tracker/commit/95c23855f299046b2644dd4e6b2d77095317f45a))
* **08-02:** add InteractionsSection component and integrate into prescription drawer ([5e8e543](https://github.com/RyRy79261/intake-tracker/commit/5e8e54395714c687aae84e61538631c2d9b68238))
* **08-03:** add InteractionSearch component for ad-hoc substance lookups ([471a7a2](https://github.com/RyRy79261/intake-tracker/commit/471a7a258be24115b7f3bfa4472e5a9f75780c7c))
* **08-03:** integrate InteractionSearch into CompoundList ([313af7d](https://github.com/RyRy79261/intake-tracker/commit/313af7db0280ffa34c797a964ae61e4aab9b325a))
* **09-01:** extend backup service with all 16 tables and conflict detection ([b8f11ac](https://github.com/RyRy79261/intake-tracker/commit/b8f11ac75c8b4550c973473c225ad836f4e4e9df))
* **09-02:** add conflict review drawer and resolve conflicts hook ([f3129ce](https://github.com/RyRy79261/intake-tracker/commit/f3129ce2f6faf33c4c85be4145be3b93117070fb))
* **09-02:** add import confirmation and conflict review flow to data management ([e751412](https://github.com/RyRy79261/intake-tracker/commit/e75141210b3fb93ccaf04779963a7fe65d80a783))
* **10-03:** add timezone dual-pass test scripts to package.json ([a17a059](https://github.com/RyRy79261/intake-tracker/commit/a17a059c0dd1c1b88f3576e3f0dd52795437bafa))
* **11-01:** add push and notificationclick handlers to service worker ([4fae073](https://github.com/RyRy79261/intake-tracker/commit/4fae073bbe75ac8524c2ecc07564813c271dd27b))
* **11-01:** add push notification server infrastructure ([716a1e7](https://github.com/RyRy79261/intake-tracker/commit/716a1e7ed2b465c6021a05566ad89176a8aae233))
* **11-02:** add cron send route and client push subscription management ([3510a6a](https://github.com/RyRy79261/intake-tracker/commit/3510a6af3354c804f49044e7a447f5a5c3bb165c))
* **11-02:** add subscribe, unsubscribe, and sync-schedule push API routes ([2b8c204](https://github.com/RyRy79261/intake-tracker/commit/2b8c20465c4ff536c7fb53d0e0cadb97019055f6))
* **11-03:** add dose reminder settings and schedule sync hook ([7e4ed9f](https://github.com/RyRy79261/intake-tracker/commit/7e4ed9fd81ae7bf5e922089e1f1c2307898ad98f))
* **11-03:** add dose reminders UI and wire schedule sync into medications page ([0fe37a4](https://github.com/RyRy79261/intake-tracker/commit/0fe37a44935b56e55348b1fefe371886e5547ba6))
* **12-01:** Dexie v15 schema migration with groupId index on 3 tables ([35a19c6](https://github.com/RyRy79261/intake-tracker/commit/35a19c61bca7e7b84fe3b2dfd6c381ef11000bd3))
* **12-01:** soft-delete standardization for intake-service and eating-service ([43e8a7e](https://github.com/RyRy79261/intake-tracker/commit/43e8a7e2467bcd8c32bc4e4f899336618c8aab24))
* **12-01:** wire undo toasts into individual delete hooks per D-08 ([46a7799](https://github.com/RyRy79261/intake-tracker/commit/46a7799b5dfe61943803ca39bb56a8a878e0a56f))
* **12-02:** add composable entry hooks and fix SubstanceRecord interface ([738bbb1](https://github.com/RyRy79261/intake-tracker/commit/738bbb16d4bc8dce58799c54583ef5888c3fc487))
* **12-02:** implement composable entry service with full CRUD + tests ([7ef0bd2](https://github.com/RyRy79261/intake-tracker/commit/7ef0bd279958f188a13de3b8f3746a8ca84cfc36))
* **13-01:** add DEFAULT_LIQUID_PRESETS constant and shared Claude client ([636e8c5](https://github.com/RyRy79261/intake-tracker/commit/636e8c5e0c9126ef94f27c1884fed2af5fdc94aa))
* **13-01:** add liquidPresets CRUD to settings-store with persist v2 migration ([1f4cc79](https://github.com/RyRy79261/intake-tracker/commit/1f4cc79b84a249ec39e72e49cdb7319bdf5df4bc))
* **13-02:** migrate interaction-check, titration-warnings to Claude + create substance-lookup route ([30096cc](https://github.com/RyRy79261/intake-tracker/commit/30096ccccbf6f7b0d3385954e551b19d4034ee00))
* **13-02:** migrate parse, substance-enrich, medicine-search routes to Claude ([8fcda7f](https://github.com/RyRy79261/intake-tracker/commit/8fcda7fa6abe0b86dc1604d332073b02ad2f17d7))
* **13-03:** rename perplexity.ts to ai-client.ts and update all source imports ([a7c75d7](https://github.com/RyRy79261/intake-tracker/commit/a7c75d78ab014caeb806d287bad0889d9f97d95e))
* **14-01:** create BeverageTab with volume controls and name field ([e80d713](https://github.com/RyRy79261/intake-tracker/commit/e80d71338dd6f92942e39066887cfb303a9494db))
* **14-01:** create LiquidsCard shell with Radix Tabs and WaterTab ([45c62ce](https://github.com/RyRy79261/intake-tracker/commit/45c62ce97b16ec30e7e37b606359ee341384e1f2))
* **14-02:** create PresetTab component for Coffee and Alcohol tabs ([20e05cf](https://github.com/RyRy79261/intake-tracker/commit/20e05cf3edfa2a20360b4addb0a0b166d1207851))
* **14-02:** wire PresetTab into LiquidsCard and swap dashboard ([91ec064](https://github.com/RyRy79261/intake-tracker/commit/91ec064748565dcbe1dea89d7700fb0b72d5efb6))
* **15-01:** create ComposablePreview and FoodSection components ([2629612](https://github.com/RyRy79261/intake-tracker/commit/2629612771e0ca278fa0a56f4907c1a264bdc053))
* **15-01:** create SaltSection component (exact lift of IntakeCard salt UX) ([c39cb0e](https://github.com/RyRy79261/intake-tracker/commit/c39cb0e83c7bd1305128b64905189feebe920d40))
* **15-02:** create FoodSaltCard shell component ([861c3b8](https://github.com/RyRy79261/intake-tracker/commit/861c3b81a62d47294115b523767d64fa24ad6c56))
* **15-02:** wire FoodSaltCard into dashboard replacing EatingCard + IntakeCard(salt) ([9dad5d8](https://github.com/RyRy79261/intake-tracker/commit/9dad5d89493a2c84133749a9b7c426c57086c32b))
* **16-01:** extend LiquidPreset for multi-substance and add substances[] to composable entry service ([824c315](https://github.com/RyRy79261/intake-tracker/commit/824c315f396fd861cd9ee8e2924fc204af0e37f5))
* **16-01:** Zustand persist migration v2 to v3 with preset format conversion ([e192d2c](https://github.com/RyRy79261/intake-tracker/commit/e192d2ca81a894c5119da94255449ccfbf93d401))
* **16-02:** create TextMetrics component, useIntakeRecordsByDateRange hook, and update PresetTab for multi-substance model ([f98de3b](https://github.com/RyRy79261/intake-tracker/commit/f98de3b467061fa63bd5c0a79722289f88bc75b8))
* **16-02:** promote BP heart rate, replace Coffee tab with Liquid Presets, reorder dashboard cards ([d8c0cb5](https://github.com/RyRy79261/intake-tracker/commit/d8c0cb5393186a98dd936757112a6047b6f2d2ff))
* **17-01:** add clearTimezoneCache and timezone_adjusted audit action ([44dc80b](https://github.com/RyRy79261/intake-tracker/commit/44dc80bfb4a4e63602b324bf2494cc292b4f65f1))
* **17-01:** add recalculateScheduleTimezones service with comprehensive tests ([81bdc5d](https://github.com/RyRy79261/intake-tracker/commit/81bdc5da016b924f5a746a37bb613f4bb02e28cb))
* **17-02:** create timezone detection hook, dialog component, and unit tests ([6653cff](https://github.com/RyRy79261/intake-tracker/commit/6653cffa2bedaa53e93e53b793ba5319058d9b3d))
* **17-02:** wire TimezoneGuard into providers.tsx ([ff6bd51](https://github.com/RyRy79261/intake-tracker/commit/ff6bd51281fe82ddccf32a7468f50d656f33440a))
* **18-01:** add missing settings store fields and actions ([b7064ce](https://github.com/RyRy79261/intake-tracker/commit/b7064ced2c24cb733bb61fc4edc6d92760eb6af2))
* **19-01:** add waterContentPercent to substance-lookup API ([114e46f](https://github.com/RyRy79261/intake-tracker/commit/114e46ff2a4de7ec236af95dd4de5216b6796ae1))
* **20-01:** add typecheck script and Neon DB bundle security patterns ([10ce94e](https://github.com/RyRy79261/intake-tracker/commit/10ce94ebe0f8552f6048b0f041f32c175a28464d))
* **20-02:** create CI workflow with 5 parallel jobs and gate ([7a207a0](https://github.com/RyRy79261/intake-tracker/commit/7a207a095bd0ec58f50a4f5d81b30cb1f120b4bf))
* **21-01:** create static schema parser for db.ts ([4b01d03](https://github.com/RyRy79261/intake-tracker/commit/4b01d03e4a9cbed25d1d56273ec8f59d3dfb9751))
* **21-02:** add data-integrity CI job and wire to ci-pass gate (DATA-05) ([4a4a05f](https://github.com/RyRy79261/intake-tracker/commit/4a4a05fb7f1feeaad11c0ab6c32d6c3e1be73c81))
* **22-01:** add e2e job to CI workflow and wire into merge gate ([5522ff6](https://github.com/RyRy79261/intake-tracker/commit/5522ff6e7452993402c77ae7c7a0a9f11f1319eb))
* **22-01:** create settings persistence E2E test ([818a4d9](https://github.com/RyRy79261/intake-tracker/commit/818a4d9b82b1d85017f05c79abcd9c4236389bfc))
* **22-01:** update Playwright config for CI dual-mode and service worker blocking ([45b99c9](https://github.com/RyRy79261/intake-tracker/commit/45b99c9baa37c83d80ac140f1201a8053fbbeba6))
* **23-01:** add pnpm supply chain security settings and fix vulnerabilities ([968c325](https://github.com/RyRy79261/intake-tracker/commit/968c3259681bd96159eac2eb95ea3e3eafc65b1c))
* **23-02:** add supply-chain CI job with config drift check and audit gate ([b655779](https://github.com/RyRy79261/intake-tracker/commit/b65577902e2aad06cba8bdc7027b5348fcf3cfc7))
* **23-03:** add --ignore flags to CI audit step for documented false-positives ([1c3fc84](https://github.com/RyRy79261/intake-tracker/commit/1c3fc84413f71dfeee80fd19ac2f7efa5e4d2107))
* **23-03:** document unfixable GHSAs in auditConfig.ignoreCves ([8db53dc](https://github.com/RyRy79261/intake-tracker/commit/8db53dcf8bf800f3351a4cef8a096dfa661ba4c5))
* **24-01:** create benchmark test files and generate baseline JSON ([fa6a1fd](https://github.com/RyRy79261/intake-tracker/commit/fa6a1fd8e72717c4f4d22626fee3cf878d211ddd))
* **24-02:** add path filtering, coverage reporting, build caching, and benchmarking to CI ([deb3d2a](https://github.com/RyRy79261/intake-tracker/commit/deb3d2a0ea9b9f1ac1cb9fee35c4aadba64365b9))
* **26-02:** create analytics page E2E tests ([8bb99f7](https://github.com/RyRy79261/intake-tracker/commit/8bb99f784b96abc0cd342617d7a920eb7cf7fd63))
* **26-02:** expand settings E2E tests with export and account coverage ([5b16980](https://github.com/RyRy79261/intake-tracker/commit/5b16980ab77c78830cf455d49874d9aedbf89846))
* **28-01:** disable service worker on non-production Vercel environments ([7f93733](https://github.com/RyRy79261/intake-tracker/commit/7f937334f4af5d816b0c50a6a253b44fc04981ba))
* **28-02:** add Neon staging branch reset workflow ([7f2428f](https://github.com/RyRy79261/intake-tracker/commit/7f2428f886d1a1cf3be168b41cf850e15956457d))
* **28-03:** add staging branch to CI pull_request targets ([2a3765b](https://github.com/RyRy79261/intake-tracker/commit/2a3765b47a6aa24825d9d806a5902f3c0fe9512a))
* **quick-260330-131:** create Playwright auth setup and update config ([5146f2f](https://github.com/RyRy79261/intake-tracker/commit/5146f2f74a7b5d02bc2b872515ad8b24e1d60d84))
* rename Salt to Sodium with source presets for accurate tracking ([5467bd4](https://github.com/RyRy79261/intake-tracker/commit/5467bd464869f1fd2ce802739cd9159bc79a6038))
* session improvements — dose timing, Rx cards, titration editing, AI upgrades ([5892733](https://github.com/RyRy79261/intake-tracker/commit/58927338a33c71ca4910c032e67f71a8a3f15f16))


### Bug Fixes

* **06-04:** resolve pre-existing build errors blocking verification ([a18527c](https://github.com/RyRy79261/intake-tracker/commit/a18527c59516383692d0cc0294d2a1ce159bbf1e))
* **06-05:** boolean indexing bug, transaction CRUD, 4th tab routing ([46830d3](https://github.com/RyRy79261/intake-tracker/commit/46830d30ca522b52fd7af7d1822072b01ce3286d))
* **06.1-01:** guard recentRecords[0] access for strict build check ([348283a](https://github.com/RyRy79261/intake-tracker/commit/348283a844b01dca8742862b78e1b08802a55d32))
* **12:** revise plans based on checker feedback ([e675c54](https://github.com/RyRy79261/intake-tracker/commit/e675c5462ecab8b8f3c93188897a1687d9a9fb77))
* **13-02:** resolve TypeScript readonly array incompatibility with Anthropic SDK ([2dc608e](https://github.com/RyRy79261/intake-tracker/commit/2dc608e465d5d6447cb98a6cc3e2f9d4abbacad8))
* **14:** fix water tab recent entries destructuring (useLiveQuery returns array, not {data}) ([f62fa59](https://github.com/RyRy79261/intake-tracker/commit/f62fa595fc34ca1b971e3855f0c7d2d7cd32d271))
* **16:** revise plans based on checker feedback ([bec39a7](https://github.com/RyRy79261/intake-tracker/commit/bec39a7c3c783613d6d915f41ab1977975524498))
* **17:** revise plans based on checker feedback ([92feafa](https://github.com/RyRy79261/intake-tracker/commit/92feafabb4a96d705c335797985f323b4c80bcf8))
* **18-01:** fix ESLint import boundary violations for ComposableEntryInput ([d17d006](https://github.com/RyRy79261/intake-tracker/commit/d17d006ffc807a5114a1c7044be14449184a0d00))
* **18:** add weightIncrement to settings store and wrap analytics useSearchParams in Suspense ([1119962](https://github.com/RyRy79261/intake-tracker/commit/1119962a6ede157730f84fe97762c80b8722b073))
* **20-01:** resolve 57 TypeScript strict-mode errors in test files ([a0eba41](https://github.com/RyRy79261/intake-tracker/commit/a0eba417f43aed04c9b3b5f14d33759590d3a983))
* **22:** revise plans based on checker feedback ([378ed0c](https://github.com/RyRy79261/intake-tracker/commit/378ed0cf686ffce78294cd2d408f1c7d8fc9daa3))
* **24:** add base-branch coverage comparison to plan 02 per D-07/D-08 ([6cd503d](https://github.com/RyRy79261/intake-tracker/commit/6cd503db5bf801569b3e0adf19fbac4967db0aaa))
* **25-01:** add ES2020 target to tsconfig and complete supply chain drift check ([4e6bbd2](https://github.com/RyRy79261/intake-tracker/commit/4e6bbd24bffaf2229d2e681012c7f601b9398186))
* **25-01:** regenerate benchmark baselines with clean repo paths ([9abeac6](https://github.com/RyRy79261/intake-tracker/commit/9abeac60b4257dfac022cc217e4129c526cf281e))
* **26:** revise plans based on checker feedback ([1edcbcc](https://github.com/RyRy79261/intake-tracker/commit/1edcbcccc54f115f411db509133c0083f67c7319))
* **ci:** bound ajv override to 6.x to prevent ESLint crash ([921d51e](https://github.com/RyRy79261/intake-tracker/commit/921d51e3edf9a74f4a9eaa76fa23f006a991dfb6))
* **ci:** bump Node to 22 and fix DST-sensitive timezone test ([c9e37df](https://github.com/RyRy79261/intake-tracker/commit/c9e37df37b5afff9629d00811566dd191068cc21))
* **ci:** correct Privy secret name in e2e workflow ([2378675](https://github.com/RyRy79261/intake-tracker/commit/2378675e3a3f56d32422401dffc8b98cbe13d437))
* **ci:** resolve ajv conflict, coverage baseline, and E2E selectors ([b73cd74](https://github.com/RyRy79261/intake-tracker/commit/b73cd744dc9151618be1f31d8c0c26898f9ef456))
* **ci:** restore NEXT_PUBLIC_PRIVY_APP_ID secret name ([8de3696](https://github.com/RyRy79261/intake-tracker/commit/8de36967a11c6f5fa63eb6acd3b79ecc3d15c29b))
* **ci:** revert secret name to PRIVY_APP_ID ([2f19f20](https://github.com/RyRy79261/intake-tracker/commit/2f19f20b7d83f1eb8f60bb14458b62dac2290d2d))
* **ci:** simplify coverage job and fix E2E tab panel selector ([4c2ef16](https://github.com/RyRy79261/intake-tracker/commit/4c2ef16751036b687692bba9b7c14eaef13ac175))
* **ci:** use eslint directly, fix coverage checkout, exact E2E matchers ([9e5ee53](https://github.com/RyRy79261/intake-tracker/commit/9e5ee5378d39a65535d6d5f20e4a3aec7c7ea6ce))
* **e2e:** add Origin header to Privy auth request ([3dd947c](https://github.com/RyRy79261/intake-tracker/commit/3dd947cdce28c7df6fb4cb01dca113862fe4577e))
* **e2e:** add Origin header to Privy authenticate endpoint ([45401a5](https://github.com/RyRy79261/intake-tracker/commit/45401a517835934dad3dec7add0ad5c8c8388e8c))
* **e2e:** add Origin header to Privy SDK for CI auth ([a2c2ca9](https://github.com/RyRy79261/intake-tracker/commit/a2c2ca9140e64b8bd6465793cea642b1a6b8babf))
* **e2e:** align medication wizard tests with current UI ([1bb80ee](https://github.com/RyRy79261/intake-tracker/commit/1bb80eea60b39d6e517333cef0979da3f8872888))
* **e2e:** bypass Privy modal with server-side token injection ([6b5bf67](https://github.com/RyRy79261/intake-tracker/commit/6b5bf67e3d57f034d5669b23ac3b8141ea1b5227))
* **e2e:** inject full Privy token set for CI auth ([fe48aa4](https://github.com/RyRy79261/intake-tracker/commit/fe48aa4b334d4641d7c2219bcae11a7397926415))
* **e2e:** remove Privy auth from e2e tests, skip auth in CI ([ca55425](https://github.com/RyRy79261/intake-tracker/commit/ca55425c9b57ad2ff1cac6a1a8cbc13eff20cc57))
* **e2e:** scope Log Entry button to active tab panel ([966818c](https://github.com/RyRy79261/intake-tracker/commit/966818c32176bbb64d8c069d3e60fa362bab2fa5))
* **e2e:** set full Privy token set in localStorage for auth setup ([91a9b49](https://github.com/RyRy79261/intake-tracker/commit/91a9b49d0bcb5413913daf3177fcd3824bf0ae1d))
* **e2e:** skip dialog visibility check, wait for inputs directly ([5c3c1fa](https://github.com/RyRy79261/intake-tracker/commit/5c3c1fa72f84ba3b71fb551e1d4519b611ca5ab3))
* **e2e:** use @privy-io/node SDK instead of raw fetch ([fdc464d](https://github.com/RyRy79261/intake-tracker/commit/fdc464da9342f604c1256cd5e1881917c9c50b2c))
* **e2e:** use actual Privy login flow instead of token injection ([8054fe6](https://github.com/RyRy79261/intake-tracker/commit/8054fe6fa8f5b6b3f1e516dcf85d446de70f66c0))
* **e2e:** use data-state=active selector for tabpanel in history tests ([36bc2c0](https://github.com/RyRy79261/intake-tracker/commit/36bc2c0fc04bfac9987c2d353d994de61ea0e631))
* **e2e:** use production domain as Origin for Privy SDK auth ([4c56a84](https://github.com/RyRy79261/intake-tracker/commit/4c56a84e7506a4be1bcd9307ee55d1a0a29fc532))
* **lint:** remove eslint-disable comments for non-existent @typescript-eslint/no-explicit-any rule ([668a6ce](https://github.com/RyRy79261/intake-tracker/commit/668a6ce242b7691d6acd4a9e8117694c89e7b2b9))
* **quick-260330-131:** remove all LOCAL_AGENT_MODE references from source code ([4a5e468](https://github.com/RyRy79261/intake-tracker/commit/4a5e46865913c0a6392e5c337b446f06b3ce7bc0))
* remove hover zoom, "I ate" button, and change alcohol to % ABV ([66781c9](https://github.com/RyRy79261/intake-tracker/commit/66781c98777c1e2221184aabc87540d000c50bd2))
* resolve code review issues — orphaned dose logs and silent wizard failure ([1e7043e](https://github.com/RyRy79261/intake-tracker/commit/1e7043e7830a86e92e2942b4b10fab4e74a68de2))
* resolve milestone audit items — analytics prerender, test fixtures, DST tests, CLAUDE.md ([b75f702](https://github.com/RyRy79261/intake-tracker/commit/b75f7021b0d6b28fbc68023b76e06b5057959235))
* restore correct vitest.config.ts after merge conflict ([499ddc0](https://github.com/RyRy79261/intake-tracker/commit/499ddc0404e4d74b6fa71444834b1c31e35bd49b))
* skip bundle-security test without build artifacts, use relative benchmark paths ([8ecaaee](https://github.com/RyRy79261/intake-tracker/commit/8ecaaeea81493014da6d29d27f9618fb1faa4848))
* **tests:** add non-null assertions for TypeScript strict mode ([b72a311](https://github.com/RyRy79261/intake-tracker/commit/b72a3110e2a520d7ad2caa654ab23de1fea4e0a9))
* **titration:** add doseLogs to updateTitrationPlan transaction scope ([deed59e](https://github.com/RyRy79261/intake-tracker/commit/deed59ec1d9e4b5e19fcb4b7acab31c3be0ce0fe))
* update AI model, reorder detail sections, fix weight default ([157bb4f](https://github.com/RyRy79261/intake-tracker/commit/157bb4ff85070751676a8b6c036b8cd55e0e29d9))


### Performance Improvements

* **ci:** cache Playwright Chromium binary between CI runs ([2f3664f](https://github.com/RyRy79261/intake-tracker/commit/2f3664f08b5818eb21a4b453f9d1d851f44331ab))
