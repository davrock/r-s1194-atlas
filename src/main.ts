import type { AtlasData, LookupClade, MajorClade } from './types';
import { initLttModule } from './charts/ltt';
import { initPhyloExplorerModule } from './charts/phyloExplorer';
import { initGlobalGapModule } from './charts/globalGap';
import { initStrTriageModule } from './charts/strTriage';
import {
  enableHistory,
  mountCiteButton,
  readUrlState,
  syncUrlState,
  wireKeyboardShortcuts,
  wireShareButton,
} from './utils/atlasTools';
import { initThemeToggle } from './utils/editorialAtlas';
import { findNearestBurials, orientRootFirst, type UniversalSearchCountry, type UrlState } from './utils/lineage';
import { initMrcaCalculator, type MrcaCompareController } from './utils/mrcaCompare';
import { downloadCsv, downloadJson, exportSvgWithCitation, mountResearchExportBar } from './utils/researchExport';
import { initCladeSearch, mountSuiteNav, setSuiteClade, type CladeCardModel, type CladeSearch } from './utils/suite';

function createTooltip() {
  const tip = document.getElementById('tooltip')!;
  function showTip(ev: MouseEvent, html: string) {
    tip.innerHTML = html;
    tip.hidden = false;
    const pad = 14;
    const rect = tip.getBoundingClientRect();
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = ev.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = ev.clientY - rect.height - pad;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }
  function showTipAtEl(el: HTMLElement, html: string) {
    tip.innerHTML = html;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    const x = Math.min(Math.max(8, r.left), window.innerWidth - tr.width - 10);
    const y = r.bottom + 8 + tr.height < window.innerHeight ? r.bottom + 8 : Math.max(8, r.top - tr.height - 8);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }
  function hideTip() {
    tip.hidden = true;
  }
  return { showTip, showTipAtEl, hideTip };
}

function hydrateSummary(data: AtlasData) {
  const { meta } = data;
  const set = (id: string, text: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  const covPct = ((meta.project_bigy_kits / Math.max(1, meta.global_bigy_testers)) * 100).toFixed(1);
  const missing = meta.global_bigy_testers - meta.project_bigy_kits;
  const knownPct = Math.round((meta.global_known_origin_testers / Math.max(1, meta.global_bigy_testers)) * 100);
  const blankOrigin = meta.global_bigy_testers - meta.global_known_origin_testers;

  set('hdr-global-testers', meta.global_bigy_testers.toLocaleString());
  set('hdr-tree-ver', `v${meta.discover_tree_version}`);
  set('ov-total', meta.global_bigy_testers.toLocaleString());

  set('kpi-global', meta.global_bigy_testers.toLocaleString());
  set(
    'kpi-global-sub',
    `${meta.global_known_origin_testers.toLocaleString()} (${knownPct}%) listed a country · ${blankOrigin.toLocaleString()} blank`,
  );
  set('kpi-cov', `${covPct}%`);
  set('kpi-cov-sub', `${meta.project_bigy_kits} of ${meta.global_bigy_testers.toLocaleString()} (~1 in 8) · ${missing.toLocaleString()} missing`);
  set('kpi-clades', String(meta.discover_clades_loaded));
  set('kpi-ancient', String(meta.ancient_total));
  set('kpi-ancient-sub', `${meta.ancient_geocoded} mapped · ${meta.ancient_pending_coords} awaiting coords`);

  const rootClade = data.major_clades.find((c) => c.clade === 'R-S1194');
  const topCountry = rootClade?.countries
    .filter((c) => c.prevalence_pct !== null && c.count >= 5)
    .sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0))[0];
  if (topCountry) {
    set('kpi-hotspot', topCountry.country);
    set('kpi-hotspot-sub', `${topCountry.prevalence_pct!.toFixed(2)}% of Dutch testers (~3× UK/US)`);
  }

  set('ftr-ver', `v${meta.discover_tree_version}`);
  set('ftr-date', meta.generated_at_utc.slice(0, 10));
}

