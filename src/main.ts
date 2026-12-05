import type { AncientSample, AtlasData, LookupClade, LookupKit, MajorClade } from './types';
import { fmtYear, initLttModule } from './charts/ltt';
import { initAncientMapModule } from './charts/ancientMap';
import { initGlobalGapModule } from './charts/globalGap';
import { initStrTriageModule } from './charts/strTriage';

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
    jumpGlobalClade: (cladeKey: string) => void;
    jumpAncientClade: (bucketKey: string | null, sampleCode?: string) => void;
    jumpHoldingKit: (kitId: string) => void;
    jumpPalindromeDemo: (kitId: string) => void;
  },
) {
  const input = document.getElementById('atlas-lookup-input') as HTMLInputElement | null;
  const resultsEl = document.getElementById('atlas-lookup-results');
  if (!input || !resultsEl) return;

  const cladeMap = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));
  const lookupCladeMap = new Map<string, LookupClade>(data.lookup.clades.map((c) => [c.clade, c]));

  type MatchItem = { type: 'kit'; item: LookupKit; label: string } | { type: 'clade'; item: LookupClade; label: string };

  let currentMatches: MatchItem[] = [];
  let activeIdx = 0;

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
      resultsEl!.innerHTML = '<p class="muted" style="margin:0;">No matching kit, surname, or R-S1194 SNP found. Try a kit number, surname, or clade like <code>R-FGC71677</code>, <code>R-BY755</code>, or <code>S11899</code>.</p>';
      return;
    }

    const picksHtml =
      currentMatches.length > 1
        ? `<div class="lookup-picks">${currentMatches
            .map(
              (m, i) =>
                `<button type="button" class="lookup-pick-btn ${i === activeIdx ? 'active' : ''}" data-pick="${i}">${m.label}</button>`,
            )
            .join('')}</div>`
        : '';

    const sel = currentMatches[activeIdx];
    let cardHtml = '';

    if (sel.type === 'kit') {
      const k = sel.item;
      const cladeInfo = lookupCladeMap.get(k.haplogroup);
      const orderedPath = toRootFirst(cladeInfo?.ancestors?.length ? cladeInfo.ancestors : k.ancestors);
      const featured = findDeepestFeatured(orderedPath);
      const nearest = findNearestAncient(orderedPath, data);
      const ancList = nearest.samples
        .map((s) => `<strong>${s.name}</strong> (${fmtYear(s.year_mean)}, ${s.country || 'coords pending'})`)
        .join(' · ');

      const statusBadge = k.is_holding
        ? '<span class="badge-warn">Holding Bucket (STR-only)</span>'
        : k.pal_count >= 3
          ? '<span class="badge-accent">AZFc 3-Locus Palindrome Kit</span>'
          : `<span class="badge-neutral">${k.test_level || 'Confirmed SNP'}</span>`;

      cardHtml = `
        <div class="lookup-card">
          <div class="card-head-row" style="margin:0;">
            <div>
              <strong>Kit <code>${k.kit}</code> — ${k.surname || 'Unknown'}</strong>
              <span class="muted">(${k.country || 'Origin unlisted'})</span>
              &rarr; <code>${k.haplogroup}</code>
            </div>
            ${statusBadge}
          </div>
          <div class="lookup-path"><strong>Subgroup / Path:</strong> ${cladeInfo ? orderedPath.join(' › ') : k.subgroup}</div>
          <div class="lookup-metrics">
            <span><strong>Nearest Major Branch:</strong> <code>${featured.clade}</code> (${featured.global_bigy_testers.toLocaleString()} global Big Y = ${((featured.global_bigy_testers / data.meta.global_bigy_testers) * 100).toFixed(1)}% of R-S1194 · ${featured.project_coverage_pct.toFixed(1)}% in project)</span>
            ${k.top_modal ? `<span><strong>Closest Big Y STR Modal:</strong> <code>${k.top_modal.label}</code> (Adj. GD ${k.top_modal.gd_adj}/${k.top_modal.compared})</span>` : ''}
          </div>
          <div class="small-note" style="margin:0;">
            <strong>Closest Ancient DNA Cousins</strong> (sharing <code>${nearest.sharedSnp}</code>): ${ancList || '—'}
          </div>
          <div class="lookup-actions">
            <button type="button" class="btn-secondary" data-act="global" data-val="${featured.clade}">Inspect ${featured.clade} Countries &rarr;</button>
            <button type="button" class="btn-secondary" data-act="ancient" data-val="${k.major_clade}" data-sample="${nearest.samples[0]?.code || ''}">View Ancient Cousins &rarr;</button>
            ${k.is_holding ? `<button type="button" class="btn-primary" data-act="holding" data-val="${k.kit}">Open in STR Triage Lab &rarr;</button>` : ''}
            ${k.pal_count >= 3 ? `<button type="button" class="btn-primary" data-act="pal" data-val="${k.kit}">Inspect AZFc Palindrome Impact &rarr;</button>` : ''}
          </div>
        </div>
      `;
    } else {
      const c = sel.item;
      const orderedPath = toRootFirst(c.ancestors);
      const featured = findDeepestFeatured(orderedPath);
      const nearest = findNearestAncient(orderedPath, data);
      const ancList = nearest.samples
        .map((s) => `<strong>${s.name}</strong> (${fmtYear(s.year_mean)}, ${s.country || 'coords pending'})`)
        .join(' · ');

      cardHtml = `
        <div class="lookup-card">
          <div class="card-head-row" style="margin:0;">
            <div>
              <strong>SNP Clade <code>${c.clade}</code></strong>
              <span class="muted">TMRCA ${fmtYear(c.tmrca_mean)}</span>
            </div>
            <span class="badge-neutral">${c.testers.toLocaleString()} global Big Y testers (${((c.testers / data.meta.global_bigy_testers) * 100).toFixed(1)}% of R-S1194)</span>
          </div>
          <div class="lookup-path"><strong>Full Path:</strong> ${orderedPath.join(' › ')}</div>
          <div class="lookup-metrics">
            <span><strong>Coverage Benchmark (${featured.clade}):</strong> ${featured.project_bigy_kits}/${featured.global_bigy_testers} in project (${featured.project_coverage_pct.toFixed(1)}%, ${featured.missing_bigy_estimate.toLocaleString()} unrecruited)</span>
          </div>
          <div class="small-note" style="margin:0;">
            <strong>Closest Ancient DNA Cousins</strong> (sharing <code>${nearest.sharedSnp}</code>): ${ancList || '—'}
          </div>
          <div class="lookup-actions">
            <button type="button" class="btn-primary" data-act="global" data-val="${featured.clade}">Inspect ${featured.clade} Countries &amp; Gap &rarr;</button>
            <button type="button" class="btn-secondary" data-act="ancient" data-val="${c.major_clade}" data-sample="${nearest.samples[0]?.code || ''}">View Ancient Cousins on Map &rarr;</button>
            <a class="btn-ghost" href="https://discover.familytreedna.com/y-dna/${c.clade}/story" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
          </div>
        </div>
      `;
    }

    resultsEl!.innerHTML = picksHtml + cardHtml;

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
        if (act === 'global') actions.jumpGlobalClade(val);
        else if (act === 'ancient') actions.jumpAncientClade(val, btn.dataset.sample || undefined);
        else if (act === 'holding') actions.jumpHoldingKit(val);
        else if (act === 'pal') actions.jumpPalindromeDemo(val);
      });
    });
  }

  function runSearch(rawQ: string) {
    const q = rawQ.trim();
    if (!q) {
      resultsEl!.hidden = true;
      currentMatches = [];
      return;
    }
    const ql = q.toLowerCase();
    const normClade = ql.startsWith('r-') ? ql : `r-${ql}`;

    const matches: MatchItem[] = [];

    // 1. Exact kit match first
    for (const k of data.lookup.kits) {
      if (k.kit.toLowerCase() === ql) {
        matches.push({ type: 'kit', item: k, label: `Kit ${k.kit} (${k.surname || '—'}, ${k.haplogroup})` });
      }
    }
    // 2. Exact clade match
    for (const c of data.lookup.clades) {
      if (c.clade.toLowerCase() === ql || c.clade.toLowerCase() === normClade) {
        matches.push({ type: 'clade', item: c, label: `Clade ${c.clade} (${c.testers})` });
      }
    }
    // 3. Partial clade matches
    for (const c of data.lookup.clades) {
      if (matches.length >= 6) break;
      if ((c.clade.toLowerCase().includes(ql) || c.clade.toLowerCase().includes(normClade)) && !matches.some((m) => m.type === 'clade' && m.item.clade === c.clade)) {
        matches.push({ type: 'clade', item: c, label: `Clade ${c.clade} (${c.testers})` });
      }
    }
    // 4. Partial kit / surname / haplogroup matches
    for (const k of data.lookup.kits) {
      if (matches.length >= 6) break;
      if (
        (k.kit.toLowerCase().includes(ql) ||
          k.surname.toLowerCase().includes(ql) ||
          k.haplogroup.toLowerCase().includes(ql)) &&
        !matches.some((m) => m.type === 'kit' && m.item.kit === k.kit)
      ) {
        matches.push({ type: 'kit', item: k, label: `Kit ${k.kit} (${k.surname || '—'}, ${k.haplogroup})` });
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

  document.querySelectorAll<HTMLElement>('.guide-card[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.jumpTab);
      onJumpTab(idx);
      document.querySelector('.main-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function initTabs(onPanelShown: (panelId: string) => void) {
  const tablist = document.querySelector<HTMLElement>('[role="tablist"]');
  if (!tablist) return { activate: () => {} };
  const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = tabs.map((t) => document.getElementById(t.dataset.panel!)!);

  const hashToIdx: Record<string, number> = {
    '#ltt': 0,
    '#ancient': 1,
    '#global': 2,
    '#str': 3,
  };
  const idxToHash = ['#ltt', '#ancient', '#global', '#str'];

  function activate(index: number, focus = false, updateHash = true) {
    const safeIdx = ((index % tabs.length) + tabs.length) % tabs.length;
    tabs.forEach((tab, i) => {
      const selected = i === safeIdx;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
    });
    if (focus) tabs[safeIdx].focus();
    if (updateHash && window.location.hash !== idxToHash[safeIdx]) {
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
  const res = await fetch('./data/s1194-atlas.json');
  if (!res.ok) throw new Error(`Failed to load atlas data: HTTP ${res.status}`);
  const data = (await res.json()) as AtlasData;

  hydrateSummary(data);
  const { showTip, showTipAtEl, hideTip } = createTooltip();
  hydrateKpiTips(showTip, showTipAtEl, hideTip);

  initLttModule(data, showTip, hideTip);
  const ancientApi = initAncientMapModule(data, showTip, hideTip);
  const globalApi = initGlobalGapModule(data, showTip, hideTip);
  const strApi = initStrTriageModule(data);

  const tabCtrl = initTabs((panelId) => {
    hideTip();
    if (panelId === 'panel-global') {
      requestAnimationFrame(() => globalApi.render());
    } else if (panelId === 'panel-ltt') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  });

  const jumpGlobalClade = (cladeKey: string) => {
    tabCtrl.activate(2, false, true);
    requestAnimationFrame(() => {
      globalApi.selectClade(cladeKey);
      document.getElementById('geo-bar-chart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  hydrateOverview(data, jumpGlobalClade, (tabIdx) => tabCtrl.activate(tabIdx, false, true));

  hydrateLookup(data, {
    jumpGlobalClade,
    jumpAncientClade: (bucketKey, sampleCode) => {
      tabCtrl.activate(1, false, true);
      requestAnimationFrame(() => {
        ancientApi.filterByClade(bucketKey);
        if (sampleCode) ancientApi.selectSampleByCode(sampleCode);
        document.getElementById('anc-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
    jumpHoldingKit: (kitId) => {
      tabCtrl.activate(3, false, true);
      requestAnimationFrame(() => {
        strApi.inspectHoldingKit(kitId);
        document.getElementById('str-kit-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
    jumpPalindromeDemo: (kitId) => {
      tabCtrl.activate(3, false, true);
      requestAnimationFrame(() => {
        strApi.openPalindromeDemo(kitId);
        document.getElementById('str-paste-output')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
  });
}

boot().catch((err) => {
  console.error(err);
  const main = document.querySelector('main');
  if (main) {
    main.innerHTML = `<div class="card"><h2>Error loading R-S1194 Atlas dataset</h2><p>${String(err)}</p></div>`;
  }
});
