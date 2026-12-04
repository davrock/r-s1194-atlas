import * as d3 from 'd3';
import { feature } from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-50m.json';
import type { AtlasData, CountryStat, MajorClade } from './types';
import { fmtYear } from './charts/ltt';

function renderLttPanel(data: AtlasData) {
  const container = document.getElementById('p-ltt')!;
  const W = 755;
  const H = 315;
  const m = { top: 28, right: 16, bottom: 32, left: 42 };

  const bins = data.ltt.bins.filter((b) => b <= 1500);
  const n = bins.length;
  const allS = data.ltt.series['ALL'];
  const subKeys = ['R-S14328', 'R-S1211', 'R-A8039'];

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .style('width', '100%')
    .style('height', '100%');

  const x = d3.scaleLinear().domain([bins[0], bins[n - 1]]).range([m.left, W - m.right]);
  let yMax = 0;
  for (let i = 0; i < n; i++) {
    yMax = Math.max(yMax, allS.ci_smoothed_per_century[i], allS.raw_per_century[i]);
  }
  const y = d3.scaleLinear().domain([0, yMax * 1.12]).nice().range([H - m.bottom, m.top]);

  // Era bands
  const eras = [
    { start: -2900, end: -1600, label: 'Early/Mid Bronze', fill: 'rgba(217, 119, 6, 0.06)' },
    { start: -1400, end: -900, label: 'LBA Trough', fill: 'rgba(100, 116, 139, 0.10)' },
    { start: -800, end: 0, label: 'Iron Age', fill: 'rgba(22, 163, 74, 0.06)' },
    { start: 0, end: 400, label: 'Roman', fill: 'rgba(37, 99, 235, 0.05)' },
    { start: 400, end: 900, label: 'Migration / Early Med.', fill: 'rgba(124, 58, 237, 0.07)' },
    { start: 900, end: 1500, label: 'High/Late Med.', fill: 'rgba(15, 23, 42, 0.04)' },
  ];
  for (const e of eras) {
    const x0 = Math.max(m.left, x(e.start));
    const x1 = Math.min(W - m.right, x(e.end));
    svg
      .append('rect')
      .attr('x', x0)
      .attr('y', m.top)
      .attr('width', x1 - x0)
      .attr('height', H - m.top - m.bottom)
      .attr('fill', e.fill);
    svg
      .append('text')
      .attr('x', (x0 + x1) / 2)
      .attr('y', m.top + 11)
      .attr('text-anchor', 'middle')
      .attr('font-size', 9.2)
      .attr('font-weight', 600)
      .attr('fill', '#64748b')
      .text(e.label);
  }

  // Horizontal grid
  svg
    .append('g')
    .attr('transform', `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.left - m.right)).tickFormat(() => ''))
    .call((g) => g.select('.domain').remove())
    .call((g) => g.selectAll('line').attr('stroke', '#e2e8f0').attr('stroke-dasharray', '2,3'));

  // Raw bars
  const bw = Math.max(4, ((W - m.left - m.right) / n) * 0.56);
  svg
    .selectAll('rect.raw')
    .data(bins)
    .join('rect')
    .attr('x', (b) => x(b) - bw / 2)
    .attr('y', (_b, i) => y(allS.raw_per_century[i]))
    .attr('width', bw)
    .attr('height', (_b, i) => H - m.bottom - y(allS.raw_per_century[i]))
    .attr('fill', '#cbd5e1')
    .attr('fill-opacity', 0.65)
    .attr('rx', 1.5);

  const lineGen = d3
    .line<number>()
    .x((_d, i) => x(bins[i]))
    .y((d) => y(d))
    .curve(d3.curveMonotoneX);

  // Subclade curves
  for (const k of subKeys) {
    const s = data.ltt.series[k];
    if (!s) continue;
    svg
      .append('path')
      .datum(s.ci_smoothed_per_century.slice(0, n))
      .attr('d', lineGen)
      .attr('fill', 'none')
      .attr('stroke', s.color)
      .attr('stroke-width', 1.7)
      .attr('stroke-opacity', 0.9);
  }

  // Primary ALL curve + subtle area
  const areaGen = d3
    .area<number>()
    .x((_d, i) => x(bins[i]))
    .y0(H - m.bottom)
    .y1((d) => y(d))
    .curve(d3.curveMonotoneX);

  svg
    .append('path')
    .datum(allS.ci_smoothed_per_century.slice(0, n))
    .attr('d', areaGen)
    .attr('fill', '#1d4ed8')
    .attr('fill-opacity', 0.08);

  svg
    .append('path')
    .datum(allS.ci_smoothed_per_century.slice(0, n))
    .attr('d', lineGen)
    .attr('fill', 'none')
    .attr('stroke', '#0f172a')
    .attr('stroke-width', 2.7);

  // Key annotations
  const annots = [
    { yr: -2000, dy: -20, dx: 0, text: 'Wave 1: 2000 BCE (4.0/c)' },
    { yr: -1200, dy: -22, dx: 0, text: 'LBA Trough (2.8/c)' },
    { yr: 800, dy: -16, dx: -12, text: 'Wave 2 Peak: 700–800 CE (8.6/c)' },
    { yr: 1300, dy: 28, dx: -12, text: '1300 CE dip (raw 3)' },
  ];
  for (const a of annots) {
    const idx = bins.indexOf(a.yr);
    if (idx < 0) continue;
    const cx = x(a.yr);
    const cy = y(allS.ci_smoothed_per_century[idx]);
    svg.append('circle').attr('cx', cx).attr('cy', cy).attr('r', 3.5).attr('fill', '#dc2626').attr('stroke', '#fff').attr('stroke-width', 1.2);
    svg
      .append('text')
      .attr('x', cx + a.dx)
      .attr('y', cy + a.dy)
      .attr('text-anchor', 'middle')
      .attr('font-size', 9.5)
      .attr('font-weight', 700)
      .attr('fill', '#0f172a')
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 2.5)
      .attr('paint-order', 'stroke')
      .text(a.text);
  }

  // Ancient burial dots along baseline
  const allAnc = [...data.ancient.geocoded, ...data.ancient.pending_coords].filter(
    (a) => a.year_mean !== null && a.year_mean >= bins[0] && a.year_mean <= 1500,
  );
  svg
    .selectAll('circle.anc-dot')
    .data(allAnc)
    .join('circle')
    .attr('cx', (d) => x(d.year_mean!))
    .attr('cy', H - m.bottom - 5)
    .attr('r', 3)
    .attr('fill', (d) => d.color)
    .attr('stroke', '#ffffff')
    .attr('stroke-width', 0.8);

  // Legend top-left
  const lgItems = [
    { label: 'All R-S1194 (349)', color: '#0f172a' },
    { label: 'R-S14328', color: data.ltt.series['R-S14328'].color },
    { label: 'R-S1211', color: data.ltt.series['R-S1211'].color },
    { label: 'R-A8039', color: data.ltt.series['R-A8039'].color },
    { label: 'Raw century bars', color: '#cbd5e1' },
  ];
  const lg = svg.append('g').attr('transform', `translate(${m.left + 6}, 14)`);
  let lx = 0;
  for (const item of lgItems) {
    lg.append('rect').attr('x', lx).attr('y', -8).attr('width', 10).attr('height', 4).attr('rx', 1).attr('fill', item.color);
    lg.append('text').attr('x', lx + 13).attr('y', -3).attr('font-size', 9.6).attr('font-weight', 600).attr('fill', '#334155').text(item.label);
    lx += item.label.length * 5.6 + 26;
  }

  // Axes
  svg
    .append('g')
    .attr('transform', `translate(0,${H - m.bottom})`)
    .call(d3.axisBottom(x).ticks(9).tickFormat((d) => fmtYear(Number(d))))
    .call((g) => g.select('.domain').attr('stroke', '#94a3b8'))
    .call((g) => g.selectAll('text').attr('font-size', 9.5).attr('fill', '#475569'));

  svg
    .append('g')
    .attr('transform', `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(5))
    .call((g) => g.select('.domain').attr('stroke', '#94a3b8'))
    .call((g) => g.selectAll('text').attr('font-size', 9.5).attr('fill', '#475569'));
}