function hydrateKpiTips(
  showTip: (ev: MouseEvent, html: string) => void,
  showTipAtEl: (el: HTMLElement, html: string) => void,
  hideTip: () => void,
) {
  document.querySelectorAll<HTMLElement>('.kpi-card.has-tip').forEach((card) => {
    const text = card.dataset.tip;
    if (!text) return;
    card.addEventListener('mousemove', (ev) => showTip(ev, text));
    card.addEventListener('mouseleave', hideTip);
    card.addEventListener('focus', () => showTipAtEl(card, text));
    card.addEventListener('blur', hideTip);
  });
}

function createLookup(
  data: AtlasData,
  burialsReady: () => boolean,
  actions: {
    jumpPhyloClade: (cladeKey: string) => void;
    jumpGlobalClade: (cladeKey: string) => void;
    jumpAncientClade: (bucketKey: string | null, sampleCode?: string) => void;
    jumpCompare: (cladeKey: string) => void;
  },
): CladeSearch {
  const major = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));
  const paths = new Map(data.lookup.clades.map((c) => [c.clade, orientRootFirst(c.ancestors, c.clade)]));
  const countryMap = new Map<string, { testers: number; topClade: string; topCount: number }>();
  for (const mc of data.major_clades) {
    for (const r of mc.countries) {
      if (r.count <= 0) continue;
      const cur = countryMap.get(r.country);
      if (!cur) {
        countryMap.set(r.country, { testers: r.count, topClade: mc.clade, topCount: r.count });
      } else {
        if (mc.clade === 'R-S1194' && r.count > cur.testers) cur.testers = r.count;
        if (mc.clade !== 'R-S1194' && r.count > cur.topCount) {
          cur.topCount = r.count;
          cur.topClade = mc.clade;
        }
      }
    }
  }
  const searchCountries: Array<UniversalSearchCountry & { topClade?: string }> = [...countryMap.entries()]
    .sort((a, b) => b[1].testers - a[1].testers)
    .map(([country, info]) => ({
      country,
      testers: info.testers,
      topClade: info.topClade,
    }));

  function featuredFor(path: string[]): MajorClade {
    for (let i = path.length - 1; i >= 0; i--) {
      const f = major.get(path[i]);
      if (f && f.global_bigy_testers >= 5) return f;
    }
    return major.get('R-S1194')!;
  }

  function model(c: LookupClade): CladeCardModel {
    const path = ['A-PR2921', 'R-M343', 'R-L151', ...orientRootFirst(c.ancestors, c.clade)];
    const featured = featuredFor(path);
    const nearest = burialsReady()
      ? findNearestBurials(path, [...data.ancient.geocoded, ...data.ancient.pending_coords], (k) => paths.get(k))
      : undefined;
    const rows = [...featured.countries]
      .filter((r) => r.count > 0 && r.prevalence_pct !== null)
      .sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0))
      .slice(0, 5)
      .map((r) => ({ country: r.country, pct: r.prevalence_pct ?? 0, count: r.count }));
    return {
      clade: c.clade,
      title: c.clade,
      formed: null,
      tmrca: c.tmrca_mean,
      testers: c.testers,
      testersLabel: 'Big Y testers (FTDNA)',
      extraStat: { value: `${((c.testers / data.meta.global_bigy_testers) * 100).toFixed(2)}%`, label: 'Share of R-S1194' },
      path,
      nearest,
      countries: { of: featured.clade, rows },
      actions: [
        { label: 'Show on the family tree', run: () => actions.jumpPhyloClade(c.clade) },
        { label: `Compare countries (${featured.clade})`, run: () => actions.jumpGlobalClade(featured.clade) },
        { label: 'Show burials on the map', run: () => actions.jumpAncientClade(c.major_clade, nearest?.samples[0]?.code) },
      ],
    };
  }

  return initCladeSearch({
    current: 's1194',
    clades: data.lookup.clades,
    testersOf: (c) => c.testers,
    model,
    scope: 'It covers only R-S1194 and the branches below it.',
    examples: ['R-S15363', 'R-BY755', 'R-A8472', 'R-CTS4528'],
    surprise: ['R-S15363', 'R-BY755', 'R-A8472', 'R-A8039', 'R-S6868', 'R-FGC71677', 'R-Y126578', 'R-S1211'],
    getBurials: () => [...data.ancient.geocoded, ...data.ancient.pending_coords],
    getCountries: () => searchCountries,
    onSelectBurial: (code) => actions.jumpAncientClade(null, code),
    onSelectCountry: (c) => {
      const topClade = (c as UniversalSearchCountry & { topClade?: string }).topClade || 'R-S1194';
      actions.jumpGlobalClade(topClade);
    },
    onCompare: (clade) => actions.jumpCompare(clade),
  });
}

