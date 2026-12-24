export interface AtlasMeta {
  generated_at_utc: string;
  discover_tree_version: string;
  discover_clades_loaded: number;
  discover_max_complete_depth: number;
  global_bigy_testers: number;
  global_known_origin_testers: number;
  project_total_ydna_kits: number;
  project_in_s1194_kits: number;
  project_bigy_kits: number;
  project_holding_kits: number;
  project_excluded_kits: number;
  ancient_total: number;
  ancient_geocoded: number;
  ancient_pending_coords: number;
}

export interface LttSeries {
  key: string;
  label: string;
  color: string;
  clade_count: number;
  raw_per_century: number[];
  ci_smoothed_per_century: number[];
  light_smoothed_per_century: number[];
  ci_rate_per_100: (number | null)[];
  light_rate_per_100: (number | null)[];
  raw_rate_per_100: (number | null)[];
  cumulative_clades: number[];
}

export interface PhyloNode {
  clade: string;
  parent: string | null;
  depth: number;
  major_clade: string;
  color: string;
  formed_mean: number | null;
  tmrca_mean: number | null;
  bottleneck_yrs: number | null;
  variants_count: number;
  testers: number;
  child_count: number;
  discover_url: string;
}

export interface ConvergenceCell {
  row_clade: string;
  row_label: string;
  col_clade: string;
  col_label: string;
  gd: number;
  compared: number;
  shared_snp: string;
  shared_tmrca: number | null;
}

export interface AncientSample {
  code: string;
  name: string;
  haplogroup: string;
  major_clade: string;
  major_clade_label: string;
  color: string;
  year_mean: number | null;
  year_upper: number | null;
  year_lower: number | null;
  country: string | null;
  region?: string | null;
  site: string | null;
  culture: string | null;
  lat: number | null;
  lon: number | null;
  uncertain_placement: boolean;
  discover_url: string;
  ancestors: string[];
  pub?: string;
  doi?: string;
  mtdna?: string;
  date_method?: string;
  c14_date?: string;
  cov?: number;
  akbari_prelim?: string;
  akbari_tier?: string;
  akbari_url?: string;
}

export interface ErrataEntry {
  code: string;
  name: string;
  reported_date: string;
  paper_citation: string;
  erroneous_call: string;
  verified_status: string;
  credited_to: string;
}

export interface CountryStat {
  country: string;
  count: number;
  share_of_known_pct: number;
  ftdna_denominator: number | null;
  prevalence_pct: number | null;
  prevalence_ci95_low: number | null;
  prevalence_ci95_high: number | null;
  pop_millions: number | null;
  tests_per_million: number | null;
  est_living_men: number | null;
  est_living_men_low: number | null;
  est_living_men_high: number | null;
  is_diaspora: boolean;
  enrichment_vs_s1194: number | null;
}

export interface MajorClade {
  clade: string;
  parent: string | null;
  depth: number;
  bucket: string;
  color: string;
  tmrca_mean: number | null;
  tmrca_oldest: number | null;
  tmrca_youngest: number | null;
  global_bigy_testers: number;
  global_known_origin: number;
  project_all_kits: number;
  project_bigy_kits: number;
  missing_bigy_estimate: number;
  project_coverage_pct: number;
  discover_url: string;
  countries: CountryStat[];
}

export interface PalindromeFlag {
  marker: string;
  observed_copies: number;
  expected_copies: number;
  value: string;
}

export interface CladeModal {
  clade: string;
  label: string;
  color: string;
  n_bigy_kits: number;
  modal_y37: Record<string, string>;
}

export interface HoldingSummaryRow {
  clade: string;
  label: string;
  color: string;
  total_kits: number;
  tight_gd4_kits: number;
  median_gd_adj: number | null;
}

export interface PalindromeBranchSummary {
  haplogroup: string;
  test_level: string;
  loci_count: number;
  copy_profile: string;
}

export interface LookupClade {
  clade: string;
  parent: string | null;
  tmrca_mean: number | null;
  testers: number;
  major_clade: string;
  ancestors: string[];
}

export interface AtlasData {
  meta: AtlasMeta;
  ltt: {
    bins: number[];
    series: Record<string, LttSeries>;
    detected_peaks: { year: number; smoothed_splits: number; raw_splits: number }[];
    clades_plotted: number;
  };
  phylogeny: {
    nodes: PhyloNode[];
    starbursts: PhyloNode[];
    bottlenecks: PhyloNode[];
  };
  ancient: {
    geocoded: AncientSample[];
    pending_coords: AncientSample[];
    errata: ErrataEntry[];
    buckets: { key: string; label: string; color: string }[];
  };
  major_clades: MajorClade[];
  str_triage: {
    y37_markers: string[];
    clade_modals: CladeModal[];
    convergence_matrix: ConvergenceCell[];
    holding_scored_total: number;
    holding_summary: HoldingSummaryRow[];
    palindrome_summary: {
      total_kits_scanned: number;
      triple_locus_count: number;
      branches: PalindromeBranchSummary[];
    };
    demo_example: {
      label: string;
      haplogroup: string;
      y37: Record<string, string>;
    };
    total_y37_plus_kits: number;
  };
  lookup: {
    clades: LookupClade[];
  };
}
