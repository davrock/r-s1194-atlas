import * as d3 from 'd3';
import { feature } from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-50m.json';
import type { AncientSample, AtlasData } from '../types';
import { fmtYear } from './ltt';
import { getAncientCitation, ISO_NUM_TO_COUNTRY, normalizeCountryKey } from '../utils/editorialAtlas';

type S1194View = 'europe' | 'atlantic';

export function initAncientMapModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
) {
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
  const byCode = new Map(jittered.map((a) => [a.code, a]));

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
      <tr>
        <td><code>${a.code}</code></td>
        <td>${fmtYear(a.year_mean)}</td>
        <td><a href="${a.discover_url}" target="_blank" rel="noopener"><code>${a.haplogroup}</code></a></td>
        <td><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.major_clade}</span></td>
        <td>${a.region || '—'}</td>
        <td>${a.uncertain_placement ? 'Basal / uncertain' : 'Confirmed SNP'}</td>
      </tr>`,
    )
    .join('');

  function showDetail(a: AncientSample) {
    highlightedCode = a.code;
    const range =
      a.year_upper !== null && a.year_lower !== null
        ? `${fmtYear(a.year_upper)} – ${fmtYear(a.year_lower)}`
        : fmtYear(a.year_mean);
    const cit = getAncientCitation(a);
    const mtHtml = a.mtdna
      ? `<dt>Maternal mtDNA</dt><dd><span class="badge-neutral" style="background:#f3e8ff;color:#6b21a8;border-color:#d8b4fe;font-family:var(--font-mono);font-weight:700;">${a.mtdna}</span></dd>`
      : '';
    const dateBadge =
      a.date_method === 'Direct 14C'
        ? `<span class="badge-neutral" style="background:#dcfce7;color:#166534;border-color:#86efac;">Direct ¹⁴C</span>`
        : a.date_method === 'Context'
          ? `<span class="badge-neutral">Context date</span>`
          : '';
    const covHtml = a.cov !== undefined ? ` <span class="badge-neutral">${a.cov}&times; cov</span>` : '';
    const c14Row = a.c14_date
      ? `<dt>Radiocarbon Lab</dt><dd><code style="font-size:0.76rem;">${a.c14_date}</code></dd>`
      : '';
    detailEl.innerHTML = `
      <h3>${a.name} <code>(${a.code})</code></h3>
      <dl class="detail-kv">
        <dt>Terminal SNP</dt>
        <dd><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.haplogroup}</span> ${a.uncertain_placement ? '<span class="badge-warn">uncertain/basal</span>' : '<span class="badge-neutral">confirmed</span>'}${covHtml}</dd>
        <dt>Major Clade</dt>
        <dd>${a.major_clade_label}</dd>
        ${mtHtml}
        <dt>Date Range</dt>
        <dd><strong>${fmtYear(a.year_mean)}</strong> (${range}) ${dateBadge}</dd>
        ${c14Row}
        <dt>Site / Country</dt>
        <dd>${a.site || '—'}, ${a.country || '—'}</dd>
        <dt>Culture</dt>
        <dd>${a.culture || '—'}</dd>
        <dt>Coordinates</dt>
        <dd><code>${a.lat?.toFixed(3)}, ${a.lon?.toFixed(3)}</code></dd>
        <dt>Academic Source</dt>
        <dd><a href="${cit.doiUrl}" target="_blank" rel="noopener">${cit.citation}</a> <span class="badge-neutral">${cit.dataset}</span></dd>
        <dt>Discover</dt>
        <dd><a href="${a.discover_url}" target="_blank" rel="noopener">View on FTDNA Discover &nearr;</a></dd>
      </dl>
    `;
    applyZoomStyling();
  }

  const geoBody = document.querySelector('#anc-geo-table tbody')!;
  geoBody.innerHTML = data.ancient.geocoded
    .map(
      (a, idx) => `
      <tr class="clickable" data-idx="${idx}" data-code="${a.code}">
        <td><strong>${a.name}</strong><br/><code class="muted">${a.code}</code></td>
        <td>${fmtYear(a.year_mean)}</td>
        <td><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.haplogroup}</span></td>
        <td>${a.site || '—'}, ${a.country || ''}</td>
        <td>${a.culture || '—'}</td>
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

  geoBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
    tr.addEventListener('click', () => {
      const s = byCode.get(tr.dataset.code || '');
      if (s) {
        showDetail(s);
        const targetK = Math.max(currentK, 1.6);
        setActiveViewButtons(null);
        svg.transition().duration(420).call(zoom.transform, d3.zoomIdentity.translate(W / 2 - s.px * targetK, H / 2 - s.py * targetK).scale(targetK));
      }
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

    const visible = jittered.filter(
      (a) =>
        (a.year_mean === null || a.year_mean <= maxYear) &&
        (includeUnc || !a.uncertain_placement) &&
        (selectedBucket === null || a.major_clade === selectedBucket),
    );
    countLabelEl.textContent = selectedBucket
      ? `${visible.length} matching ${selectedBucket}`
      : `${visible.length} / ${jittered.length} geocoded`;

    const visCodes = new Set(visible.map((v) => v.code));
    geoBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      const code = tr.dataset.code || '';
      tr.style.display = !selectedBucket || visCodes.has(code) ? '' : 'none';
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
          `<strong>${d.name}</strong> (${d.code})<br/>Date: <b>${fmtYear(d.year_mean)}</b><br/>Clade: <code>${d.haplogroup}</code> (${d.major_clade_label})<br/>${d.site || ''}, ${d.country || ''}${d.uncertain_placement ? '<br/><em>Uncertain/basal SNP placement</em>' : ''}`,
        );
      })
      .on('mouseleave', hideTip)
      .on('click', (_, d) => showDetail(d));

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
    selectSampleByCode(sampleCode: string) {
      const match = byCode.get(sampleCode);
      if (match) {
        showDetail(match);
        const targetK = 1.8;
        setActiveViewButtons(null);
        svg
          .transition()
          .duration(420)
          .call(zoom.transform, d3.zoomIdentity.translate(W / 2 - match.px * targetK, H / 2 - match.py * targetK).scale(targetK));
      }
    },
  };
}
