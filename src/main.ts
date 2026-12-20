import type { AncientSample, AtlasData, LookupClade, MajorClade } from './types';
import { fmtYear, initLttModule } from './charts/ltt';
import { initPhyloExplorerModule } from './charts/phyloExplorer';
import { initAncientMapModule } from './charts/ancientMap';
import { initGlobalGapModule } from './charts/globalGap';
import { initStrTriageModule } from './charts/strTriage';
import {
  mountCiteButton,
  readUrlState,
  syncUrlState,
  wireKeyboardShortcuts,
  wireShareButton,
} from './utils/atlasTools';
import { initThemeToggle, resolveSnpAlias, yfullUrl } from './utils/editorialAtlas';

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

function toRootFirst(ancestors: string[]): string[] {
  if (ancestors.length > 1 && ancestors[ancestors.length - 1] === 'R-S1194') {
    return [...ancestors].reverse();
  }
  return [...ancestors];
}

function findNearestAncient(ancestors: string[], data: AtlasData): { sharedSnp: string; samples: AncientSample[] } {
  const allAnc = [...data.ancient.geocoded, ...data.ancient.pending_coords];
  const ancSet = new Set(ancestors);
  let bestDepth = -1;
  let bestSnp = 'R-S1194';
  const scored: { sample: AncientSample; shared: string; depth: number }[] = [];

  for (const s of allAnc) {
    const chain = toRootFirst(s.ancestors);
    let deepestIdx = -1;
    let deepestSnp = 'R-S1194';
    for (let i = 0; i < chain.length; i++) {
      if (ancSet.has(chain[i])) {
        deepestIdx = i;
        deepestSnp = chain[i];
      }
    }
    if (deepestIdx >= 0) {
      scored.push({ sample: s, shared: deepestSnp, depth: deepestIdx });
      if (deepestIdx > bestDepth) {
        bestDepth = deepestIdx;
        bestSnp = deepestSnp;
      }
    }
  }

  const topSamples = scored
    .filter((x) => x.depth === bestDepth)
    .map((x) => x.sample)
    .sort((a, b) => (a.year_mean ?? 9999) - (b.year_mean ?? 9999))
    .slice(0, 4);

  return { sharedSnp: bestSnp, samples: topSamples };
}

