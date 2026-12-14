# Submission checklist

**FMCW-Sim: An Open-Source Simulation and Benchmarking Framework for Doppler LiDAR and LiDAR-Inertial Odometry**

Use this working sheet with [the editor letter](COVER_LETTER.md), [availability and metadata](AVAILABILITY.md), [author declarations](DECLARATIONS.md) and [review questions](REVIEW.md). A tick below identifies a baseline deliverable already available for inspection. The checks on a newly frozen submission version remain separate.

## Existing public evidence

- [x] The [published score records](https://github.com/Hsief/FMCW-simulator/blob/b4c0692e64111a41e4591095cd61750981785635/docs/paper/long/scores.csv) retain all 18 long-route assignments. The [full lap](https://github.com/Hsief/FMCW-simulator/blob/b4c0692e64111a41e4591095cd61750981785635/docs/paper/long/lap.json) has its own denominator.
- [x] The [two recorded-ray protocols](../../docs/p0/README.md) identify the development and evaluation drives, fixed settings and replay commands.
- [x] The public [six-ray examples](../../docs/reliability/hand_check.py) and [aggregate checks](../../docs/examples/check_p0.py) can run without private data.
- [x] The [short odometry report](../../docs/OFFICIAL_LIO.md) records the upstream revision, matched inputs and evaluation conventions.

## Science and software freeze

- [ ] Verify that the [v1.0.0-rc.2 tag](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0-rc.2) matches the tested revision and that the [release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0-rc.2) includes a SHA-256 manifest for all downloads. Verify each anonymous download from a clean environment.
- [x] Check all assignments against the [long-route protocol](../../benchmarks/odometry/PROTOCOL.md). All 18 completed. Severe drift affected 10, including four FMCW-LIO tunnel runs and all six KISS-ICP runs. The extra geometry-only lap also exceeded the threshold.
- [ ] Include any infrastructure retries separately with original job identifiers. Verify that the study archive contains the full-rate records needed for an independent rescore.
- [ ] Verify linked code, raw aggregates, source hashes, figures and documentation at the submission revision. Repeat the six-ray and summary checks from the extracted supplement.
- [ ] Run native unit tests, independent reconstruction, sensor export, browser and external algorithm checks. Record environment, dependencies, logs and any omitted test.
- [ ] State which data are synthetic and which analyses use recorded covariates. Keep provider scans, per-return derived data and fitted banks outside public packages.
- [ ] Confirm [component terms and attribution](../../docs/paper/REDISTRIBUTION.md), especially the GLB packs and the final standalone browser archive.
- [ ] Archive the exact revision and results at a durable location if available. Verify any issued DOI against its landing page.

## Article and journal

- [ ] At submission, retrieve the current [SoftwareX Guide for Authors](https://www.sciencedirect.com/journal/softwarex/publish/guide-for-authors) and official Original Software Publication template. Record their dates or versions. Compare section structure, word-count scope, figures, code and software tables, citation style, file types and supplementary requirements.
- [ ] Confirm byline order, affiliations, support address and corresponding author. Obtain co-author approval of the full text, funding, declarations, CRediT and related-work disclosures.
- [ ] Complete the [AI disclosure](DECLARATIONS.md), methods and explanatory figure captions against actual tool records. Review the [current publisher policy](https://www.elsevier.com/about/policies-and-standards/generative-ai-policies-for-journals).
- [ ] Verify bibliographic author order, venue, publication year, page or article identifier and DOI against each source. Check original dataset and external software citations.
- [ ] Inspect every plot in monochrome and at final size. Retain original software screenshots, attribution, vector sources and plotting scripts.
- [ ] Compile the English article cleanly. Check the final PDF, text extraction, missing references, margins and figure placement. Cross-check the Chinese draft for numerical and sign consistency.
- [ ] Replace every author placeholder in the submitted files. Exclude internal review sheets and private correspondence. Check each code, data and supplement link after upload.
- [ ] Confirm the article is eligible for submission, funding for any publication charge and consent to the publication license. The corresponding author makes the final submission.