function renderAncientMapPanel(data: AtlasData) {
  const legendEl = document.getElementById('p-map-legend')!;
  const present = new Set(data.ancient.geocoded.map((a) => a.major_clade));
  legendEl.innerHTML = data.ancient.buckets
    .filter((b) => present.has(b.key))
    .map((b) => `<span class="lg-item"><span class="lg-dot" style="background:${b.color}"></span>${b.label}</span>`)
    .join('');

  const err = data.ancient.errata[0];
  if (err) {
    document.getElementById('p-errata')!.innerHTML =
      `<strong>BAM Errata (Excluded):</strong> <code>${err.code}</code> (${err.name}, ${err.reported_date}) — ${err.erroneous_call}; ` +
      `<strong>${err.verified_status}</strong> (verified by ${err.credited_to}). ` +
      `Solid dots = confirmed SNP; dashed = uncertain/basal placement.`;
  }

  const container = document.getElementById('p-map')!;
  const W = 710;
  const H = 310;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const world = feature(countriesAtlas as any, (countriesAtlas as any).objects.countries) as any;

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .style('width', '100%')
    .style('height', '100%');

  const proj = d3
    .geoMercator()
    .center([8.0, 50.8])
    .scale(730)
    .translate([W * 0.52, H * 0.54]);
  const pathGen = d3.geoPath(proj);

  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8');

  svg
    .append('g')
    .selectAll('path')
    .data(world.features)
    .join('path')
    .attr('d', pathGen as never)
    .attr('fill', '#f8fafc')
    .attr('stroke', '#cbd5e1')
    .attr('stroke-width', 0.7);

  // Micro-jitter co-located burials
  const coordCounts = new Map<string, number>();
  const pts = data.ancient.geocoded.map((a) => {
    const key = `${a.lat!.toFixed(2)},${a.lon!.toFixed(2)}`;
    const idx = coordCounts.get(key) || 0;
    coordCounts.set(key, idx + 1);
    const angle = idx * 1.15;
    const radius = idx === 0 ? 0 : 0.28 + idx * 0.08;
    const p = proj([a.lon! + Math.cos(angle) * radius, a.lat! + Math.sin(angle) * radius * 0.65])!;
    return { ...a, px: p[0], py: p[1] };
  });

  svg
    .append('g')
    .selectAll('circle')
    .data(pts)
    .join('circle')
    .attr('cx', (d) => d.px)
    .attr('cy', (d) => d.py)
    .attr('r', (d) => (d.uncertain_placement ? 4.8 : 6.2))
    .attr('fill', (d) => d.color)
    .attr('fill-opacity', (d) => (d.uncertain_placement ? 0.55 : 0.92))
    .attr('stroke', (d) => (d.uncertain_placement ? '#0f172a' : '#ffffff'))
    .attr('stroke-width', 1.4)
    .attr('stroke-dasharray', (d) => (d.uncertain_placement ? '2,2' : null));

  // Hand-curated non-overlapping landmark labels matching exact Discover sample codes
  const landmarkSpecs: { code: string; label: string; dx: number; dy: number; anchor?: string }[] = [
    { code: 'UZH028', label: 'Unterhautzenthal (1950 BCE)', dx: 8, dy: -6, anchor: 'start' },
    { code: 'KUC008', label: 'Kuckenburg (906 BCE)', dx: 8, dy: -4, anchor: 'start' },
    { code: 'CGG022445', label: 'Bucy le Long (532 BCE)', dx: -8, dy: 12, anchor: 'end' },
    { code: 'I21893', label: 'Pocklington / Wetwang ×6 (225 BCE)', dx: -8, dy: -9, anchor: 'end' },
    { code: 'CGG107506', label: 'Vester Egesborg (100 CE)', dx: 8, dy: -5, anchor: 'start' },
    { code: 'CGG107758', label: 'Valkenburg (100 CE)', dx: 9, dy: -8, anchor: 'start' },
    { code: 'IND005', label: 'Alt-Inden (600 CE)', dx: 9, dy: 6, anchor: 'start' },
    { code: 'CL145', label: 'Collegno ×6 (605–747 CE)', dx: 11, dy: 10, anchor: 'start' },
    { code: 'VK175', label: 'Oxford / Hatherdene (482–940 CE)', dx: -10, dy: 12, anchor: 'end' },
    { code: 'VK25', label: 'Faroe ×2 (1600 CE)', dx: 8, dy: 4, anchor: 'start' },
  ];

  const byCode = new Map(pts.map((p) => [p.code, p]));
  for (const spec of landmarkSpecs) {
    const pt = byCode.get(spec.code);
    if (!pt) continue;
    svg
      .append('text')
      .attr('x', pt.px + spec.dx)
      .attr('y', pt.py + spec.dy)
      .attr('text-anchor', spec.anchor || 'start')
      .attr('font-size', 9.2)
      .attr('font-weight', 700)
      .attr('fill', '#0f172a')
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 2.6)
      .attr('paint-order', 'stroke')
      .text(spec.label);
  }
}

