# R-S1194 Global Phylogeny, Diversification & Ancient DNA Atlas

**Live Interactive Atlas:** https://davrock.github.io/r-s1194-atlas/  
**1-Page Publication Poster:** [PNG (3200×2240)](./poster/R-S1194-Global-Atlas-2026-12.png) · [Vector PDF](./poster/R-S1194-Global-Atlas-2026-12.pdf) · [Print View](https://davrock.github.io/r-s1194-atlas/poster.html)

An open, data-driven companion for the **FTDNA R1b-S1194 & Subclades** community that joins all **2,610 global Big Y testers** on the FTDNA Public Haplotree (`Discover v2026.11.29`, 349 clades, 100% complete depths 0–10) against the live public R-S1194 Group Project overview (`464` strict R-S1194 kits, `316` Big Y).

Built strictly to **complement — not duplicate — FTDNA Discover**:

1. **Lineage-Through-Time (LTT) Expansion & Bottlenecks:** Aggregates TMRCAs and 68% confidence intervals across all 349 R-S1194 clades simultaneously, highlighting the Wave 1 Early Bronze Age radiation (`~2000 BCE`), the Late Bronze Age bottleneck (`1400–900 BCE`), the Wave 2 Iron Age → Migration Period crest (`700–800 CE`), and the `1300 CE` Late Medieval dip.
2. **European Ancient DNA Atlas & BAM-Verified Errata:** Vector European map plotting all `29` geocoded verified R-S1194 ancient genomes colored **strictly by SNP clade** (zero arbitrary geographic groupings), interactive `2000 BCE → 1650 CE` timeline slider, separate transparent listing of the `11` newest 2026 placements awaiting published coordinates, and a dedicated **BAM-Verified Errata** section crediting **Dirk Struve & Adrian Ballard** for excluding `NEO735` (`DF100- / R-U106+`).
3. **Global Normalized Prevalence & Project Coverage Gap:** Divides raw country counts by FTDNA Discover's published country testing denominators — revealing the true North Sea / Rhine–Alpine epicenter (**Netherlands 1.58%, Belgium 1.29%, Denmark 1.08%, Switzerland 0.80%, Germany 0.66%, US 0.55%, UK 0.51%, France 0.48%**) — and pinpoints where the **2,294 unrecruited global Big Y testers** sit (`R-S15363` at 9.3% coverage; `R-BY755` at 9.1%).
4. **STR Palindrome & Holding-Bucket Triage Lab:** Clearly separates SNP phylogeny from STR triage, documenting the **3 independent AZFc b2/b4 triple-locus palindromic duplications** (`0.6%` of 464 live R-S1194 kits: `IN155661` Rockett, `483864` St. Clair, `908684` Shaffer) and scoring `131` un-upgraded holding-bucket STR kits (`≥25` Y-37 markers) against `7` placed Big Y clade modals (palindrome-adjusted vs. raw GD).

## Local Development & Reproducibility

```bash
npm install
npm run build
python3 scripts/verify_atlas_data.py
```

### Data Provenance & Privacy

- Only publicly visible FTDNA Discover haplogroup summary statistics and publicly visible R-S1194 Y-DNA project overview columns are compiled into `public/data/s1194-atlas.json`.
- Zero private match lists, emails, living-person details, or private research notes are included; `scripts/verify_atlas_data.py` enforces integrity and privacy checks prior to deployment.
