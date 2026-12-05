import * as d3 from 'd3';
import type { AtlasData } from '../types';

export function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return '—';
  if (y < 0) return `${Math.abs(Math.round(y))} BCE`;
  if (y === 0) return '1 CE';
  return `${Math.round(y)} CE`;
}

const ERAS = [
  { start: -2900, end: -1600, label: 'Early/Mid Bronze Age (Únětice)', fill: 'rgba(217, 119, 6, 0.06)' },
  { start: -1400, end: -900, label: 'Late Bronze Age Trough', fill: 'rgba(100, 116, 139, 0.08)' },
  { start: -800, end: 0, label: 'Iron Age (Hallstatt / La Tène / Arras)', fill: 'rgba(22, 163, 74, 0.06)' },
  { start: 0, end: 400, label: 'Roman Era', fill: 'rgba(37, 99, 235, 0.05)' },
  { start: 400, end: 900, label: 'Migration / Early Medieval', fill: 'rgba(124, 58, 237, 0.06)' },
  { start: 900, end: 1500, label: 'High/Late Medieval', fill: 'rgba(15, 23, 42, 0.04)' },
];

export function initLttModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
) {
  const pillsEl = document.getElementById('ltt-pills')!;
  const showRawEl = document.getElementById('ltt-show-raw') as HTMLInputElement;
  const showAncEl = document.getElementById('ltt-show-ancient') as HTMLInputElement;
  const cap1500El = document.getElementById('ltt-cap-1500') as HTMLInputElement;
  const nCladesEl = document.getElementById('ltt-n-clades');
  if (nCladesEl) nCladesEl.textContent = String(data.ltt.clades_plotted);

  const activeKeys = new Set<string>(['ALL', 'R-S14328', 'R-S1211', 'R-A8039']);
  const seriesList = Object.values(data.ltt.series);

  pillsEl.innerHTML = '';
  for (const s of seriesList) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pill-btn ${activeKeys.has(s.key) ? 'active' : ''}`;
    btn.innerHTML = `<span class="swatch" style="background:${s.color}"></span>${s.label} (${s.clade_count})`;
    btn.addEventListener('click', () => {
      if (activeKeys.has(s.key) && activeKeys.size > 1) {
        activeKeys.delete(s.key);
        btn.classList.remove('active');
      } else {
        activeKeys.add(s.key);
        btn.classList.add('active');
      }
      render();
    });
    pillsEl.appendChild(btn);
  }

  // Populate static analytical takeaways derived directly from live data
  const insightsEl = document.getElementById('ltt-insights')!;
  const allS = data.ltt.series['ALL'];
  const idx2000 = data.ltt.bins.indexOf(-2000);
  const idx1200 = data.ltt.bins.indexOf(-1200);
  const idx800 = data.ltt.bins.indexOf(800);
  const idx1300 = data.ltt.bins.indexOf(1300);
  insightsEl.innerHTML = `
    <li><strong>Wave 1 — Early Bronze Age Radiation (2700–1600 BCE):</strong> Peaks at <strong>${allS.ci_smoothed_per_century[idx2000].toFixed(2)} CI-smoothed splits/century</strong> around 2000 BCE (${allS.cumulative_clades[data.ltt.bins.indexOf(-1500)]} cumulative branches by 1500 BCE), directly overlapping <em>Unterhautzenthal 28</em> (1950 BCE, Únětice Austria).</li>
    <li><strong>Late Bronze Age Bottleneck (1400–900 BCE):</strong> Diversification dips to a trough of <strong>${allS.ci_smoothed_per_century[idx1200].toFixed(2)} splits/century</strong> around 1200 BCE, mirroring the broader European Urnfield / Late Bronze Age demographic contraction.</li>
    <li><strong>Wave 2 — Iron Age → Migration Period Surge (800 BCE–800 CE):</strong> Steady expansion through Hallstatt/La Tène/Arras Yorkshire burials into a major Early Medieval crest of <strong>${allS.ci_smoothed_per_century[idx800].toFixed(2)} splits/century</strong> around 700–800 CE (alongside <em>Alt-Inden</em>, <em>Collegno</em> &times;6, and <em>Hatherdene</em>).</li>
    <li><strong>1300 CE Late Medieval Dip &amp; Modern Ascertainment:</strong> Raw splits drop sharply at 1300 CE (<strong>${allS.raw_per_century[idx1300]}</strong> splits) before rising after 1500 CE — where true population growth blends with modern Big Y surname-project testing bias (toggle <em>Focus 2900 BCE – 1500 CE</em> to inspect the pre-modern signal cleanly).</li>
  `;

  function render() {
    const cap1500 = cap1500El.checked;
    const maxYear = cap1500 ? 1500 : 1800;
    const bins = data.ltt.bins.filter((b) => b <= maxYear);
    const n = bins.length;

    renderMainChart(bins, n, showRawEl.checked, showAncEl.checked);
    renderCumChart(bins, n);
  }

  function renderMainChart(bins: number[], n: number, showRaw: boolean, showAnc: boolean) {
    const container = document.getElementById('ltt-chart')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 900, 620);
    const H = 375;
    const m = { top: 44, right: 24, bottom: 42, left: 54 };

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const x = d3.scaleLinear().domain([bins[0], bins[n - 1]]).range([m.left, W - m.right]);

    const selected = seriesList.filter((s) => activeKeys.has(s.key));
    let yMax = 0;
    for (const s of selected) {
      for (let i = 0; i < n; i++) {
        yMax = Math.max(yMax, s.ci_smoothed_per_century[i]);
        if (showRaw && s.key === 'ALL') yMax = Math.max(yMax, s.raw_per_century[i]);
      }
    }
    yMax = Math.max(yMax * 1.15, 5);
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([H - m.bottom, m.top]);

    // Historical era bands
    const gEras = svg.append('g');
    for (const era of ERAS) {
      const x0 = Math.max(m.left, x(era.start));
      const x1 = Math.min(W - m.right, x(era.end));
      if (x1 <= x0) continue;
      gEras
        .append('rect')
        .attr('x', x0)
        .attr('y', m.top)
        .attr('width', x1 - x0)
        .attr('height', H - m.top - m.bottom)
        .attr('fill', era.fill);
      if (x1 - x0 > 68) {
        gEras
          .append('text')
          .attr('x', (x0 + x1) / 2)
          .attr('y', m.top + 13)
          .attr('text-anchor', 'middle')
          .attr('font-size', 10)
          .attr('font-weight', 600)
          .attr('fill', '#64748b')
          .text(era.label);
      }
    }

    // Horizontal gridlines
    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(
        d3
          .axisLeft(y)
          .ticks(6)
          .tickSize(-(W - m.left - m.right))
          .tickFormat(() => ''),
      )
      .call((g) => g.select('.domain').remove())
      .call((g) => g.selectAll('line').attr('stroke', '#e2e8f0').attr('stroke-dasharray', '2,3'));

    // Raw bars for ALL if selected
    if (showRaw && activeKeys.has('ALL')) {
      const allS = data.ltt.series['ALL'];
      const bw = Math.max(4, (W - m.left - m.right) / n - 3);
      svg
        .append('g')
        .selectAll('rect')
        .data(bins)
        .join('rect')
        .attr('x', (b) => x(b) - bw / 2)
        .attr('y', (_, i) => y(allS.raw_per_century[i]))
        .attr('width', bw)
        .attr('height', (_, i) => Math.max(0, y(0) - y(allS.raw_per_century[i])))
        .attr('fill', '#cbd5e1')
        .attr('opacity', 0.65)
        .attr('rx', 2)
        .on('mousemove', (ev, b) => {
          const i = bins.indexOf(b);
          showTip(
            ev,
            `<strong>${fmtYear(b)} century bin</strong><br/>Raw clade splits (ALL): <b>${allS.raw_per_century[i]}</b><br/>CI-smoothed rate: <b>${allS.ci_smoothed_per_century[i].toFixed(2)}</b> / century<br/>Cumulative clades: <b>${allS.cumulative_clades[i]}</b>`,
          );
        })
        .on('mouseleave', hideTip);
    }

    // Lines & subtle area for ALL
    const lineGen = d3
      .line<number>()
      .x((_, i) => x(bins[i]))
      .y((v) => y(v))
      .curve(d3.curveMonotoneX);

    for (const s of selected) {
      const vals = s.ci_smoothed_per_century.slice(0, n);
      if (s.key === 'ALL') {
        const area = d3
          .area<number>()
          .x((_, i) => x(bins[i]))
          .y0(y(0))
          .y1((v) => y(v))
          .curve(d3.curveMonotoneX);
        svg.append('path').datum(vals).attr('d', area).attr('fill', s.color).attr('opacity', 0.08);
      }
      svg
        .append('path')
        .datum(vals)
        .attr('d', lineGen)
        .attr('fill', 'none')
        .attr('stroke', s.color)
        .attr('stroke-width', s.key === 'ALL' ? 2.8 : 2)
        .attr('opacity', s.key === 'ALL' ? 1 : 0.9);
    }

    // Crisp on-chart peak & bottleneck callouts when ALL is shown
    if (activeKeys.has('ALL')) {
      const allS = data.ltt.series['ALL'];
      const callouts = [
        { yr: -2000, dx: 0, dy: -22, text: `Wave 1: 2000 BCE (${allS.ci_smoothed_per_century[bins.indexOf(-2000)]?.toFixed(1)}/c)` },
        { yr: -1200, dx: 0, dy: -20, text: `LBA Trough (${allS.ci_smoothed_per_century[bins.indexOf(-1200)]?.toFixed(1)}/c)` },
        { yr: 800, dx: -16, dy: -18, text: `Wave 2 Peak: 700–800 CE (${allS.ci_smoothed_per_century[bins.indexOf(800)]?.toFixed(1)}/c)` },
        { yr: 1300, dx: -22, dy: 28, text: `1300 CE dip (raw ${allS.raw_per_century[bins.indexOf(1300)]})` },
      ];
      const gCall = svg.append('g').style('pointer-events', 'none');
      for (const c of callouts) {
        const idx = bins.indexOf(c.yr);
        if (idx < 0) continue;
        const cx = x(c.yr);
        const cy = y(allS.ci_smoothed_per_century[idx]);
        gCall
          .append('circle')
          .attr('cx', cx)
          .attr('cy', cy)
          .attr('r', 4.2)
          .attr('fill', '#dc2626')
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 1.5);
        gCall
          .append('text')
          .attr('x', cx + c.dx)
          .attr('y', cy + c.dy)
          .attr('text-anchor', 'middle')
          .attr('font-size', 10.5)
          .attr('font-weight', 700)
          .attr('fill', '#0f172a')
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 3)
          .attr('paint-order', 'stroke')
          .text(c.text);
      }
    }

    // Ancient DNA diamond pins along top rail
    if (showAnc) {
      const ancs = [...data.ancient.geocoded, ...data.ancient.pending_coords].filter(
        (a) => a.year_mean !== null && a.year_mean >= bins[0] && a.year_mean <= bins[n - 1],
      );
      svg
        .append('g')
        .selectAll('circle')
        .data(ancs)
        .join('circle')
        .attr('cx', (a) => x(a.year_mean!))
        .attr('cy', (_, i) => m.top - 10 - (i % 2) * 9)
        .attr('r', 4.2)
        .attr('fill', (a) => a.color)
        .attr('stroke', '#fff')
        .attr('stroke-width', 1)
        .style('cursor', 'pointer')
        .on('mousemove', (ev, a) => {
          showTip(
            ev,
            `<strong>Ancient DNA: ${a.name}</strong> (${a.code})<br/>Date: <b>${fmtYear(a.year_mean)}</b><br/>Clade: <code>${a.haplogroup}</code><br/>${a.site || a.country || 'Site coords pending'}`,
          );
        })
        .on('mouseleave', hideTip);
      svg
        .append('text')
        .attr('x', m.left)
        .attr('y', m.top - 24)
        .attr('font-size', 10)
        .attr('fill', '#475569')
        .attr('font-weight', 600)
        .text(`▲ Verified Ancient DNA Burials (${ancs.length} in window, colored by SNP clade — hover pins)`);
    }

    // Axes
    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(10)
          .tickFormat((d) => fmtYear(Number(d))),
      )
      .call((g) => g.selectAll('text').attr('font-size', 11).attr('fill', '#334155'));

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(6))
      .call((g) => g.selectAll('text').attr('font-size', 11).attr('fill', '#334155'));

    svg
      .append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -(H / 2))
      .attr('y', 16)
      .attr('text-anchor', 'middle')
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .attr('fill', '#475569')
      .text('New SNP Branches Formed / Century');
  }

  function renderCumChart(bins: number[], n: number) {
    const container = document.getElementById('ltt-cum-chart')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 500, 380);
    const H = 250;
    const m = { top: 18, right: 20, bottom: 34, left: 48 };

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const x = d3.scaleLinear().domain([bins[0], bins[n - 1]]).range([m.left, W - m.right]);
    const selected = seriesList.filter((s) => activeKeys.has(s.key));
    const yMax = Math.max(10, d3.max(selected, (s) => s.cumulative_clades[n - 1]) || 10);
    const y = d3.scaleLinear().domain([0, yMax * 1.08]).nice().range([H - m.bottom, m.top]);

    const lineGen = d3
      .line<number>()
      .x((_, i) => x(bins[i]))
      .y((v) => y(v))
      .curve(d3.curveMonotoneX);

    for (const s of selected) {
      svg
        .append('path')
        .datum(s.cumulative_clades.slice(0, n))
        .attr('d', lineGen)
        .attr('fill', 'none')
        .attr('stroke', s.color)
        .attr('stroke-width', s.key === 'ALL' ? 2.5 : 1.8);
    }

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(6)
          .tickFormat((d) => fmtYear(Number(d))),
      )
      .call((g) => g.selectAll('text').attr('font-size', 10));

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(5))
      .call((g) => g.selectAll('text').attr('font-size', 10));
  }

  showRawEl.addEventListener('change', render);
  showAncEl.addEventListener('change', render);
  cap1500El.addEventListener('change', render);
  window.addEventListener('resize', render);
  render();
}