function renderGlobalPanel(data: AtlasData) {
  const root = data.major_clades.find((c) => c.clade === 'R-S1194')!;
  const countries: CountryStat[] = [...root.countries]
    .filter((c) => c.prevalence_pct !== null && c.count >= 5)
    .sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0))
    .slice(0, 10);

  // Left: Prevalence bar chart
  {
    const el = document.getElementById('p-prev')!;
    const W = 365;
    const H = 265;
    const m = { top: 6, right: 64, bottom: 22, left: 86 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');
    const x = d3.scaleLinear().domain([0, (d3.max(countries, (d) => d.prevalence_pct ?? 0) || 1) * 1.12]).range([m.left, W - m.right]);
    const y = d3.scaleBand<string>().domain(countries.map((d) => d.country)).range([m.top, H - m.bottom]).padding(0.24);

    svg
      .selectAll('rect')
      .data(countries)
      .join('rect')
      .attr('x', m.left)
      .attr('y', (d) => y(d.country)!)
      .attr('width', (d) => Math.max(2, x(d.prevalence_pct ?? 0) - m.left))
      .attr('height', y.bandwidth())
      .attr('rx', 2.5)
      .attr('fill', (_d, i) => (i < 5 ? '#1d4ed8' : '#64748b'));

    svg
      .selectAll('text.v')
      .data(countries)
      .join('text')
      .attr('x', (d) => x(d.prevalence_pct ?? 0) + 5)
      .attr('y', (d) => y(d.country)! + y.bandwidth() / 2)
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 9.5)
      .attr('font-family', 'ui-monospace, Menlo, monospace')
      .attr('fill', '#1e293b')
      .text((d) => `${d.prevalence_pct!.toFixed(2)}% (${d.count})`);

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).tickSize(0))
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) => g.selectAll('text').attr('font-size', 9.8).attr('font-weight', 600).attr('fill', '#0f172a').attr('dx', -4));

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).ticks(4).tickFormat((d) => `${Number(d).toFixed(1)}%`))
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) => g.selectAll('text').attr('font-size', 8.8).attr('fill', '#64748b'));
  }

  // Right: Global vs Project Gap chart
  {
    const el = document.getElementById('p-gap')!;
    const cladeMap = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));
    const keys = ['R-S6868', 'R-S15363', 'R-BY755', 'R-A8039', 'R-A8472', 'R-Y126578', 'R-FGC71677', 'R-BY38950', 'R-BY155305', 'R-FTA36479'];
    const items = keys
      .map((k) => cladeMap.get(k))
      .filter((c): c is MajorClade => Boolean(c))
      .sort((a, b) => b.global_bigy_testers - a.global_bigy_testers);

    const W = 365;
    const H = 265;
    const m = { top: 6, right: 86, bottom: 22, left: 78 };
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');
    const x = d3.scaleLinear().domain([0, (d3.max(items, (d) => d.global_bigy_testers) || 1) * 1.08]).range([m.left, W - m.right]);
    const y = d3.scaleBand<string>().domain(items.map((d) => d.clade)).range([m.top, H - m.bottom]).padding(0.24);

    svg
      .selectAll('rect.g')
      .data(items)
      .join('rect')
      .attr('x', m.left)
      .attr('y', (d) => y(d.clade)!)
      .attr('width', (d) => Math.max(2, x(d.global_bigy_testers) - m.left))
      .attr('height', y.bandwidth())
      .attr('rx', 2.5)
      .attr('fill', '#cbd5e1');

    svg
      .selectAll('rect.p')
      .data(items)
      .join('rect')
      .attr('x', m.left)
      .attr('y', (d) => y(d.clade)!)
      .attr('width', (d) => Math.max(2, x(d.project_bigy_kits) - m.left))
      .attr('height', y.bandwidth())
      .attr('rx', 2.5)
      .attr('fill', (d) => d.color);

    svg
      .selectAll('text.v')
      .data(items)
      .join('text')
      .attr('x', (d) => x(d.global_bigy_testers) + 5)
      .attr('y', (d) => y(d.clade)! + y.bandwidth() / 2)
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 9.2)
      .attr('font-family', 'ui-monospace, Menlo, monospace')
      .attr('fill', (d) => (d.project_coverage_pct < 12 ? '#b91c1c' : '#334155'))
      .attr('font-weight', (d) => (d.project_coverage_pct < 12 ? 700 : 500))
      .text((d) => `${d.project_bigy_kits}/${d.global_bigy_testers} (${d.project_coverage_pct.toFixed(0)}%)`);

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).tickSize(0))
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) => g.selectAll('text').attr('font-size', 9.3).attr('font-family', 'ui-monospace, Menlo, monospace').attr('font-weight', 700).attr('fill', '#0f172a').attr('dx', -4));

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).ticks(4))
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) => g.selectAll('text').attr('font-size', 8.8).attr('fill', '#64748b'));
  }
}