function hydrateLookup(
  data: AtlasData,
  actions: {
    jumpPhyloClade: (cladeKey: string) => void;
    jumpGlobalClade: (cladeKey: string) => void;
    jumpAncientClade: (bucketKey: string | null, sampleCode?: string) => void;
  },
) {
  const input = document.getElementById('atlas-lookup-input') as HTMLInputElement | null;
  const resultsEl = document.getElementById('atlas-lookup-results');
  if (!input || !resultsEl) return;

  const cladeMap = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));

  let currentMatches: LookupClade[] = [];
  let activeIdx = 0;
  let lastAliasNote: string | null = null;

  function findDeepestFeatured(ancestors: string[]): MajorClade {
    const chain = toRootFirst(ancestors);
    for (let i = chain.length - 1; i >= 0; i--) {
      const f = cladeMap.get(chain[i]);
      if (f && f.global_bigy_testers >= 5) return f;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const f = cladeMap.get(chain[i]);
      if (f) return f;
    }
    return cladeMap.get('R-S1194')!;
  }

  function renderSelected() {
    if (currentMatches.length === 0) {
      resultsEl!.innerHTML = '<p class="muted" style="margin:0;">No matching R-S1194 SNP found. Try a subclade like <code>R-FGC71677</code>, <code>R-BY755</code>, <code>R-A8472</code>, or <code>R-S11899</code>.</p>';
      return;
    }

    const picksHtml =
      currentMatches.length > 1
        ? `<div class="lookup-picks">${currentMatches
            .map(
              (c, i) =>
                `<button type="button" class="lookup-pick-btn ${i === activeIdx ? 'active' : ''}" data-pick="${i}">${c.clade} (${c.testers})</button>`,
            )
            .join('')}</div>`
        : '';

    const c = currentMatches[activeIdx];
    const orderedPath = toRootFirst(c.ancestors);
    const featured = findDeepestFeatured(orderedPath);
    const nearest = findNearestAncient(orderedPath, data);
    const ancList = nearest.samples
      .map((s) => `<strong>${s.name}</strong> (${fmtYear(s.year_mean)}, ${s.country || 'coords pending'})`)
      .join(' · ');

    const aliasBadge = lastAliasNote
      ? `<span class="badge-neutral" style="margin-left:0.35rem;">Alias: ${lastAliasNote}</span>`
      : '';
    const cardHtml = `
      <div class="lookup-card">
        <div class="card-head-row" style="margin:0;">
          <div>
            <strong>Lineage Path · <code>${c.clade}</code></strong>${aliasBadge}
            <span class="muted">TMRCA ${fmtYear(c.tmrca_mean)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:0.45rem;">
            <span class="badge-neutral">${c.testers.toLocaleString()} global Big Y (${((c.testers / data.meta.global_bigy_testers) * 100).toFixed(1)}% of R-S1194)</span>
            <button type="button" class="btn-subtle" id="lookup-close-btn" style="padding:0.15rem 0.5rem;">&times;</button>
          </div>
        </div>
        <div class="lookup-path"><strong>Paternal Journey:</strong> A-PR2921 &rsaquo; R-M343 &rsaquo; R-L151 &rsaquo; ${orderedPath.join(' &rsaquo; ')}</div>
        <div class="lookup-metrics">
          <span><strong>Coverage Benchmark (${featured.clade}):</strong> ${featured.project_bigy_kits}/${featured.global_bigy_testers} in project (${featured.project_coverage_pct.toFixed(1)}%, ${featured.missing_bigy_estimate.toLocaleString()} unrecruited)</span>
        </div>
        <div class="small-note" style="margin:0;">
          <strong>Closest Ancient DNA Cousins</strong> (sharing <code>${nearest.sharedSnp}</code>): ${ancList || '—'}
        </div>
        <div class="lookup-actions">
          <button type="button" class="btn-primary" data-act="phylo" data-val="${c.clade}">Zoom on Branch Wheel &rarr;</button>
          <button type="button" class="btn-secondary" data-act="global" data-val="${featured.clade}">See ${featured.clade} Countries &rarr;</button>
          <button type="button" class="btn-secondary" data-act="ancient" data-val="${c.major_clade}" data-sample="${nearest.samples[0]?.code || ''}">Ancient Cousins on Map &rarr;</button>
          <a class="btn-subtle" href="${yfullUrl(c.clade)}" target="_blank" rel="noopener">YFull YTree &nearr;</a>
          <a class="btn-subtle" href="https://discover.familytreedna.com/y-dna/${c.clade}/story" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
          <a class="btn-subtle" href="https://davrock.github.io/r1b-macro-atlas/?clade=R-S1194">Macro R1b (Tier 2) &nearr;</a>
        </div>
      </div>
    `;

    resultsEl!.innerHTML = picksHtml + cardHtml;
    document.getElementById('lookup-close-btn')?.addEventListener('click', () => {
      resultsEl!.hidden = true;
      input!.value = '';
    });

    resultsEl!.querySelectorAll<HTMLButtonElement>('.lookup-pick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeIdx = Number(btn.dataset.pick);
        renderSelected();
      });
    });

    resultsEl!.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        const val = btn.dataset.val || '';
        if (act === 'phylo') actions.jumpPhyloClade(val);
        else if (act === 'global') actions.jumpGlobalClade(val);
        else if (act === 'ancient') actions.jumpAncientClade(val, btn.dataset.sample || undefined);
      });
    });
  }

  function runSearch(rawQ: string) {
    const q = rawQ.trim();
    if (!q) {
      resultsEl!.hidden = true;
      currentMatches = [];
      lastAliasNote = null;
      return;
    }
    const resolved = resolveSnpAlias(q);
    lastAliasNote = resolved.aliasUsed && resolved.canonical ? `${resolved.aliasUsed} → ${resolved.canonical}` : null;
    const effective = (resolved.canonical || q).toLowerCase();
    const ql = effective;
    const normClade = ql.startsWith('r-') ? ql : `r-${ql}`;

    const matches: LookupClade[] = [];

    for (const c of data.lookup.clades) {
      if (c.clade.toLowerCase() === ql || c.clade.toLowerCase() === normClade) {
        matches.push(c);
      }
    }
    for (const c of data.lookup.clades) {
      if (matches.length >= 6) break;
      if ((c.clade.toLowerCase().includes(ql) || c.clade.toLowerCase().includes(normClade)) && !matches.some((m) => m.clade === c.clade)) {
        matches.push(c);
      }
    }

    currentMatches = matches;
    activeIdx = 0;
    resultsEl!.hidden = false;
    renderSelected();
  }

  input.addEventListener('input', () => runSearch(input.value));
  document.querySelectorAll<HTMLButtonElement>('.example-chip[data-try]').forEach((btn) => {
    btn.addEventListener('click', () => {
      input.value = btn.dataset.try || '';
      runSearch(input.value);
    });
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
        <span>R-CTS4528 / DF100 — ${cts.global_bigy_testers.toLocaleString()} testers</span>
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

  const hashToIdx: Record<string, number> = {
    '#ltt': 0,
    '#phylo': 1,
    '#ancient': 2,
    '#global': 3,
    '#str': 4,
  };
  const idxToHash = ['#ltt', '#phylo', '#ancient', '#global', '#str'];

  function activate(index: number, focus = false, updateHash = true) {
    const safeIdx = ((index % tabs.length) + tabs.length) % tabs.length;
    tabs.forEach((tab, i) => {
      const selected = i === safeIdx;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
    });
    if (focus) tabs[safeIdx].focus();
    if (updateHash && !window.location.search && window.location.hash !== idxToHash[safeIdx]) {
      history.replaceState(null, '', idxToHash[safeIdx]);
    }
    onPanelShown(panels[safeIdx].id);
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => activate(i, false, true));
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

  const initial = hashToIdx[window.location.hash] ?? 0;
  activate(initial, false, false);
  return { activate };
}

async function boot() {
  initThemeToggle();
  const res = await fetch('./data/s1194-atlas.json');
  if (!res.ok) throw new Error(`Failed to load atlas data: HTTP ${res.status}`);
  const data = (await res.json()) as AtlasData;

  hydrateSummary(data);
  const { showTip, showTipAtEl, hideTip } = createTooltip();
  hydrateKpiTips(showTip, showTipAtEl, hideTip);

  initLttModule(data, showTip, hideTip);
  const phyloApi = initPhyloExplorerModule(data, showTip, hideTip);
  const ancientApi = initAncientMapModule(data, showTip, hideTip);
  const globalApi = initGlobalGapModule(data, showTip, hideTip);
  const strApi = initStrTriageModule(data, showTip, hideTip);

  const initialUrl = readUrlState();
  let activeTabName = initialUrl.tab || 'ltt';
  let activeClade: string | null = initialUrl.clade;
  const panelToTab: Record<string, string> = {
    'panel-ltt': 'ltt',
    'panel-phylo': 'phylo',
    'panel-ancient': 'ancient',
    'panel-global': 'global',
    'panel-str': 'str',
  };
  const tabToIdx: Record<string, number> = { ltt: 0, phylo: 1, ancient: 2, global: 3, geo: 3, str: 4 };

  const tabCtrl = initTabs((panelId) => {
    hideTip();
    activeTabName = panelToTab[panelId] || 'ltt';
    syncUrlState(activeTabName, activeClade);
    if (panelId === 'panel-phylo') {
      requestAnimationFrame(() => phyloApi.render());
    } else if (panelId === 'panel-global') {
      requestAnimationFrame(() => globalApi.render());
    } else if (panelId === 'panel-ltt') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    } else if (panelId === 'panel-str') {
      requestAnimationFrame(() => strApi.renderConvergence());
    }
  });

  const jumpGlobalClade = (cladeKey: string) => {
    activeClade = cladeKey;
    tabCtrl.activate(3, false, true);
    syncUrlState('global', cladeKey);
    requestAnimationFrame(() => {
      globalApi.selectClade(cladeKey);
      document.getElementById('geo-bar-chart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  hydrateOverview(data, jumpGlobalClade, (tabIdx) => tabCtrl.activate(tabIdx, false, true));

  hydrateLookup(data, {
    jumpPhyloClade: (cladeKey) => {
      activeClade = cladeKey;
      tabCtrl.activate(1, false, true);
      syncUrlState('phylo', cladeKey);
      requestAnimationFrame(() => {
        phyloApi.zoomToClade(cladeKey, cladeKey);
        document.getElementById('phylo-sunburst')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
    jumpGlobalClade,
    jumpAncientClade: (bucketKey, sampleCode) => {
      activeClade = bucketKey;
      tabCtrl.activate(2, false, true);
      syncUrlState('ancient', bucketKey);
      requestAnimationFrame(() => {
        ancientApi.filterByClade(bucketKey);
        if (sampleCode) ancientApi.selectSampleByCode(sampleCode);
        document.getElementById('anc-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
  });

  mountCiteButton(
    `R-S1194 Global Phylogeny, Diversification & Ancient DNA Atlas. Aggregate visualization of FTDNA Discover v${data.meta.discover_tree_version} (snapshot ${data.meta.generated_at_utc.slice(0, 10)}) alongside anonymized R-S1194 project summaries. https://davrock.github.io/r-s1194-atlas/`,
  );
  wireShareButton('share-view-btn', () => ({ tab: activeTabName, clade: activeClade }));
  wireKeyboardShortcuts();

  if (initialUrl.tab && initialUrl.tab in tabToIdx) {
    activeClade = initialUrl.clade;
    tabCtrl.activate(tabToIdx[initialUrl.tab], false, false);
    if (initialUrl.clade) {
      requestAnimationFrame(() => {
        if (initialUrl.tab === 'phylo') phyloApi.zoomToClade(initialUrl.clade!, initialUrl.clade!);
        else if (initialUrl.tab === 'global' || initialUrl.tab === 'geo') globalApi.selectClade(initialUrl.clade!);
        else if (initialUrl.tab === 'ancient') ancientApi.filterByClade(initialUrl.clade!);
      });
    }
  }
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
