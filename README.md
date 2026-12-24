# R-S1194 Global Phylogeny, Diversification & Ancient DNA Atlas

**Live Interactive Atlas:** https://davrock.github.io/r-s1194-atlas/  
**1-Page Publication Poster:** [PNG (3200×2240)](./poster/R-S1194-Global-Atlas-2026-12.png) · [Vector PDF](./poster/R-S1194-Global-Atlas-2026-12.pdf) · [Print View](https://davrock.github.io/r-s1194-atlas/poster.html)

An open, aggregate, **GDPR-clean** companion for the **FTDNA R1b-S1194 & Subclades** community summarizing **2,610 global Big Y testers** across **349 SNP clades** (`Discover v2026.11.29`, 100% complete depths 0–10) alongside anonymized R-S1194 project coverage summaries (`464` strict R-S1194 kits, `316` Big Y).

Built strictly to **complement — not duplicate — FTDNA Discover**:

1. **Lineage-Through-Time (LTT) & Per-Lineage Rate λ(t):** Aggregates TMRCAs across all 349 R-S1194 clades simultaneously with both a smoothing toggle (**Full 68% CI** vs. **Light 100-yr Pulses** vs. **Raw Point TMRCAs**) and a **Per-Lineage Branching Rate λ(t)** toggle (`splits / active lineages`), revealing the Wave 1 Early Bronze Age radiation (`~2000 BCE`), the 5× Late Bronze Age crash (`1400–900 BCE`), the **Roman Climate Optimum surge** (`200–100 BCE`), the `300 CE` dip, the Migration Period boom (`500 CE`), and the `1300 CE` dip.
2. **349-Clade Zoomable Phylogeny, Starbursts & Ghost Bottlenecks:** Interactive D3 Sunburst of all 349 clades sized proportionally by global Big Y testers (colorable by **Major Branch**, **TMRCA Era**, or **Bottleneck Length**), paired with a **Bottleneck Duration vs. Clade Size** scatter plot and ranked tables of top founder starbursts (such as `R-FGC69357` splitting into 7 surviving branches at `395 CE`) and multi-millennium sleeper bottlenecks (such as `R-FTA50002` surviving 4,379 years unbroken from `2729 BCE` to `1650 CE`).
3. **European Ancient DNA Atlas & BAM-Verified Errata:** Vector European map plotting all `29` geocoded verified R-S1194 ancient genomes colored **strictly by SNP clade** (zero arbitrary geographic groupings), interactive `2000 BCE → 1650 CE` timeline slider, separate listing of the `11` newest 2026 placements awaiting published coordinates, and a dedicated **BAM-Verified Errata** section crediting **Dirk Struve** for BAM-verifying and excluding `NEO735` (`DF100- / R-U106+`).
4. **Global Normalized Prevalence & Project Coverage Gap:** Adjusts country counts by FTDNA testing denominators — revealing the North Sea / Rhine–Alpine corridor (**Netherlands 1.58%, Belgium 1.29%, Denmark 1.08%, Switzerland 0.80%, Germany 0.66%, US 0.55%, UK 0.51%, France 0.48%**) — and pinpoints where the **~2,294 unrecruited global Big Y testers** sit (`R-S15363` at 9.3% coverage; `R-BY755` at 9.1%).
5. **Big Y Upgrade Helper & Anonymous 7×7 STR Convergence Matrix:** Visually demonstrates **STR convergence** across the 7 aggregate Big Y clade modals (e.g., `R-A8039` and `R-S15363` split ~2900 BCE yet sit just `GD = 5` apart on Y-37, half the distance between true siblings `R-S15363` and `R-FGC71677` at `GD = 10`), provides a 100%-client-side Y-37 self-check calculator, summarizes aggregate holding-bucket upgrade priorities, and explains palindromic AZFc copy-number duplications without publishing any member kit numbers or surnames.

## Local Development & Reproducibility

```bash
npm install
npm run build
python3 scripts/verify_atlas_data.py
```

## The four atlases

They share one search box, clade card and link format, so a branch carries over when you switch.

- **World:** https://davrock.github.io/ydna-world-atlas/
- **R1b:** https://davrock.github.io/r1b-macro-atlas/
- **Ireland:** https://davrock.github.io/ireland-ydna-atlas/
- **R-S1194:** https://davrock.github.io/r-s1194-atlas/

Link to any branch with `?clade=R-M222`, or to a tab with `?tab=ancient&clade=R-U106`.

## Shared code

`src/suite.css`, `src/utils/{suite,atlasTools,editorialAtlas,lineage}.ts`, `scripts/{split_data,clade_pages_core}.ts` and `tests/{lineage,clade_pages}.test.ts` are the same in all four repos. Edit them in `ydna-world-atlas`, then run `scripts/sync_suite.sh` there (`--check` reports differences). Run the unit tests with `npm test`.

`npm run build` also writes a rich static atlas page for every subclade in the dataset (**349** branches under `dist/clade/`), a branch-grouped directory with quick filtering, and `dist/sitemap.xml`.

### Privacy, Attribution & Non-Affiliation

- **Zero member PII published (EU GDPR-clean):** `public/data/s1194-atlas.json` contains **only aggregate clade statistics, anonymous modal profiles, and ancient archaeological samples** — zero member kit numbers, zero living-person surnames, zero emails.
- `scripts/verify_atlas_data.py` enforces automated integrity and zero-PII checks prior to deployment.
- **Non-Affiliation & Attribution:** Independent, non-commercial community visualization — not affiliated with, sponsored by, or endorsed by FamilyTreeDNA / Gene by Gene, Ltd. Aggregate haplotree metrics are credited to FamilyTreeDNA Discover; ancient DNA metadata originates from peer-reviewed academic publications. Any removal or modification request from FamilyTreeDNA will be honored immediately.