function renderStrPanel(data: AtlasData) {
  const palBody = document.querySelector('#p-pal-table tbody')!;
  palBody.innerHTML = data.str_triage.palindrome_anomalies
    .map((a) => {
      const m = new Map(a.flags.map((f) => [f.marker, f.value]));
      return `
        <tr>
          <td><code>${a.kit}</code></td>
          <td><strong>${a.surname}</strong></td>
          <td><code>${a.haplogroup}</code></td>
          <td><code>${m.get('DYS459') || '—'}</code></td>
          <td><code>${m.get('DYS464') || '—'}</code></td>
          <td><code>${m.get('CDY') || '—'}</code></td>
        </tr>
      `;
    })
    .join('');

  // Aggregate closest Big Y modal distribution across the 133 holding-bucket kits
  const counts = new Map<string, { label: string; color: string; count: number; tight: number }>();
  for (const mod of data.str_triage.clade_modals) {
    counts.set(mod.clade, { label: mod.label, color: mod.color, count: 0, tight: 0 });
  }
  for (const k of data.str_triage.holding_kits) {
    const top = k.closest_clades[0];
    if (!top) continue;
    const entry = counts.get(top.clade);
    if (entry) {
      entry.count += 1;
      if (top.gd_adj <= 4) entry.tight += 1;
    }
  }
  const rows = [...counts.values()].sort((a, b) => b.count - a.count);

  const el = document.getElementById('p-triage')!;
  const W = 700;
  const H = 165;
  const m = { top: 6, right: 112, bottom: 20, left: 138 };
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');

  const x = d3.scaleLinear().domain([0, (d3.max(rows, (d) => d.count) || 1) * 1.12]).range([m.left, W - m.right]);
  const y = d3.scaleBand<string>().domain(rows.map((d) => d.label)).range([m.top, H - m.bottom]).padding(0.24);

  svg
    .selectAll('rect.all')
    .data(rows)
    .join('rect')
    .attr('x', m.left)
    .attr('y', (d) => y(d.label)!)
    .attr('width', (d) => Math.max(2, x(d.count) - m.left))
    .attr('height', y.bandwidth())
    .attr('rx', 2.5)
    .attr('fill', (d) => d.color)
    .attr('fill-opacity', 0.35);

  svg
    .selectAll('rect.tight')
    .data(rows)
    .join('rect')
    .attr('x', m.left)
    .attr('y', (d) => y(d.label)!)
    .attr('width', (d) => Math.max(0, x(d.tight) - m.left))
    .attr('height', y.bandwidth())
    .attr('rx', 2.5)
    .attr('fill', (d) => d.color);

  svg
    .selectAll('text.v')
    .data(rows)
    .join('text')
    .attr('x', (d) => x(d.count) + 6)
    .attr('y', (d) => y(d.label)! + y.bandwidth() / 2)
    .attr('dominant-baseline', 'middle')
    .attr('font-size', 9.6)
    .attr('font-family', 'ui-monospace, Menlo, monospace')
    .attr('fill', '#1e293b')
    .text((d) => `${d.count} kits (${d.tight} GD≤4)`);

  svg
    .append('g')
    .attr('transform', `translate(${m.left},0)`)
    .call(d3.axisLeft(y).tickSize(0))
    .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
    .call((g) => g.selectAll('text').attr('font-size', 9.6).attr('font-family', 'ui-monospace, Menlo, monospace').attr('font-weight', 700).attr('fill', '#0f172a').attr('dx', -5));

  svg
    .append('g')
    .attr('transform', `translate(0,${H - m.bottom})`)
    .call(d3.axisBottom(x).ticks(5))
    .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
    .call((g) => g.selectAll('text').attr('font-size', 8.8).attr('fill', '#64748b'));
}

