import * as d3 from 'd3';
import { feature } from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-50m.json';
import type { AncientSample, AtlasData } from '../types';
import { fmtYear } from './ltt';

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

  // Clickable SNP clade legend filters
  const bucketCounts = new Map<string, number>();
  for (const a of data.ancient.geocoded) {
    bucketCounts.set(a.major_clade, (bucketCounts.get(a.major_clade) || 0) + 1);
  }
  let selectedBucket: string | null = null;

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

  // Render BAM-verified errata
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

  // Render pending-coords table
  const pendBody = document.querySelector('#anc-pend-table tbody')!;
  pendBody.innerHTML = data.ancient.pending_coords
    .map(
      (a) => `
      <tr>
        <td><code>${a.code}</code></td>
        <td>${fmtYear(a.year_mean)}</td>
        <td><a href="${a.discover_url}" target="_blank" rel="noopener"><code>${a.haplogroup}</code></a></td>
        <td><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.major_clade}</span></td>
        <td>${a.uncertain_placement ? 'Basal / uncertain' : 'Confirmed SNP'}</td>
      </tr>`,
    )
    .join('');

  // Build TopoJSON Europe feature collection once
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const world = feature(countriesAtlas as any, (countriesAtlas as any).objects.countries) as any;

  // Deterministic micro-offset for co-located sites (e.g. Collegno x6, Pocklington x3, Wetwang x3)
  const coordCounts = new Map<string, number>();
  const jittered = data.ancient.geocoded.map((a) => {
    const key = `${a.lat!.toFixed(2)},${a.lon!.toFixed(2)}`;
    const idx = coordCounts.get(key) || 0;
    coordCounts.set(key, idx + 1);
    const angle = idx * 1.15;
    const radius = idx === 0 ? 0 : 0.28 + idx * 0.08;
    return {
      ...a,
      plotLat: a.lat! + Math.sin(angle) * radius * 0.65,
      plotLon: a.lon! + Math.cos(angle) * radius,
    };
  });

  function showDetail(a: AncientSample) {
    const range =
      a.year_upper !== null && a.year_lower !== null
        ? `${fmtYear(a.year_upper)} – ${fmtYear(a.year_lower)}`
        : fmtYear(a.year_mean);
    detailEl.innerHTML = `
      <h3>${a.name} <code>(${a.code})</code></h3>
      <dl class="detail-kv">
        <dt>Terminal SNP</dt>
        <dd><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.haplogroup}</span> ${a.uncertain_placement ? '<span class="badge-warn">uncertain/basal</span>' : '<span class="badge-neutral">confirmed</span>'}</dd>
        <dt>Major Clade</dt>
        <dd>${a.major_clade_label}</dd>
        <dt>Date Range</dt>
        <dd><strong>${fmtYear(a.year_mean)}</strong> (${range})</dd>
        <dt>Site / Country</dt>
        <dd>${a.site || '—'}, ${a.country || '—'}</dd>
        <dt>Culture</dt>
        <dd>${a.culture || '—'}</dd>
        <dt>Coordinates</dt>
        <dd><code>${a.lat?.toFixed(3)}, ${a.lon?.toFixed(3)}</code></dd>
        <dt>Discover</dt>
        <dd><a href="${a.discover_url}" target="_blank" rel="noopener">View on FTDNA Discover &nearr;</a></dd>
      </dl>
    `;
  }

  // Default detail to earliest burial (Unterhautzenthal 28)
  if (data.ancient.geocoded.length > 0) {
    showDetail(data.ancient.geocoded[0]);
  }

  // Render geocoded table
  const geoBody = document.querySelector('#anc-geo-table tbody')!;
  geoBody.innerHTML = data.ancient.geocoded
    .map(
      (a, idx) => `
      <tr class="clickable" data-idx="${idx}">
        <td><strong>${a.name}</strong><br/><code class="muted">${a.code}</code></td>
        <td>${fmtYear(a.year_mean)}</td>
        <td><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.haplogroup}</span></td>
        <td>${a.site || '—'}, ${a.country || ''}</td>
        <td>${a.culture || '—'}</td>
      </tr>`,
    )
    .join('');

  geoBody.querySelectorAll('tr').forEach((tr) => {
    tr.addEventListener('click', () => {
      const idx = Number((tr as HTMLElement).dataset.idx);
      showDetail(data.ancient.geocoded[idx]);
    });
  });

  // Setup Map SVG once
  const mapEl = document.getElementById('anc-map')!;
  const W = 760;
  const H = 460;
  const svg = d3
    .select(mapEl)
    .append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .style('width', '100%')
    .style('height', 'auto')
    .style('display', 'block');

  const projection = d3
    .geoMercator()
    .center([6.5, 52.8])
    .scale(920)
    .translate([W / 2, H / 2]);

  const path = d3.geoPath(projection);

  // Ocean backdrop + land
  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8');
  svg
    .append('g')
    .selectAll('path')
    .data(world.features)
    .join('path')
    .attr('d', path as unknown as string)
    .attr('fill', '#f8fafc')
    .attr('stroke', '#cbd5e1')
    .attr('stroke-width', 0.8);

  const pinsLayer = svg.append('g');
  const labelsLayer = svg.append('g');

  function updateMap() {
    const maxYear = Number(sliderEl.value);
    const includeUnc = uncToggle.checked;
    yearLabelEl.textContent = fmtYear(maxYear);

    const visible = jittered.filter(
      (a) =>
        (a.year_mean === null || a.year_mean <= maxYear) &&
        (includeUnc || !a.uncertain_placement) &&
        (selectedBucket === null || a.major_clade === selectedBucket),
    );
    countLabelEl.textContent = selectedBucket
      ? `${visible.length} matching ${selectedBucket}`
      : `${visible.length} / ${jittered.length} geocoded`;

    // Highlight matching rows in geocoded table
    const visCodes = new Set(visible.map((v) => v.code));
    geoBody.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      const idx = Number(tr.dataset.idx);
      const item = data.ancient.geocoded[idx];
      tr.style.display = !selectedBucket || (item && visCodes.has(item.code)) ? '' : 'none';
    });

    pinsLayer
      .selectAll<SVGCircleElement, (typeof jittered)[number]>('circle')
      .data(visible, (d) => d.code)
      .join(
        (enter) =>
          enter
            .append('circle')
            .attr('cx', (d) => projection([d.plotLon, d.plotLat])?.[0] || -99)
            .attr('cy', (d) => projection([d.plotLon, d.plotLat])?.[1] || -99)
            .attr('r', 6.8)
            .attr('fill', (d) => d.color)
            .attr('fill-opacity', (d) => (d.uncertain_placement ? 0.65 : 0.92))
            .attr('stroke', '#0f172a')
            .attr('stroke-width', (d) => (d.uncertain_placement ? 1.4 : 1.1))
            .attr('stroke-dasharray', (d) => (d.uncertain_placement ? '2,2' : null))
            .style('cursor', 'pointer'),
        (update) => update,
        (exit) => exit.remove(),
      )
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
      const pt = projection([d.plotLon, d.plotLat]);
      return pt !== null && pt[0] >= 12 && pt[0] <= W - 12 && pt[1] >= 12 && pt[1] <= H - 12;
    });
    labelsLayer.selectAll('*').remove();
    const placed: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
    // Prefer left placement for British sites adjacent to the North Sea cluster
    const preferLeft = new Set(['VK175', 'I7632']);
    for (const d of labelData) {
      const pt = projection([d.plotLon, d.plotLat])!;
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
        const tx = pt[0] + c.dx;
        const ty = pt[1] + c.dy;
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
          .attr('font-size', 10)
          .attr('font-weight', 700)
          .attr('fill', '#1e293b')
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 2.8)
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
    if (Number(sliderEl.value) >= 1650) sliderEl.value = '-2000';
    playBtn.textContent = '⏸ Pause';
    timer = window.setInterval(() => {
      const cur = Number(sliderEl.value);
      if (cur >= 1650) {
        window.clearInterval(timer!);
        timer = null;
        playBtn.textContent = '▶ Play Timeline';
        return;
      }
      sliderEl.value = String(cur + 50);
      updateMap();
    }, 180);
  });

  sliderEl.addEventListener('input', updateMap);
  uncToggle.addEventListener('change', updateMap);
  updateMap();

  return {
    filterByClade(bucketKey: string | null) {
      selectedBucket = bucketKey && bucketCounts.has(bucketKey) ? bucketKey : null;
      sliderEl.value = '1650';
      uncToggle.checked = true;
      renderLegend();
      updateMap();
    },
    selectSampleByCode(code: string) {
      const found = data.ancient.geocoded.find((a) => a.code === code);
      if (found) showDetail(found);
    },
  };
}
