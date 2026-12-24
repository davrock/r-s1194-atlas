/**
 * Generates static HTML pages (dist/clade/<CLADE>/index.html), shared CSS, branch-grouped directory,
 * and dist/sitemap.xml for every subclade in r-s1194-atlas.
 */
import { readFileSync } from 'node:fs';
import type { AtlasData, MajorClade, PhyloNode } from '../src/types.ts';
import {
  buildFullPaths,
  generateAtlasCladePages,
  type AtlasPageConfig,
  type CladeCountryRow,
  type CladePageModel,
} from './clade_pages_core.ts';

const SITE = 'https://davrock.github.io/r-s1194-atlas';
const data = JSON.parse(readFileSync('public/data/s1194-atlas.json', 'utf8')) as AtlasData;
const day = data.meta.generated_at_utc.slice(0, 10);

const config: AtlasPageConfig = {
  atlasId: 's1194',
  siteUrl: SITE,
  atlasTitle: 'R-S1194 Global Atlas',
  atlasShort: 'R-S1194',
  rootClade: 'R-S1194',
  discoverVersion: data.meta.discover_tree_version,
  generatedDate: day,
  totalTesters: data.meta.global_bigy_testers,
  totalTestersLabel: 'Global Big Y testers in R-S1194',
  primaryMetricLabel: 'Big Y testers',
  groupBy: 'majorClade',
  includePosterInSitemap: true,
  footerHtml:
    `Snapshot of FTDNA Discover v${data.meta.discover_tree_version} (${day}) alongside anonymized R-S1194 project summaries. ` +
    `Aggregate counts only — zero member kit numbers, zero surnames, zero personal records (EU GDPR-clean). ` +
    `Independent project, not affiliated with FamilyTreeDNA / Gene by Gene, Ltd.`,
};

const phyloByClade = new Map<string, PhyloNode>(data.phylogeny.nodes.map((n) => [n.clade, n]));
const majorByClade = new Map<string, MajorClade>(data.major_clades.map((m) => [m.clade, m]));
const starburstSet = new Set(data.phylogeny.starbursts.map((n) => n.clade));
const bottleneckSet = new Set(data.phylogeny.bottlenecks.map((n) => n.clade));
const fullPaths = buildFullPaths(data.lookup.clades, 'R-S1194');

function featuredFor(path: string[]): MajorClade {
  for (let i = path.length - 1; i >= 0; i--) {
    const f = majorByClade.get(path[i]);
    if (f) return f;
  }
  return majorByClade.get('R-S1194')!;
}

const total = Math.max(1, data.meta.global_bigy_testers);
const models: CladePageModel[] = data.lookup.clades.map((c) => {
  const path = fullPaths.get(c.clade) ?? [c.clade];
  const node = phyloByClade.get(c.clade);
  const exactMajor = majorByClade.get(c.clade);
  const featured = featuredFor(path);
  const pct = (100 * c.testers) / total;
  const countries: CladeCountryRow[] = featured.countries.map((r) => ({
    country: r.country,
    count: r.count,
    prevalencePct: r.prevalence_pct,
    ciLow: r.prevalence_ci95_low,
    ciHigh: r.prevalence_ci95_high,
    shareOfKnownPct: r.share_of_known_pct,
    estLivingMen: r.est_living_men,
    enrichment: r.enrichment_vs_s1194,
    enrichmentLabel: 'vs. S1194 avg',
    isDiaspora: r.is_diaspora,
  }));

  const extraKpis: { value: string; label: string }[] = [];
  if (exactMajor) {
    extraKpis.push({
      value: `${exactMajor.project_bigy_kits}/${exactMajor.global_bigy_testers}`,
      label: `Project Big Y (${exactMajor.project_coverage_pct.toFixed(0)}%)`,
    });
  }

  return {
    clade: c.clade,
    parent: c.parent ?? node?.parent ?? null,
    title: c.clade,
    subtitle: exactMajor ? `Major R-S1194 branch (${exactMajor.bucket})` : `Within ${featured.clade}`,
    groupLabel: featured.clade,
    groupColor: node?.color || featured.color || '#1d4ed8',
    majorClade: featured.clade,
    majorCladeLabel: featured.bucket && featured.bucket !== featured.clade ? featured.bucket : featured.clade,
    isMajorClade: Boolean(exactMajor),
    isStarburst: starburstSet.has(c.clade),
    isBottleneck: bottleneckSet.has(c.clade),
    testers: c.testers,
    testersLabel: 'Global Big Y testers',
    shareStat: {
      value: `${pct >= 1 ? pct.toFixed(1) : pct >= 0.01 ? pct.toFixed(2) : '<0.01'}%`,
      label: 'Share of R-S1194',
    },
    formedMean: node?.formed_mean ?? null,
    tmrcaMean: c.tmrca_mean ?? node?.tmrca_mean ?? null,
    tmrcaOldest: exactMajor?.tmrca_oldest ?? null,
    tmrcaYoungest: exactMajor?.tmrca_youngest ?? null,
    bottleneckYrs: node?.bottleneck_yrs ?? null,
    variantsCount: node?.variants_count ?? null,
    childCount: node?.child_count ?? 0,
    depth: node?.depth,
    ancestors: path,
    countries: {
      ofClade: featured.clade,
      isInherited: !exactMajor,
      rows: countries,
    },
    extraKpis,
    projectCoveragePct: exactMajor ? exactMajor.project_coverage_pct : null,
    extraAction: {
      label: 'STR Triage',
      href: `../../?tab=str&clade=${encodeURIComponent(c.clade)}`,
    },
    discoverUrl: node?.discover_url || `https://discover.familytreedna.com/y-dna/${encodeURIComponent(c.clade)}/story`,
  };
});

generateAtlasCladePages({
  config,
  models,
  ancientSamples: [...data.ancient.geocoded, ...data.ancient.pending_coords],
  fullPaths,
});
