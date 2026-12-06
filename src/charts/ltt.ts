import * as d3 from 'd3';
import type { AtlasData, LttSeries } from '../types';

export function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return '—';
  if (y < 0) return `${Math.abs(Math.round(y))} BCE`;
  if (y === 0) return '1 CE';
  return `${Math.round(y)} CE`;
}

type SmoothMode = 'ci' | 'light' | 'raw';

const ERAS = [
  { start: -2900, end: -1600, label: 'Early/Mid Bronze Age (Únětice)', fill: 'rgba(217, 119, 6, 0.06)' },
  { start: -1400, end: -900, label: 'Late Bronze Age Trough', fill: 'rgba(100, 116, 139, 0.08)' },
  { start: -800, end: -250, label: 'Early/Mid Iron Age', fill: 'rgba(22, 163, 74, 0.05)' },
  { start: -250, end: 400, label: 'Roman Climate Optimum', fill: 'rgba(37, 99, 235, 0.06)' },
  { start: 400, end: 900, label: 'Migration / Early Medieval', fill: 'rgba(124, 58, 237, 0.06)' },
  { start: 900, end: 1500, label: 'High/Late Medieval', fill: 'rgba(15, 23, 42, 0.04)' },
];

function getCurveValues(s: LttSeries, mode: SmoothMode, n: number): number[] {
  if (mode === 'light') return s.light_smoothed_per_century.slice(0, n);
  if (mode === 'raw') return s.raw_per_century.slice(0, n);
  return s.ci_smoothed_per_century.slice(0, n);
}

