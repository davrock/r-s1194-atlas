import type { AtlasData } from './types';
import { initLttModule } from './charts/ltt';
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
  function hideTip() {
    tip.hidden = true;
  }
  return { showTip, hideTip };
}

function hydrateSummary(data: AtlasData) {
  const { meta } = data;
  const set = (id: string, text: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  const covPct = ((meta.project_bigy_kits / Math.max(1, meta.global_bigy_testers)) * 100).toFixed(1);
  const missing = meta.global_bigy_testers - meta.project_bigy_kits;

  set('hdr-global-testers', meta.global_bigy_testers.toLocaleString());
  set('hdr-tree-ver', `v${meta.discover_tree_version}`);
  set('kpi-global', meta.global_bigy_testers.toLocaleString());
  set('kpi-global-sub', `${meta.global_known_origin_testers.toLocaleString()} with known country`);
  set('kpi-cov', `${covPct}%`);
  set('kpi-cov-sub', `${meta.project_bigy_kits} in project · ${missing.toLocaleString()} missing`);
  set('kpi-clades', String(meta.discover_clades_loaded));
  set('kpi-ancient', String(meta.ancient_total));
  set('kpi-ancient-sub', `${meta.ancient_geocoded} geocoded · ${meta.ancient_pending_coords} pending`);

  // #1 Normalized hotspot from live R-S1194 root
  const rootClade = data.major_clades.find((c) => c.clade === 'R-S1194');
  const topCountry = rootClade?.countries
    .filter((c) => c.prevalence_pct !== null && c.count >= 5)
    .sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0))[0];
  if (topCountry) {
    set('kpi-hotspot', topCountry.country);
    set('kpi-hotspot-sub', `${topCountry.prevalence_pct!.toFixed(2)}% of FTDNA testers`);
  }

  set('ftr-ver', `v${meta.discover_tree_version}`);
  set('ftr-date', meta.generated_at_utc.slice(0, 10));
}

function initTabs(onPanelShown: (panelId: string) => void) {
  const tablist = document.querySelector<HTMLElement>('[role="tablist"]');
  if (!tablist) return;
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
}

async function boot() {
  const res = await fetch('./data/s1194-atlas.json');
  if (!res.ok) throw new Error(`Failed to load atlas data: HTTP ${res.status}`);
  const data = (await res.json()) as AtlasData;

  hydrateSummary(data);
  const { showTip, hideTip } = createTooltip();

  initLttModule(data, showTip, hideTip);
  initAncientMapModule(data, showTip, hideTip);
  const globalApi = initGlobalGapModule(data, showTip, hideTip);
  initStrTriageModule(data);

  initTabs((panelId) => {
    hideTip();
    if (panelId === 'panel-global') {
      requestAnimationFrame(() => globalApi.render());
    } else if (panelId === 'panel-ltt') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  });
}

boot().catch((err) => {
  console.error(err);
  const main = document.querySelector('main');
  if (main) {
    main.innerHTML = `<div class="card"><h2>Error loading R-S1194 Atlas dataset</h2><p>${String(err)}</p></div>`;
  }
});