async function bootPoster() {
  const res = await fetch('./data/s1194-atlas.json');
  const data = (await res.json()) as AtlasData;
  const { meta } = data;
  const cov = ((meta.project_bigy_kits / Math.max(1, meta.global_bigy_testers)) * 100).toFixed(1);

  document.getElementById('p-global-n')!.textContent = meta.global_bigy_testers.toLocaleString();
  document.getElementById('p-ver')!.textContent = `v${meta.discover_tree_version}`;
  document.getElementById('pk-global')!.textContent = meta.global_bigy_testers.toLocaleString();
  document.getElementById('pk-cov')!.textContent = `${cov}%`;
  document.getElementById('pk-cov-sub')!.textContent = `${meta.project_bigy_kits} in project`;
  document.getElementById('pk-clades')!.textContent = String(meta.discover_clades_loaded);
  document.getElementById('pk-anc')!.textContent = String(meta.ancient_total);
  document.getElementById('pk-anc-sub')!.textContent = `${meta.ancient_geocoded} map · ${meta.ancient_pending_coords} pend.`;
  document.getElementById('pf-ver')!.textContent = `v${meta.discover_tree_version}`;
  document.getElementById('pf-date')!.textContent = meta.generated_at_utc.slice(0, 10);

  renderLttPanel(data);
  renderAncientMapPanel(data);
  renderGlobalPanel(data);
  renderStrPanel(data);

  document.body.dataset.posterReady = 'true';
}

bootPoster().catch(console.error);