export function initLttModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
) {
  const pillsEl = document.getElementById('ltt-pills')!;
  const showRawEl = document.getElementById('ltt-show-raw') as HTMLInputElement;
  const showAncEl = document.getElementById('ltt-show-ancient') as HTMLInputElement;
  const cap1500El = document.getElementById('ltt-cap-1500') as HTMLInputElement;
  const btnCi = document.getElementById('ltt-smooth-ci') as HTMLButtonElement | null;
  const btnLight = document.getElementById('ltt-smooth-light') as HTMLButtonElement | null;
  const btnRaw = document.getElementById('ltt-smooth-raw') as HTMLButtonElement | null;
  const badgeEl = document.getElementById('ltt-mode-badge');
  const nCladesEl = document.getElementById('ltt-n-clades');
  if (nCladesEl) nCladesEl.textContent = String(data.ltt.clades_plotted);

  let smoothMode: SmoothMode = 'ci';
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
  const idx300bc = data.ltt.bins.indexOf(-300);
  const idx100bc = data.ltt.bins.indexOf(-100);
  const idx300ad = data.ltt.bins.indexOf(300);
  const idx500ad = data.ltt.bins.indexOf(500);
  const idx800 = data.ltt.bins.indexOf(800);
  const idx1300 = data.ltt.bins.indexOf(1300);
  insightsEl.innerHTML = `
    <li><strong>Wave 1 — Early Bronze Age Radiation (2700–1600 BCE):</strong> Peaks at <strong>${allS.ci_smoothed_per_century[idx2000].toFixed(2)} CI-smoothed splits/century</strong> around 2000 BCE (${allS.cumulative_clades[data.ltt.bins.indexOf(-1500)]} cumulative branches by 1500 BCE), overlapping <em>Unterhautzenthal 28</em> (1950 BCE, Únětice Austria).</li>
    <li><strong>Late Bronze Age Bottleneck (1400–900 BCE):</strong> Diversification dips to a trough of <strong>${allS.ci_smoothed_per_century[idx1200].toFixed(2)} splits/century</strong> around 1200 BCE, mirroring the broader European Late Bronze Age contraction.</li>
    <li><strong>Roman Climate Optimum Pulse (250 BCE–250 CE):</strong> Raw clade splits jump sharply from <strong>${allS.raw_per_century[idx300bc]}</strong> at 300 BCE to <strong>${allS.raw_per_century[idx100bc]}</strong> at 100 BCE (staying elevated through 200 CE before dipping to <strong>${allS.raw_per_century[idx300ad]}</strong> at 300 CE). Because individual FTDNA 68% CIs average ~&plusmn;339 yr in this window, full-CI smoothing blurs this pulse — switch to <em>Light 100-yr (Pulses)</em> above to see it clearly.</li>
    <li><strong>Migration / Early Medieval Surge &amp; 1300 CE Dip:</strong> Raw splits peak at <strong>${allS.raw_per_century[idx500ad]}</strong> around 500 CE (CI-smoothed crest <strong>${allS.ci_smoothed_per_century[idx800].toFixed(2)}/c</strong> at 700–800 CE), then drop sharply at 1300 CE (<strong>${allS.raw_per_century[idx1300]}</strong> raw splits) before post-1500 CE modern Big Y ascertainment bias begins.</li>
  `;

  function setSmoothMode(mode: SmoothMode) {
    smoothMode = mode;
    btnCi?.classList.toggle('active', mode === 'ci');
    btnLight?.classList.toggle('active', mode === 'light');
    btnRaw?.classList.toggle('active', mode === 'raw');
    if (badgeEl) {
      badgeEl.textContent =
        mode === 'ci'
          ? "Gaussian kernel weighted by each clade's full 68% CI"
          : mode === 'light'
            ? 'Light 100-yr Gaussian kernel (reveals Roman Climate Optimum & 300 CE pulses)'
            : 'Un-smoothed point-estimate TMRCA counts per century';
    }
    render();
  }

  btnCi?.addEventListener('click', () => setSmoothMode('ci'));
  btnLight?.addEventListener('click', () => setSmoothMode('light'));
  btnRaw?.addEventListener('click', () => setSmoothMode('raw'));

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
      const vals = getCurveValues(s, smoothMode, n);
      for (let i = 0; i < n; i++) {
        yMax = Math.max(yMax, vals[i]);
        if (showRaw && s.key === 'ALL') yMax = Math.max(yMax, s.raw_per_century[i]);
      }
    }
    yMax = Math.max(yMax * 1.16, 5);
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
          .attr('font-size', 9.8)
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
        .attr('opacity', smoothMode === 'raw' ? 0.85 : 0.65)
        .attr('rx', 2)
        .on('mousemove', (ev, b) => {
          const i = bins.indexOf(b);
          showTip(
            ev,
            `<strong>${fmtYear(b)} century bin</strong><br/>Raw point TMRCAs (ALL): <b>${allS.raw_per_century[i]}</b><br/>Light 100-yr rate: <b>${allS.light_smoothed_per_century[i].toFixed(2)}</b> / century<br/>Full 68% CI rate: <b>${allS.ci_smoothed_per_century[i].toFixed(2)}</b> / century<br/>Cumulative clades: <b>${allS.cumulative_clades[i]}</b>`,
          );
        })
        .on('mouseleave', hideTip);
    }

    // Lines & subtle area for ALL
    const lineGen = d3
      .line<number>()
      .x((_, i) => x(bins[i]))
      .y((v) => y(v))
      .curve(smoothMode === 'raw' ? d3.curveLinear : d3.curveMonotoneX);

    for (const s of selected) {
      const vals = getCurveValues(s, smoothMode, n);
      if (s.key === 'ALL' && smoothMode !== 'raw') {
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
      const activeVals = getCurveValues(allS, smoothMode, n);
      const callouts =
        smoothMode === 'ci'
          ? [
              { yr: -2000, dx: 0, dy: -22, text: `Wave 1: 2000 BCE (${activeVals[bins.indexOf(-2000)]?.toFixed(1)}/c)` },
              { yr: -1200, dx: 0, dy: -20, text: `LBA Trough (${activeVals[bins.indexOf(-1200)]?.toFixed(1)}/c)` },
              { yr: 800, dx: -16, dy: -18, text: `Wave 2 Peak: 700–800 CE (${activeVals[bins.indexOf(800)]?.toFixed(1)}/c)` },
              { yr: 1300, dx: -22, dy: 28, text: `1300 CE dip (raw ${allS.raw_per_century[bins.indexOf(1300)]})` },
            ]
          : [
              { yr: -2000, dx: 0, dy: -20, text: `Early BA: 2000 BCE` },
              { yr: -1200, dx: 0, dy: -18, text: `LBA Trough` },
              { yr: -100, dx: -10, dy: -20, text: `Roman Optimum (raw ${allS.raw_per_century[bins.indexOf(-100)]})` },
              { yr: 300, dx: 0, dy: 22, text: `300 CE dip (${allS.raw_per_century[bins.indexOf(300)]})` },
              { yr: 500, dx: 12, dy: -16, text: `Migration peak (${allS.raw_per_century[bins.indexOf(500)]})` },
            ];
      const gCall = svg.append('g').style('pointer-events', 'none');
      for (const c of callouts) {
        const idx = bins.indexOf(c.yr);
        if (idx < 0) continue;
        const cx = x(c.yr);
        const cy = y(activeVals[idx]);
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
          .attr('font-size', 10.2)
          .attr('font-weight', 700)
          .attr('fill', '#0f172a')
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 3)
          .attr('paint-order', 'stroke')
          .text(c.text);
      }
    }

    // Ancient DNA pins along top rail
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