function hydrateOverview(
  data: AtlasData,
  onJumpBranch: (cladeKey: string) => void,
  onJumpTab: (tabIdx: number) => void,
) {
  const total = data.meta.global_bigy_testers;
  const cladeMap = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));

  const cts = cladeMap.get('R-CTS4528');
  const a80 = cladeMap.get('R-A8039');
  const rootBar = document.getElementById('overview-root-bar');
  if (rootBar && cts && a80) {
    const ctsPct = (cts.global_bigy_testers / total) * 100;
    const a80Pct = (a80.global_bigy_testers / total) * 100;
    rootBar.innerHTML = `
      <button type="button" class="root-seg" data-clade="R-CTS4528" style="flex:1 1 auto;background:#1e3a8a;">
        <span>R-CTS4528 — ${cts.global_bigy_testers.toLocaleString()} testers</span>
        <span>${ctsPct.toFixed(1)}%</span>
      </button>
      <button type="button" class="root-seg" data-clade="R-A8039" style="flex:0 0 auto;min-width:175px;background:#6d28d9;" title="R-A8039: ${a80.global_bigy_testers} testers (${a80Pct.toFixed(1)}%)">
        <span>R-A8039 · ${a80.global_bigy_testers} (${a80Pct.toFixed(1)}%)</span>
      </button>
    `;
    rootBar.querySelectorAll<HTMLElement>('.root-seg').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.clade) onJumpBranch(btn.dataset.clade);
      });
    });
  }

  const grid = document.getElementById('overview-branches');
  const spotlightKeys = [
    'R-S14328',
    'R-A8469',
    'R-S1211',
    'R-S6868',
    'R-S15363',
    'R-BY755',
    'R-A8039',
    'R-A8472',
    'R-Y126578',
    'R-FGC71677',
  ];
  if (grid) {
    grid.innerHTML = spotlightKeys
      .map((k) => cladeMap.get(k))
      .filter((c): c is MajorClade => Boolean(c))
      .map((c) => {
        const share = (c.global_bigy_testers / total) * 100;
        return `
          <button type="button" class="branch-mini-card" data-clade="${c.clade}">
            <div class="branch-mini-top">
              <span><span class="legend-dot" style="background:${c.color};width:8px;height:8px;margin-right:4px;"></span>${c.clade}</span>
              <span>${share.toFixed(1)}%</span>
            </div>
            <div class="branch-mini-nums">
              <strong>${c.global_bigy_testers.toLocaleString()}</strong> global &middot; ${c.project_coverage_pct.toFixed(0)}% in project
            </div>
            <div class="branch-mini-bar">
              <div class="branch-mini-fill" style="width:${Math.max(4, share).toFixed(1)}%;background:${c.color};"></div>
            </div>
          </button>
        `;
      })
      .join('');

    grid.querySelectorAll<HTMLElement>('.branch-mini-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.clade) onJumpBranch(btn.dataset.clade);
      });
    });
  }

  document.querySelectorAll<HTMLElement>('.guide-card[data-jump-tab], .next-tab-btn[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.jumpTab);
      onJumpTab(idx);
      document.querySelector('.main-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  const glossPanel = document.getElementById('glossary-panel');
  const glossToggle = document.getElementById('glossary-toggle-btn');
  const glossClose = document.getElementById('glossary-close-btn');
  glossToggle?.addEventListener('click', () => {
    if (glossPanel) glossPanel.hidden = !glossPanel.hidden;
  });
  glossClose?.addEventListener('click', () => {
    if (glossPanel) glossPanel.hidden = true;
  });
}

function initTabs(onPanelShown: (panelId: string) => void) {
  const tablist = document.querySelector<HTMLElement>('[role="tablist"]');
  if (!tablist) return { activate: () => {} };
  const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = tabs.map((t) => document.getElementById(t.dataset.panel!)!);

  function activate(index: number, focus = false) {
    const safeIdx = ((index % tabs.length) + tabs.length) % tabs.length;
    tabs.forEach((tab, i) => {
      const selected = i === safeIdx;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
    });
    if (focus) tabs[safeIdx].focus();
    onPanelShown(panels[safeIdx].id);
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => activate(i));
    tab.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        activate(i + 1, true);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        activate(i - 1, true);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        activate(0, true);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        activate(tabs.length - 1, true);
      }
    });
  });

  return { activate };
}

