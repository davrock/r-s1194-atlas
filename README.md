# R-S1194 Global Phylogeny, Diversification & Ancient DNA Atlas

**Live Interactive Atlas:** https://davrock.github.io/r-s1194-atlas/  
**1-Page Publication Poster:** [PNG (3200×2240)](./poster/R-S1194-Global-Atlas-2026-12.png) · [Vector PDF](./poster/R-S1194-Global-Atlas-2026-12.pdf) · [Print View](https://davrock.github.io/r-s1194-atlas/poster.html)

An open, aggregate, **GDPR-clean** companion for the **FTDNA R1b-S1194 & Subclades** community summarizing **2,610 global Big Y testers** across **349 SNP clades** (`Discover v2026.11.29`, 100% complete depths 0–10) alongside anonymized R-S1194 project coverage summaries (`464` strict R-S1194 kits, `316` Big Y).

Built strictly to **complement — not duplicate — FTDNA Discover**:

1. **Lineage-Through-Time (LTT) Expansion & Bottlenecks:** Aggregates TMRCAs across all 349 R-S1194 clades simultaneously with a smoothing toggle (**Full 68% CI** vs. **Light 100-yr Pulses** vs. **Raw Point TMRCAs**), revealing the Wave 1 Early Bronze Age radiation (`~2000 BCE`), the Late Bronze Age bottleneck (`1400–900 BCE`), the **Roman Climate Optimum surge** (`200–100 BCE`), the `300 CE` dip, the Migration/Early Medieval crest (`500–800 CE`), and the `1300 CE` dip.
2. **European Ancient DNA Atlas & BAM-Verified Errata:** Vector European map plotting all `29` geocoded verified R-S1194 ancient genomes colored **strictly by SNP clade** (zero arbitrary geographic groupings), interactive `2000 BCE → 1650 CE` timeline slider, separate listing of the `11` newest 2026 placements awaiting published coordinates, and a dedicated **BAM-Verified Errata** section crediting **Dirk Struve & Adrian Ballard** for excluding `NEO735` (`DF100- / R-U106+`).
3. **Global Normalized Prevalence & Project Coverage Gap:** Adjusts country counts by FTDNA testing denominators — revealing the North Sea / Rhine–Alpine corridor (**Netherlands 1.58%, Belgium 1.29%, Denmark 1.08%, Switzerland 0.80%, Germany 0.66%, US 0.55%, UK 0.51%, France 0.48%**) — and pinpoints where the **~2,294 unrecruited global Big Y testers** sit (`R-S15363` at 9.3% coverage; `R-BY755` at 9.1%).
4. **Big Y Upgrade Helper (Optional Local STR Lab):** Emphasizes that SNPs always define phylogeny, provides a 100%-client-side Y-37 self-check calculator (nothing uploaded), summarizes aggregate holding-bucket upgrade priorities, and explains palindromic AZFc copy-number duplications across 3 unrelated SNP branches (`0.6%` of 464 in-clade kits) without publishing any member kit numbers or surnames.

## Local Development & Reproducibility

```bash
npm install
npm run build
python3 scripts/verify_atlas_data.py
```

### Privacy & EU GDPR Compliance

- **Zero member PII published:** `public/data/s1194-atlas.json` contains **only aggregate clade statistics, anonymous modal profiles, and ancient archaeological samples** — zero member kit numbers, zero living-person surnames, zero emails.
- `scripts/verify_atlas_data.py` enforces automated integrity and zero-PII checks prior to deployment.
