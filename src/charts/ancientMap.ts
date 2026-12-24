import * as d3 from 'd3';
import { feature } from 'topojson-client';
import countriesUrl from 'world-atlas/countries-50m.json?url';

let cachedCountriesAtlas: Promise<unknown> | null = null;
function loadCountriesAtlas(): Promise<unknown> {
  if (!cachedCountriesAtlas) {
    cachedCountriesAtlas = fetch(countriesUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load map geometry: HTTP ${res.status}`);
        return res.json();
      })
      .catch((err) => {
        cachedCountriesAtlas = null;
        throw err;
      });
  }
  return cachedCountriesAtlas;
}
import type { AncientSample, AtlasData } from '../types';
import { fmtYear } from './ltt';
import { copyText } from '../utils/atlasTools';
import { getAncientCitation, ISO_NUM_TO_COUNTRY, normalizeCountryKey } from '../utils/editorialAtlas';
import { esc } from '../utils/suite';

type S1194View = 'europe' | 'atlantic';

export async function initAncientMapModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
  onSelectSample?: (code: string | null) => void,
) {
  const countriesAtlas = await loadCountriesAtlas();
  const sliderEl = document.getElementById('anc-slider') as HTMLInputElement;
  const yearLabelEl = document.getElementById('anc-year-label')!;
  const countLabelEl = document.getElementById('anc-count-label')!;
  const playBtn = document.getElementById('anc-play-btn') as HTMLButtonElement;
  const uncToggle = document.getElementById('anc-show-uncertain') as HTMLInputElement;
  const legendEl = document.getElementById('anc-legend')!;
  const detailEl = document.getElementById('anc-detail')!;
  const errataEl = document.getElementById('anc-errata')!;

  document.getElementById('anc-geo-count')!.textContent = String(data.ancient.geocoded.length);
  document.getElementById('anc-pend-count')!.textContent = String(data.ancient.pending_coords.length);

  const bucketCounts = new Map<string, number>();
  for (const a of data.ancient.geocoded) {
    bucketCounts.set(a.major_clade, (bucketCounts.get(a.major_clade) || 0) + 1);
  }
  let selectedBucket: string | null = null;
  let currentView: S1194View | null = 'europe';
  let currentK = 1;
  let highlightedCode: string | null = null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const world = feature(countriesAtlas as any, (countriesAtlas as any).objects.countries) as any;

  // Phones get a smaller canvas so dots and labels stay readable instead of shrinking with the map.
  const phone = window.innerWidth <= 720;
  const W = phone ? 440 : 760;
  const H = phone ? 380 : 460;
  const projection = d3
    .geoMercator()
    .center([6.5, 52.8])
    .scale(920)
    .translate([W / 2, H / 2]);
  const path = d3.geoPath(projection);

  const coordCounts = new Map<string, number>();
  const jittered = data.ancient.geocoded.map((a) => {
    const key = `${a.lat!.toFixed(2)},${a.lon!.toFixed(2)}`;
    const idx = coordCounts.get(key) || 0;
    coordCounts.set(key, idx + 1);
    const angle = idx * 2.399963229728653;
    const radius = idx === 0 ? 0 : Math.min(0.28, 0.12 * Math.sqrt(idx));
    const plotLat = a.lat! + Math.sin(angle) * radius * 0.68;
    const plotLon = a.lon! + Math.cos(angle) * radius;
    const pt = projection([plotLon, plotLat]) || [-999, -999];
    return { ...a, plotLat, plotLon, px: pt[0], py: pt[1] };
  });

  function setActiveViewButtons(view: S1194View | null) {
    currentView = view;
    document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((b) => {
      b.classList.toggle('active', view !== null && b.dataset.mapView === view);
    });
  }

  function renderLegend() {
    const presentBuckets = data.ancient.buckets.filter((b) => bucketCounts.has(b.key));
    legendEl.innerHTML = [
      `<button type="button" class="legend-btn ${selectedBucket === null ? 'active' : ''}" data-bucket="__ALL__">All SNP clades (${data.ancient.geocoded.length})</button>`,
      ...presentBuckets.map(
        (b) =>
          `<button type="button" class="legend-btn ${selectedBucket === b.key ? 'active' : ''}" data-bucket="${b.key}"><span class="legend-dot" style="background:${b.color}"></span>${b.label} (${bucketCounts.get(b.key)})</button>`,
      ),
    ].join('');

    legendEl.querySelectorAll<HTMLButtonElement>('.legend-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.bucket!;
        selectedBucket = key === '__ALL__' || selectedBucket === key ? null : key;
        renderLegend();
        updateMap();
      });
    });
  }
  renderLegend();

  errataEl.innerHTML = data.ancient.errata
    .map(
      (e) => `
      <div class="errata-item">
        <strong><code>${e.code}</code> — ${e.name}</strong> (${e.reported_date}, <em>${e.paper_citation}</em>)<br/>
        <span>${e.erroneous_call}.</span><br/>
        <strong>Status:</strong> ${e.verified_status}.<br/>
        <span class="muted">Verified by: ${e.credited_to}</span>
      </div>`,
    )
    .join('');

  const pendBody = document.querySelector('#anc-pend-table tbody')!;
  pendBody.innerHTML = data.ancient.pending_coords
    .map(
      (a) => `
      <tr data-code="${esc(a.code)}" style="cursor:pointer;">
        <td><code>${esc(a.code)}</code>${a.mtdna ? `<br/><code class="muted" style="font-size:0.72rem;white-space:nowrap;" title="Preliminary mtDNA">mt ${esc(a.mtdna)}</code>` : ''}</td>
        <td>${fmtYear(a.year_mean)}</td>
        <td><a href="${esc(a.discover_url)}" target="_blank" rel="noopener"><code>${esc(a.haplogroup)}</code></a></td>
        <td><span class="clade-tag"><span class="legend-dot" style="background:${esc(a.color)}"></span>${esc(a.major_clade)}</span></td>
        <td title="${esc(a.akbari_prelim || '')}">${esc(a.region || '—')}${a.akbari_tier ? `<br/><span class="muted" style="font-size:0.72rem;white-space:nowrap;">${esc(a.akbari_tier.replace(/\s*\([^)]*\)/g, '').trim())}</span>` : ''}</td>
        <td>${a.uncertain_placement ? 'Basal / uncertain' : 'Confirmed SNP'}</td>
      </tr>`,
    )
    .join('');

  const byCodeLower = new Map(jittered.map((a) => [a.code.toLowerCase(), a]));
  const allByCodeLower = new Map<string, AncientSample>([
    ...jittered,
    ...data.ancient.pending_coords,
  ].map((a) => [a.code.toLowerCase(), a]));

  function showDetail(a: AncientSample) {
    highlightedCode = a.code;
    const range =
      a.year_upper !== null && a.year_lower !== null
        ? `${fmtYear(a.year_upper)} – ${fmtYear(a.year_lower)}`
        : fmtYear(a.year_mean);
    const cit = getAncientCitation(a);
    const mtHtml = a.mtdna
      ? `<dt>Maternal mtDNA</dt><dd><span class="badge-neutral" style="background:#f3e8ff;color:#6b21a8;border-color:#d8b4fe;font-family:var(--font-mono);font-weight:700;">${esc(a.mtdna)}</span></dd>`
      : '';
    const dateBadge =
      a.date_method === 'Direct 14C'
        ? `<span class="badge-neutral" style="background:#dcfce7;color:#166534;border-color:#86efac;">Direct ¹⁴C</span>`
        : a.date_method === 'Context'
          ? `<span class="badge-neutral">Context date</span>`
          : '';
    const covHtml = a.cov !== undefined ? ` <span class="badge-neutral">${a.cov}&times; cov</span>` : '';
    const c14Row = a.c14_date
      ? `<dt>Radiocarbon Lab</dt><dd><code style="font-size:0.76rem;">${esc(a.c14_date)}</code></dd>`
      : '';
    const akbariRow = a.akbari_prelim
      ? `<dt>Akbari 2026 (Prelim.)</dt><dd>${esc(a.akbari_prelim)}<br/><span class="badge-neutral">${esc(a.akbari_tier || 'Preliminary')}</span> <a href="${esc(a.akbari_url || 'https://casperhub.dev/Akbari2026/')}" target="_blank" rel="noopener">CasperHub Akbari 2026 &nearr;</a></dd>`
      : '';
    const coordsHtml =
      a.lat !== null && a.lon !== null
        ? `<code>${a.lat.toFixed(3)}, ${a.lon.toFixed(3)}</code>`
        : '<span class="badge-neutral">Pending dig coordinates</span>';
    detailEl.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.35rem;">
        <h3 style="margin:0;">${esc(a.name)} <code>(${esc(a.code)})</code></h3>
        <button type="button" class="btn-secondary anc-copy-link" id="anc-copy-link-btn">Copy burial link</button>
      </div>
      <dl class="detail-kv">
        <dt>Terminal SNP</dt>
        <dd><span class="clade-tag"><span class="legend-dot" style="background:${esc(a.color)}"></span>${esc(a.haplogroup)}</span> ${a.uncertain_placement ? '<span class="badge-warn">uncertain/basal</span>' : '<span class="badge-neutral">confirmed</span>'}${covHtml}</dd>
        <dt>Major Clade</dt>
        <dd>${esc(a.major_clade_label)}</dd>
        ${mtHtml}
        <dt>Date Range</dt>
        <dd><strong>${fmtYear(a.year_mean)}</strong> (${range}) ${dateBadge}</dd>
        ${c14Row}
        <dt>Site / Country</dt>
        <dd>${esc(a.site || a.region || '—')}, ${esc(a.country || '—')}</dd>
        <dt>Culture</dt>
        <dd>${esc(a.culture || '—')}</dd>
        <dt>Coordinates</dt>
        <dd>${coordsHtml}</dd>
        ${akbariRow}
        <dt>Academic Source</dt>
        <dd><a href="${esc(cit.doiUrl)}" target="_blank" rel="noopener">${esc(cit.citation)}</a> <span class="badge-neutral">${esc(cit.dataset)}</span></dd>
        <dt>Discover</dt>
        <dd><a href="${esc(a.discover_url)}" target="_blank" rel="noopener">View on FTDNA Discover &nearr;</a></dd>
      </dl>
    `;
    const copyBtn = detailEl.querySelector<HTMLButtonElement>('#anc-copy-link-btn');
    copyBtn?.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'ancient');
      url.searchParams.set('sample', a.code);
      void copyText(url.toString(), 'Copied burial link')
        .then(() => {
          copyBtn.textContent = 'Copied link';
          window.setTimeout(() => {
            copyBtn.textContent = 'Copy burial link';
          }, 1800);
        })
        .catch(() => {
          copyBtn.textContent = 'Copy failed';
        });
    });
    const codeLower = a.code.toLowerCase();
    geoBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      tr.classList.toggle('selected', (tr.dataset.code || '').toLowerCase() === codeLower);
    });
    pendBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      tr.classList.toggle('selected', (tr.dataset.code || '').toLowerCase() === codeLower);
    });
    applyZoomStyling();
  }

  const geoBody = document.querySelector('#anc-geo-table tbody')!;
  geoBody.innerHTML = data.ancient.geocoded
    .map(
      (a, idx) => `
      <tr class="clickable" data-idx="${idx}" data-code="${esc(a.code)}">
        <td><strong>${esc(a.name)}</strong><br/><code class="muted">${esc(a.code)}</code></td>
        <td>${fmtYear(a.year_mean)}</td>
        <td><span class="clade-tag"><span class="legend-dot" style="background:${esc(a.color)}"></span>${esc(a.haplogroup)}</span></td>
        <td>${esc(a.site || '—')}, ${esc(a.country || '')}</td>
        <td>${esc(a.culture || '—')}</td>
      </tr>`,
    )
    .join('');

  const mapEl = document.getElementById('anc-map')!;
  mapEl.innerHTML = '';
  const svg = d3
    .select(mapEl)
    .append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .style('width', '100%')
    .style('height', 'auto')
    .style('display', 'block')
    .style('cursor', 'grab');

  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8');
  const zoomRoot = svg.append('g');
  const landPaths = zoomRoot
    .append('g')
    .selectAll('path')
    .data(world.features)
    .join('path')
    .attr('d', path as unknown as string)
    .attr('fill', '#f8fafc')
    .attr('stroke', '#cbd5e1')
    .attr('stroke-width', 0.8);

  const pinsLayer = zoomRoot.append('g');
  const labelsLayer = zoomRoot.append('g').style('pointer-events', 'none');

  const zoomCtrl = document.createElement('div');
  zoomCtrl.className = 'map-zoom-controls';
  zoomCtrl.innerHTML = `
    <button type="button" class="map-zoom-btn" data-zoom="in" aria-label="Zoom in" title="Zoom in">+</button>
    <button type="button" class="map-zoom-btn" data-zoom="out" aria-label="Zoom out" title="Zoom out">&minus;</button>
    <button type="button" class="map-zoom-btn" data-zoom="reset" aria-label="Reset view" title="Reset view">&#8634;</button>
  `;
  mapEl.appendChild(zoomCtrl);

  const hintEl = document.createElement('div');
  hintEl.className = 'map-zoom-hint';
  mapEl.appendChild(hintEl);

  function updateHint() {
    const lbl = currentView === 'europe' ? 'North Sea & Europe' : currentView === 'atlantic' ? 'Full North Atlantic' : 'Custom zoom';
    hintEl.textContent = `${phone ? 'Two fingers to zoom and move' : 'Scroll to zoom · Drag to pan'} · ${lbl} (${currentK.toFixed(1)}×)`;
  }

  function applyZoomStyling() {
    landPaths.attr('stroke-width', 0.8 / currentK);
    pinsLayer
      .selectAll<SVGCircleElement, (typeof jittered)[number]>('circle')
      .attr('r', (d) => (highlightedCode === d.code ? 8.2 : 6.6) / Math.pow(currentK, 0.58))
      .attr('stroke-width', (d) => (highlightedCode === d.code ? 2.2 : d.uncertain_placement ? 1.4 : 1.1) / Math.pow(currentK, 0.65));
    labelsLayer.selectAll<SVGTextElement, unknown>('text').attr('font-size', 10 / Math.pow(currentK, 0.62)).attr('stroke-width', 2.8 / Math.pow(currentK, 0.62));
  }

  let currentTransform = d3.zoomIdentity;
  const zoom = d3
    .zoom<SVGSVGElement, unknown>()
    // One finger scrolls the page; two fingers (or the buttons) move the map.
    .filter((ev) => (ev.type.startsWith('touch') ? ev.touches.length > 1 : (!ev.ctrlKey || ev.type === 'wheel') && !ev.button))
    .scaleExtent([0.38, 8])
    .on('start', () => svg.style('cursor', 'grabbing'))
    .on('end', () => svg.style('cursor', 'grab'))
    .on('zoom', (ev) => {
      currentTransform = ev.transform;
      zoomRoot.attr('transform', ev.transform.toString());
      currentK = ev.transform.k;
      if (ev.sourceEvent) setActiveViewButtons(null);
      applyZoomStyling();
      updateHint();
    });

  svg.call(zoom);

  function zoomToRegion(view: S1194View, animate = true) {
    setActiveViewButtons(view);
    let target = d3.zoomIdentity;
    if (view === 'atlantic') {
      // Frame Greenland/Iceland all the way to Austria/Italy
      const corners = [projection([-54, 68]), projection([22, 43])].filter((p): p is [number, number] => p !== null);
      if (corners.length === 2) {
        const dx = Math.abs(corners[1][0] - corners[0][0]);
        const dy = Math.abs(corners[1][1] - corners[0][1]);
        const k = Math.max(0.4, Math.min(1.0, (W - 40) / dx, (H - 40) / dy));
        const cx = (corners[0][0] + corners[1][0]) / 2;
        const cy = (corners[0][1] + corners[1][1]) / 2;
        target = d3.zoomIdentity.translate(W / 2 - cx * k, H / 2 - cy * k).scale(k);
      }
    }
    if (animate) svg.transition().duration(450).call(zoom.transform, target);
    else svg.call(zoom.transform, target);
  }

  zoomCtrl.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.zoom;
      if (act === 'in') {
        setActiveViewButtons(null);
        svg.transition().duration(250).call(zoom.scaleBy, 1.5);
      } else if (act === 'out') {
        setActiveViewButtons(null);
        svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.5);
      } else {
        zoomToRegion('europe');
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((btn) => {
    btn.addEventListener('click', () => zoomToRegion(btn.dataset.mapView as S1194View));
  });

  const dateFilterEl = document.getElementById('anc-filter-date') as HTMLSelectElement | null;
  const covFilterEl = document.getElementById('anc-filter-cov') as HTMLSelectElement | null;
  const mtdnaFilterEl = document.getElementById('anc-filter-mtdna') as HTMLSelectElement | null;
  const resetFilterBtn = document.getElementById('anc-filter-reset') as HTMLButtonElement | null;
  let dateFilter = 'all';
  let covFilter = 'all';
  let mtdnaFilter = 'all';

  function matchesMtdna(mt: string | undefined, filter: string): boolean {
    if (filter === 'all') return true;
    const val = (mt || '').trim().toUpperCase();
    if (!val) return false;
    if (filter === 'IWX') return val.startsWith('I') || val.startsWith('W') || val.startsWith('X');
    if (filter === 'H') return val.startsWith('H') && !val.startsWith('HV');
    return val.startsWith(filter.toUpperCase());
  }

  function matchesResearchFilters(a: AncientSample): boolean {
    if (dateFilter === 'direct' && a.date_method !== 'Direct 14C') return false;
    if (dateFilter === 'context' && a.date_method !== 'Context') return false;
    if (covFilter !== 'all') {
      const minCov = Number(covFilter);
      if (a.cov === undefined || a.cov === null || a.cov < minCov) return false;
    }
    if (!matchesMtdna(a.mtdna, mtdnaFilter)) return false;
    return true;
  }

  function focusSample(sampleCode: string, pushUrl = false) {
    const key = sampleCode.trim().toLowerCase();
    const geoMatch = byCodeLower.get(key);
    const anyMatch = geoMatch || allByCodeLower.get(key);
    if (!anyMatch) return;
    if (selectedBucket !== null && anyMatch.major_clade !== selectedBucket) {
      selectedBucket = null;
      renderLegend();
    }
    if (anyMatch.uncertain_placement && !uncToggle.checked) {
      uncToggle.checked = true;
    }
    if (anyMatch.year_mean !== null && Number(sliderEl.value) < anyMatch.year_mean) {
      sliderEl.value = sliderEl.max;
    }
    if (!matchesResearchFilters(anyMatch)) {
      dateFilter = 'all';
      covFilter = 'all';
      mtdnaFilter = 'all';
      if (dateFilterEl) dateFilterEl.value = 'all';
      if (covFilterEl) covFilterEl.value = 'all';
      if (mtdnaFilterEl) mtdnaFilterEl.value = 'all';
    }
    updateMap();
    showDetail(anyMatch);
    if (geoMatch) {
      const targetK = Math.max(currentK, 1.8);
      setActiveViewButtons(null);
      svg
        .transition()
        .duration(420)
        .call(zoom.transform, d3.zoomIdentity.translate(W / 2 - geoMatch.px * targetK, H / 2 - geoMatch.py * targetK).scale(targetK));
    }
    if (pushUrl) onSelectSample?.(anyMatch.code);
  }

  geoBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
    tr.addEventListener('click', () => {
      const code = tr.dataset.code || '';
      if (code) focusSample(code, true);
    });
  });
  pendBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
    tr.addEventListener('click', (ev) => {
      if ((ev.target as HTMLElement).closest('a')) return;
      const code = tr.dataset.code || '';
      if (code) focusSample(code, true);
    });
  });

  const modernToggle = document.getElementById('anc-show-modern') as HTMLInputElement | null;

  function applyModernHotspotOverlay() {
    const enabled = !!modernToggle?.checked;
    if (!enabled) {
      landPaths.attr('fill', '#f8fafc').on('mousemove', null).on('mouseleave', null);
      return;
    }
    const targetCladeKey = selectedBucket || 'R-S1194';
    const mc = data.major_clades.find((c) => c.clade === targetCladeKey) || data.major_clades.find((c) => c.clade === 'R-S1194');
    const prevByNorm = new Map<string, { country: string; pct: number; count: number }>();
    let maxPct = 0.01;
    for (const c of mc?.countries || []) {
      if (c.prevalence_pct !== null && c.count >= 2) {
        const k = normalizeCountryKey(c.country);
        prevByNorm.set(k, { country: c.country, pct: c.prevalence_pct, count: c.count });
        if (c.prevalence_pct > maxPct) maxPct = c.prevalence_pct;
      }
    }
    const colorScale = d3.scaleSequential(d3.interpolateYlGnBu).domain([0, maxPct]);
    landPaths
      .attr('fill', (feat: any) => {
        const iso = String(feat.id ?? '').padStart(3, '0');
        const cname = ISO_NUM_TO_COUNTRY[iso];
        if (!cname) return '#f8fafc';
        const hit = prevByNorm.get(normalizeCountryKey(cname));
        return hit ? colorScale(hit.pct) : '#f8fafc';
      })
      .on('mousemove', (ev: MouseEvent, feat: any) => {
        const iso = String(feat.id ?? '').padStart(3, '0');
        const cname = ISO_NUM_TO_COUNTRY[iso];
        if (!cname) return;
        const hit = prevByNorm.get(normalizeCountryKey(cname));
        if (hit) {
          showTip(
            ev,
            `<strong>${hit.country}</strong> (Modern ${mc?.clade || 'R-S1194'} hotspot)<br/>Adjusted share: <b>${hit.pct.toFixed(2)}%</b> of testers (${hit.count} kits)`,
          );
        }
      })
      .on('mouseleave', hideTip);
  }

  function updateMap() {
    const maxYear = Number(sliderEl.value);
    const includeUnc = uncToggle.checked;
    yearLabelEl.textContent = fmtYear(maxYear);
    applyModernHotspotOverlay();
    const hasFilters = dateFilter !== 'all' || covFilter !== 'all' || mtdnaFilter !== 'all';
    if (resetFilterBtn) resetFilterBtn.hidden = !hasFilters;

    const visible = jittered.filter(
      (a) =>
        (a.year_mean === null || a.year_mean <= maxYear) &&
        (includeUnc || !a.uncertain_placement) &&
        (selectedBucket === null || a.major_clade === selectedBucket) &&
        matchesResearchFilters(a),
    );
    countLabelEl.textContent = selectedBucket
      ? `${visible.length} matching ${selectedBucket}`
      : `${visible.length} / ${jittered.length} geocoded`;

    const visCodes = new Set(visible.map((v) => v.code));
    geoBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      const code = tr.dataset.code || '';
      tr.style.display = visCodes.has(code) ? '' : 'none';
    });
    const visPendCodes = new Set(
      data.ancient.pending_coords
        .filter((a) => (selectedBucket === null || a.major_clade === selectedBucket) && matchesResearchFilters(a))
        .map((a) => a.code),
    );
    pendBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      const code = tr.dataset.code || '';
      tr.style.display = visPendCodes.has(code) ? '' : 'none';
    });

    pinsLayer
      .selectAll<SVGCircleElement, (typeof jittered)[number]>('circle')
      .data(visible, (d) => d.code)
      .join('circle')
      .attr('cx', (d) => d.px)
      .attr('cy', (d) => d.py)
      .attr('r', (d) => (highlightedCode === d.code ? 8.2 : 6.6) / Math.pow(currentK, 0.58))
      .attr('fill', (d) => d.color)
      .attr('fill-opacity', (d) => (d.uncertain_placement ? 0.65 : 0.92))
      .attr('stroke', '#0f172a')
      .attr('stroke-width', (d) => (highlightedCode === d.code ? 2.2 : d.uncertain_placement ? 1.4 : 1.1) / Math.pow(currentK, 0.65))
      .attr('stroke-dasharray', (d) => (d.uncertain_placement ? '2,2' : null))
      .style('cursor', 'pointer')
      .on('mousemove', (ev, d) => {
        showTip(
          ev,
          `<strong>${esc(d.name)}</strong> (${esc(d.code)})<br/>Date: <b>${fmtYear(d.year_mean)}</b><br/>Clade: <code>${esc(d.haplogroup)}</code> (${esc(d.major_clade_label)})<br/>${esc(d.site || '')}, ${esc(d.country || '')}${d.uncertain_placement ? '<br/><em>Uncertain/basal SNP placement</em>' : ''}`,
        );
      })
      .on('mouseleave', hideTip)
      .on('click', (_, d) => focusSample(d.code, true));

    // Landmark labels for key anchor sites with viewport clipping guard & collision avoidance
    const anchors = new Set(['UZH028', 'KUC008', 'CGG022445', 'I7632', 'I21893', 'CGG107506', 'CGG107758', 'CL145', 'VK25', 'VK175']);
    const labelData = visible.filter((d) => {
      if (!anchors.has(d.code)) return false;
      const sx = currentTransform.applyX(d.px);
      const sy = currentTransform.applyY(d.py);
      return sx >= 12 && sx <= W - 12 && sy >= 12 && sy <= H - 12;
    });
    labelsLayer.selectAll('*').remove();
    const placed: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
    const preferLeft = new Set(['VK175', 'I7632']);
    for (const d of labelData) {
      const txt = `${d.site || d.name} (${fmtYear(d.year_mean)})`;
      const tw = txt.length * 5.6 + 6;
      const th = 12;
      const cands: Array<{ dx: number; dy: number; anchor: 'start' | 'end' }> = preferLeft.has(d.code)
        ? [
            { dx: -10, dy: 3, anchor: 'end' },
            { dx: -10, dy: 14, anchor: 'end' },
            { dx: 10, dy: 3, anchor: 'start' },
          ]
        : [
            { dx: 10, dy: 3, anchor: 'start' },
            { dx: -10, dy: 3, anchor: 'end' },
            { dx: 10, dy: -10, anchor: 'start' },
            { dx: 10, dy: 15, anchor: 'start' },
          ];
      for (const c of cands) {
        const tx = d.px + c.dx;
        const ty = d.py + c.dy;
        const x0 = c.anchor === 'start' ? tx : tx - tw;
        const x1 = x0 + tw;
        const y0 = ty - th + 2;
        const y1 = ty + 3;
        if (x0 < 6 || x1 > W - 6 || y0 < 6 || y1 > H - 6) continue;
        if (placed.some((b) => !(x1 + 2 < b.x0 || x0 - 2 > b.x1 || y1 + 2 < b.y0 || y0 - 2 > b.y1))) continue;
        placed.push({ x0, x1, y0, y1 });
        labelsLayer
          .append('text')
          .attr('x', tx)
          .attr('y', ty)
          .attr('text-anchor', c.anchor)
          .attr('font-size', 10 / Math.pow(currentK, 0.62))
          .attr('font-weight', 700)
          .attr('fill', '#1e293b')
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 2.8 / Math.pow(currentK, 0.62))
          .attr('paint-order', 'stroke')
          .text(txt);
        break;
      }
    }
  }

  let timer: number | null = null;
  playBtn.addEventListener('click', () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
      playBtn.textContent = '▶ Play Timeline';
      return;
    }
    if (Number(sliderEl.value) >= Number(sliderEl.max)) {
      sliderEl.value = sliderEl.min;
    }
    playBtn.textContent = '⏸ Pause';
    timer = window.setInterval(() => {
      const cur = Number(sliderEl.value);
      const next = Math.min(Number(sliderEl.max), cur + 150);
      sliderEl.value = String(next);
      updateMap();
      if (next >= Number(sliderEl.max)) {
        window.clearInterval(timer!);
        timer = null;
        playBtn.textContent = '▶ Play Timeline';
      }
    }, 320);
  });

  sliderEl.addEventListener('input', updateMap);
  uncToggle.addEventListener('change', updateMap);
  modernToggle?.addEventListener('change', updateMap);
  dateFilterEl?.addEventListener('change', () => {
    dateFilter = dateFilterEl.value;
    updateMap();
  });
  covFilterEl?.addEventListener('change', () => {
    covFilter = covFilterEl.value;
    updateMap();
  });
  mtdnaFilterEl?.addEventListener('change', () => {
    mtdnaFilter = mtdnaFilterEl.value;
    updateMap();
  });
  resetFilterBtn?.addEventListener('click', () => {
    dateFilter = 'all';
    covFilter = 'all';
    mtdnaFilter = 'all';
    if (dateFilterEl) dateFilterEl.value = 'all';
    if (covFilterEl) covFilterEl.value = 'all';
    if (mtdnaFilterEl) mtdnaFilterEl.value = 'all';
    updateMap();
  });

  if (data.ancient.geocoded.length > 0) showDetail(data.ancient.geocoded[0]);
  updateMap();
  zoomToRegion('europe', false);

  return {
    filterByClade(bucketKey: string | null) {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
        playBtn.textContent = '▶ Play Timeline';
      }
      selectedBucket = bucketKey && bucketCounts.has(bucketKey) ? bucketKey : null;
      sliderEl.value = sliderEl.max;
      renderLegend();
      updateMap();
    },
    focusSample(sampleCode: string) {
      focusSample(sampleCode, false);
    },
    selectSampleByCode(sampleCode: string) {
      focusSample(sampleCode, false);
    },
  };
}