type AncientModule = Awaited<ReturnType<typeof import('./charts/ancientMap').initAncientMapModule>>;

async function boot() {
  initThemeToggle();
  mountSuiteNav('s1194');
  const res = await fetch('./data/s1194-atlas.json');
  if (!res.ok) throw new Error(`Failed to load atlas data: HTTP ${res.status}`);
  const data = (await res.json()) as AtlasData;

  hydrateSummary(data);
  const { showTip, showTipAtEl, hideTip } = createTooltip();
  hydrateKpiTips(showTip, showTipAtEl, hideTip);

  initLttModule(data, showTip, hideTip);
  const jumpCompare = (clade: string) => {
    tabCtrl.activate(tabNames.indexOf('compare'));
    mrcaCtrl?.setPair(clade, '', true);
    document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const phyloApi = initPhyloExplorerModule(data, showTip, hideTip, jumpCompare);
  const globalApi = initGlobalGapModule(data, showTip, hideTip, jumpCompare);
  const strApi = initStrTriageModule(data, showTip, hideTip);
  let activeClade: string | null = null;
  let activeSample: string | null = null;
  let ancientPromise: Promise<AncientModule | null> | null = null;
  function loadAncientMap(): Promise<AncientModule | null> {
    if (ancientPromise) return ancientPromise;
    ancientPromise = Promise.all([import('./charts/ancientMap'), import('./utils/ancientInsights')])
      .then(async ([mod, insMod]) => {
        const m = await mod.initAncientMapModule(data, showTip, hideTip, (code) => {
          activeSample = code;
          syncUrlState('ancient', activeClade, { sample: code });
        });
        const allSamples = [...data.ancient.geocoded, ...data.ancient.pending_coords].map((s) => ({
          code: s.code,
          name: s.name,
          haplogroup: s.haplogroup,
          groupKey: s.major_clade,
          groupLabel: s.major_clade_label,
          color: s.color,
          year_mean: s.year_mean,
          country: s.country,
          site: s.site,
          culture: s.culture,
          mtdna: s.mtdna,
          lat: s.lat,
          lon: s.lon,
          ancestors: s.ancestors,
        }));
        insMod.mountAncientInsights({
          atlasId: 'r-s1194',
          samples: allSamples,
          availableClades: new Set(data.lookup.clades.map((c) => c.clade)),
          sliderId: 'anc-slider',
          onFocusSample: (code) => m.focusSample(code),
          onComparePair: (a, b) => {
            tabCtrl.activate(tabNames.indexOf('compare'));
            mrcaCtrl?.setPair(a, b, true);
            document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
          onCompareSingle: (a) => {
            tabCtrl.activate(tabNames.indexOf('compare'));
            mrcaCtrl?.setPair(a, '', true);
            document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
        });
        document.body.dataset.ancientReady = 'true';
        return m;
      })
      .catch((err) => {
        console.error(err);
        ancientPromise = null;
        const stage = document.getElementById('anc-map');
        if (stage) stage.textContent = 'The burial map could not be loaded. Please reload the page to try again.';
        return null;
      });
    return ancientPromise;
  }

  const tabNames = ['ltt', 'phylo', 'ancient', 'global', 'str', 'compare'];
  const lookupPaths = new Map(data.lookup.clades.map((c) => [c.clade, orientRootFirst(c.ancestors, c.clade)]));
  const phyloByClade = new Map(data.phylogeny.nodes.map((n) => [n.clade, n]));
  const majorByClade = new Map(data.major_clades.map((c) => [c.clade, c]));
  const featuredForPath = (path: string[]): MajorClade => {
    for (let i = path.length - 1; i >= 0; i--) {
      const f = majorByClade.get(path[i]);
      if (f && f.global_bigy_testers >= 5) return f;
    }
    return majorByClade.get('R-S1194')!;
  };

  let mrcaCtrl: MrcaCompareController | null = null;
  const tabCtrl = initTabs((panelId) => {
    hideTip();
    const tabName = panelId.replace('panel-', '');
    if (tabName !== 'ancient') activeSample = null;
    if (tabName === 'compare' && mrcaCtrl) {
      syncUrlState('compare', null, mrcaCtrl.getPair());
    } else if (tabName === 'ancient') {
      syncUrlState('ancient', activeClade, { sample: activeSample });
    } else {
      syncUrlState(tabName, activeClade);
    }
    setSuiteClade(activeClade, activeClade ? (lookupPaths.get(activeClade) ?? []) : []);
    if (panelId === 'panel-phylo') {
      requestAnimationFrame(() => phyloApi.render());
    } else if (panelId === 'panel-global') {
      requestAnimationFrame(() => globalApi.render());
    } else if (panelId === 'panel-ltt') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    } else if (panelId === 'panel-str') {
      requestAnimationFrame(() => strApi.renderConvergence());
    } else if (panelId === 'panel-ancient') {
      void loadAncientMap();
    }
  });

  const showClade = (tab: string, clade: string | null, sampleCode?: string) => {
    requestAnimationFrame(() => {
      if (tab === 'phylo' && clade) phyloApi.zoomToClade(clade, clade);
      else if (tab === 'global' && clade) globalApi.selectClade(clade);
      else if (tab === 'ancient') {
        void loadAncientMap().then((m) => {
          if (clade) m?.filterByClade(clade);
          if (sampleCode) m?.focusSample(sampleCode);
        });
      }
    });
  };
  const jump = (tab: string, clade: string | null, sampleCode?: string) => {
    activeClade = clade;
    activeSample = tab === 'ancient' ? sampleCode ?? null : null;
    tabCtrl.activate(tabNames.indexOf(tab));
    showClade(tab, clade, sampleCode);
    document.getElementById(`panel-${tab}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  mrcaCtrl = initMrcaCalculator({
    atlasId: 's1194',
    rootClade: 'R-S1194',
    testersLabel: 'Global Big Y testers',
    defaultA: 'R-CTS4528',
    defaultB: 'R-A8039',
    refYear: Number(data.meta.generated_at_utc.slice(0, 4)) || 2026,
    presets: [
      { a: 'R-CTS4528', b: 'R-A8039', label: 'R-CTS4528 + R-A8039' },
      { a: 'R-S15363', b: 'R-BY755', label: 'R-S15363 vs R-BY755' },
      { a: 'R-S14328', b: 'R-A8472', label: 'R-S14328 vs R-A8472' },
      { a: 'R-S1211', b: 'R-FGC71677', label: 'R-S1211 vs R-FGC71677' },
    ],
    getClades: () =>
      data.lookup.clades.map((c) => {
        const pn = phyloByClade.get(c.clade);
        const mc = majorByClade.get(c.clade);
        return {
          clade: c.clade,
          label: mc && mc.bucket && mc.bucket !== c.clade ? mc.bucket : undefined,
          testers: c.testers,
          tmrcaMean: c.tmrca_mean ?? pn?.tmrca_mean ?? null,
          formedMean: pn?.formed_mean ?? null,
          color: pn?.color || mc?.color,
          ancestors: c.ancestors,
          discoverUrl: pn?.discover_url,
        };
      }),
    getBurials: () => [...data.ancient.geocoded, ...data.ancient.pending_coords],
    getCountriesForPath: (path, clade) => {
      const f = featuredForPath(path);
      return {
        ofClade: f.clade,
        isInherited: f.clade !== clade,
        rows: f.countries.map((r) => ({
          country: r.country,
          count: r.count,
          prevalencePct: r.prevalence_pct,
          isDiaspora: r.is_diaspora,
        })),
      };
    },
    onOpenClade: (clade) => jump('phylo', clade),
    onOpenBurial: (code) => jump('ancient', null, code),
  });

  hydrateOverview(data, (k) => jump('global', k), (tabIdx) => tabCtrl.activate(tabIdx));
  const search = createLookup(data, () => true, {
    jumpPhyloClade: (k) => jump('phylo', k),
    jumpGlobalClade: (k) => jump('global', k),
    jumpAncientClade: (b, s) => jump('ancient', b, s),
    jumpCompare: (clade) => {
      tabCtrl.activate(tabNames.indexOf('compare'));
      mrcaCtrl?.setPair(clade, '', true);
      document.getElementById('panel-compare')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  });

  mountCiteButton(
    `R-S1194 Global Phylogeny, Diversification & Ancient DNA Atlas. Aggregate visualization of FTDNA Discover v${data.meta.discover_tree_version} (snapshot ${data.meta.generated_at_utc.slice(0, 10)}) alongside anonymized R-S1194 project summaries. https://davrock.github.io/r-s1194-atlas/`,
  );

  const snapDay = data.meta.generated_at_utc.slice(0, 10);
  const expCaption = `R-S1194 Global Atlas · FTDNA Discover v${data.meta.discover_tree_version} (${snapDay}) · https://davrock.github.io/r-s1194-atlas/ · Zero PII`;
  const provMeta = (scope: string) => ({
    atlas: 'r-s1194-atlas',
    discoverVersion: data.meta.discover_tree_version,
    snapshotDate: snapDay,
    url: 'https://davrock.github.io/r-s1194-atlas/',
    scope,
  });
  mountResearchExportBar(document.getElementById('ltt-chart'), 'export-bar-ltt', [
    { label: 'Download SVG', run: () => exportSvgWithCitation(document.querySelector('#ltt-chart svg'), 's1194-ltt-timeline', 'svg', expCaption) },
    { label: 'Download PNG', run: () => exportSvgWithCitation(document.querySelector('#ltt-chart svg'), 's1194-ltt-timeline', 'png', expCaption) },
    {
      label: 'Export LTT CSV',
      run: () => {
        const seriesList = Object.values(data.ltt.series);
        const rows = data.ltt.bins.flatMap((yr, i) =>
          seriesList.map((s) => [yr, s.key, s.label, s.raw_per_century[i] ?? 0, s.ci_smoothed_per_century[i] ?? 0, s.cumulative_clades[i] ?? 0]),
        );
        downloadCsv('s1194-ltt-series.csv', ['year', 'series_key', 'label', 'raw_splits', 'smoothed_68ci', 'cumulative_clades'], rows, 'Exported s1194-ltt-series.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('phylo-sunburst'), 'export-bar-phylo', [
    { label: 'Download SVG', run: () => exportSvgWithCitation(document.querySelector('#phylo-sunburst svg'), 's1194-phylogeny-sunburst', 'svg', expCaption) },
    { label: 'Download PNG', run: () => exportSvgWithCitation(document.querySelector('#phylo-sunburst svg'), 's1194-phylogeny-sunburst', 'png', expCaption) },
    {
      label: 'Export Clades CSV',
      run: () => {
        const rows = data.phylogeny.nodes.map((n) => [n.clade, n.parent ?? '', n.major_clade, n.depth, n.testers, n.formed_mean ?? '', n.tmrca_mean ?? '', n.bottleneck_yrs ?? '', n.variants_count, n.child_count]);
        downloadCsv('s1194-clades-aggregate.csv', ['clade', 'parent', 'major_clade', 'depth', 'bigy_testers', 'formed_mean', 'tmrca_mean', 'bottleneck_yrs', 'variants_count', 'child_count'], rows, 'Exported s1194-clades-aggregate.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('anc-map'), 'export-bar-ancient', [
    { label: 'Map SVG', run: () => exportSvgWithCitation(document.querySelector('#anc-map svg'), 's1194-ancient-dna-map', 'svg', expCaption) },
    { label: 'Map PNG', run: () => exportSvgWithCitation(document.querySelector('#anc-map svg'), 's1194-ancient-dna-map', 'png', expCaption) },
    {
      label: 'Export Ancient DNA CSV',
      run: () => {
        const all = [...data.ancient.geocoded, ...data.ancient.pending_coords];
        const rows = all.map((a) => [a.code, a.name, a.haplogroup, a.major_clade, a.year_mean ?? '', a.country ?? '', a.site ?? '', a.culture ?? '', a.lat ?? '', a.lon ?? '', a.mtdna ?? '', a.date_method ?? '', a.c14_date ?? '', a.cov ?? '', a.doi ?? '']);
        downloadCsv('s1194-ancient-dna.csv', ['code', 'name', 'haplogroup', 'major_clade', 'year_mean', 'country', 'site', 'culture', 'lat', 'lon', 'mtdna', 'date_method', 'c14_date', 'cov', 'doi'], rows, 'Exported s1194-ancient-dna.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('global-matrix-table'), 'export-bar-global', [
    {
      label: 'Export Countries CSV',
      run: () => {
        const rows = data.major_clades.flatMap((mc) =>
          mc.countries.map((r) => [mc.clade, r.country, r.count, r.ftdna_denominator ?? '', r.prevalence_pct ?? '', r.enrichment_vs_s1194 ?? '', r.est_living_men ?? '']),
        );
        downloadCsv('s1194-countries.csv', ['clade', 'country', 'count', 'denominator', 'prevalence_pct', 'enrichment_vs_s1194', 'est_living_men'], rows, 'Exported s1194-countries.csv');
      },
    },
    {
      label: 'Export Major Clades JSON',
      run: () => downloadJson('s1194-major-clades.json', provMeta('Aggregate R-S1194 major branches & project coverage'), data.major_clades, 'Exported s1194-major-clades.json'),
    },
  ]);
  wireShareButton('share-view-btn');
  wireKeyboardShortcuts();

  const applyUrl = (st: UrlState) => {
    const mapped = st.tab === 'geo' ? 'global' : st.tab;
    const tab = mapped || (st.a || st.b ? 'compare' : st.sample ? 'ancient' : null);
    const tabIdx = tab ? tabNames.indexOf(tab) : -1;
    if (tabIdx < 0 && st.clade) {
      // A link to a clade with no tab opens its card.
      search.open(st.clade, st.via);
      syncUrlState(null, st.clade);
      return;
    }
    search.close();
    if (tab === 'compare' && (st.a || st.b) && mrcaCtrl) {
      const cur = mrcaCtrl.getPair();
      mrcaCtrl.setPair(st.a || cur.a, st.b ?? '', false);
    }
    activeClade = st.clade;
    activeSample = tab === 'ancient' ? st.sample ?? null : null;
    tabCtrl.activate(Math.max(0, tabIdx));
    if (tabIdx >= 0 && (st.clade || st.sample)) showClade(tab!, st.clade, st.sample ?? undefined);
  };
  const initialUrl = readUrlState();
  if (initialUrl.tab || initialUrl.clade || initialUrl.a || initialUrl.b || initialUrl.sample) applyUrl(initialUrl);
  enableHistory(applyUrl);
  document.body.dataset.atlasReady = 'true';
}

boot().catch((err) => {
  console.error(err);
  const main = document.querySelector('main');
  if (main) {
    const card = document.createElement('div');
    card.className = 'card';
    const heading = document.createElement('h2');
    heading.textContent = 'Error loading R-S1194 Atlas dataset';
    const message = document.createElement('p');
    message.textContent = String(err);
    card.append(heading, message);
    main.replaceChildren(card);
  }
});
