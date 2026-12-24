import * as d3 from 'd3';
import type { AtlasData, CountryStat, MajorClade } from '../types';
import { fmtYear } from './ltt';

export function initGlobalGapModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
  onCompare?: (clade: string) => void,
) {
  const lookupSet = new Set(data.lookup.clades.map((c) => c.clade));
  const selectEl = document.getElementById('geo-clade-select') as HTMLSelectElement;
  const btnPrev = document.getElementById('mode-prev') as HTMLButtonElement;
  const btnPop = document.getElementById('mode-pop') as HTMLButtonElement;
  const btnRaw = document.getElementById('mode-raw') as HTMLButtonElement;
  const includeUsWrap = document.getElementById('geo-include-us-wrap') as HTMLElement | null;
  const includeUsChk = document.getElementById('geo-include-us') as HTMLInputElement | null;
  const howToReadEl = document.getElementById('geo-how-to-read');
  const titleEl = document.getElementById('geo-chart-title')!;
  const subEl = document.getElementById('geo-chart-sub')!;
  const footEl = document.getElementById('geo-chart-footnote');
  const tableBody = document.querySelector('#global-matrix-table tbody')!;

  let mode: 'prev' | 'pop' | 'raw' = 'prev';
  let includeUsDiaspora = false;
  let selectedCladeKey = data.major_clades[0]?.clade || 'R-S1194';

  const cladeMap = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));

  function fmtMen(n: number | null): string {
    if (n === null || n === undefined) return '—';
    if (n >= 1_000_000) return `~${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 10_000) return `~${Math.round(n / 1_000)}k`;
    if (n >= 1_000) return `~${(n / 1_000).toFixed(1)}k`;
    return `~${n.toLocaleString()}`;
  }

  function fmtAxisMen(v: number): string {
    if (v === 0) return '0';
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `${Math.round(v / 1_000)}k`;
    return String(v);
  }

  // Populate clade selector
  selectEl.innerHTML = data.major_clades
    .map((c) => {
      const indent = '\u00A0\u00A0'.repeat(Math.min(c.depth, 4));
      return `<option value="${c.clade}">${indent}${c.clade} (${c.global_bigy_testers.toLocaleString()} global)</option>`;
    })
    .join('');
  selectEl.value = selectedCladeKey;

  function pickCountries(clade: MajorClade): CountryStat[] {
    if (mode === 'prev') {
      const withDenom = clade.countries.filter((c) => c.prevalence_pct !== null && c.count >= 2);
      const list = withDenom.length >= 4
        ? withDenom
        : clade.countries.filter((c) => c.prevalence_pct !== null && c.count >= 1);
      return [...list]
        .sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0))
        .slice(0, 12);
    }
    if (mode === 'pop') {
      const eligible = clade.countries.filter(
        (c) => c.est_living_men !== null && c.count >= 1 && (includeUsDiaspora || !c.is_diaspora),
      );
      return [...eligible]
        .sort((a, b) => (b.est_living_men ?? 0) - (a.est_living_men ?? 0))
        .slice(0, 13);
    }
    return [...clade.countries]
      .filter((c) => c.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  }

  function renderGeoChart() {
    const clade = cladeMap.get(selectedCladeKey) || data.major_clades[0];
    if (!clade) return;

    if (includeUsWrap) {
      includeUsWrap.hidden = mode !== 'pop';
      includeUsWrap.style.display = mode === 'pop' ? '' : 'none';
    }

    const rows = pickCountries(clade);
    const usEntry = clade.countries.find((c) => c.is_diaspora && c.est_living_men !== null);
    const container = document.getElementById('geo-bar-chart')!;
    container.innerHTML = '';

    if (mode === 'prev') {
      titleEl.textContent = `${clade.clade} Adjusted Share by Country (${clade.global_bigy_testers.toLocaleString()} Global Kits)`;
      subEl.innerHTML =
        'Adjusted Share = (branch testers reporting country) &divide; (total FTDNA Y-DNA testers in that country). Cancels out per-country testing rates; whiskers show 95% Wilson confidence intervals.';
      if (howToReadEl) {
        howToReadEl.innerHTML =
          '<strong>How to read "Adjusted Share":</strong> Dividing by each country\'s total FTDNA testers cancels out huge per-capita testing gaps ' +
          '(Ireland tests <strong>4,238 kits/M</strong> vs. UK <strong>850/M</strong>, Netherlands <strong>131/M</strong>, France <strong>97/M</strong>, Belgium <strong>73/M</strong>). ' +
          '<strong>1.58% in the Netherlands</strong> is ~3&times; higher than the UK (0.51%). Horizontal whiskers show the <strong>95% confidence range</strong> — wider bars mean smaller sample sizes (like Belgium, <em>n</em>=11).';
      }
      if (footEl) {
        footEl.innerHTML =
          '<strong>Hover any bar</strong> to see exact 95% confidence bounds and each country\'s FTDNA testing rate (kits per million people). ' +
          'Note: countries are self-reported Earliest Known Ancestors (often diaspora-heavy for UK/Ireland/Germany).';
      }
    } else if (mode === 'pop') {
      titleEl.textContent = `${clade.clade} Estimated Living Male Carriers (${includeUsDiaspora ? 'Europe + US Diaspora' : 'European Countries'})`;
      subEl.innerHTML =
        'Est. Living Men = Adjusted Share (%) &times; national male population (~50% of total pop). Accounts for <strong>both</strong> per-country testing rates and country population size; whiskers show 95% CI.';
      if (howToReadEl) {
        howToReadEl.innerHTML =
          '<strong>How to read "Est. Living Men":</strong> This multiplies each country\'s testing-adjusted share by its male population to estimate where the largest <em>total numbers</em> of living carriers reside. ' +
          'For R-S1194 overall, <strong>Germany (~275k)</strong>, <strong>UK (~173k)</strong>, and <strong>France (~165k)</strong> lead Europe (France jumps from 32 raw kits to #3 because it tests at only 97 kits/M), ' +
          'while heavily tested <strong>Ireland (4,238/M)</strong> drops to ~6.1k living men.';
      }
      if (footEl) {
        const usNote = usEntry
          ? `<strong>US Diaspora note:</strong> United States (${usEntry.count.toLocaleString()} kits listing US as earliest known ancestor, ${usEntry.tests_per_million?.toFixed(0)}/M) yields a rough diaspora estimate of <strong>${fmtMen(usEntry.est_living_men)}</strong> living men (${fmtMen(usEntry.est_living_men_low)}–${fmtMen(usEntry.est_living_men_high)}) — separated from European homelands by default because ~66% of testers leave origin blank or enter a European country.`
          : '<strong>Caveat:</strong> Small-sample countries (wide whiskers) and legally restricted testing markets (like France) carry extra regional sampling uncertainty.';
        footEl.innerHTML = `${usNote} <span class="muted">Populations: UN/Eurostat 2024–25; male share ~50%.</span>`;
      }
    } else {
      titleEl.textContent = `${clade.clade} Raw Tester Headcount by Country (${clade.global_known_origin.toLocaleString()} with Country Listed)`;
      subEl.innerHTML =
        'Unadjusted headcounts strongly favor countries with high per-capita DNA testing rates (Ireland 4,238/M, Sweden 1,167/M, UK 850/M) over under-tested continental countries (France 97/M, Belgium 73/M).';
      if (howToReadEl) {
        howToReadEl.innerHTML =
          '<strong>How to read "Raw Headcount":</strong> This is simply the unadjusted count of kits listing each Earliest Known Ancestor country. ' +
          'Hover any bar to see that country\'s <strong>FTDNA testing rate per million people</strong> — switch to <em>Adjusted Share</em> or <em>Est. Living Men</em> to remove testing-volume distortion.';
      }
      if (footEl) {
        footEl.innerHTML =
          '<strong>Note:</strong> England and Scotland appear separately alongside United Kingdom in FTDNA raw country lists, whereas Adjusted Share and Est. Living Men use sovereign-country FTDNA denominators (no double-counting).';
      }
    }

    if (rows.length === 0) {
      container.innerHTML = '<p class="muted">No country-level denominator data available for this clade.</p>';
      return;
    }

    const showWhiskers = mode === 'prev' || mode === 'pop';
    const W = Math.max(container.clientWidth || 520, 280);
    const rowH = 26;
    const m = { top: showWhiskers ? 24 : 10, right: 126, bottom: 32, left: 122 };
    const H = Math.max(rows.length * rowH + m.top + m.bottom, 220);

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const valOf = (d: CountryStat) => {
      if (mode === 'prev') return d.prevalence_pct ?? 0;
      if (mode === 'pop') return d.est_living_men ?? 0;
      return d.count;
    };
    const lowOf = (d: CountryStat) => {
      if (mode === 'prev') return d.prevalence_ci95_low ?? valOf(d);
      if (mode === 'pop') return d.est_living_men_low ?? valOf(d);
      return valOf(d);
    };
    const highOf = (d: CountryStat) => {
      if (mode === 'prev') return d.prevalence_ci95_high ?? valOf(d);
      if (mode === 'pop') return d.est_living_men_high ?? valOf(d);
      return valOf(d);
    };

    const xMax = d3.max(rows, (d) => (showWhiskers ? Math.max(valOf(d), highOf(d)) : valOf(d))) || 1;
    const x = d3.scaleLinear().domain([0, xMax * 1.06]).nice().range([m.left, W - m.right]);
    const y = d3
      .scaleBand<string>()
      .domain(rows.map((d) => d.country))
      .range([m.top, H - m.bottom])
      .padding(0.24);

    if (showWhiskers) {
      const lg = svg.append('g').attr('transform', `translate(${m.left}, 11)`);
      lg.append('line').attr('x1', 0).attr('x2', 18).attr('y1', -3).attr('y2', -3).attr('stroke', '#0f172a').attr('stroke-width', 1.6);
      lg.append('line').attr('x1', 0).attr('x2', 0).attr('y1', -7).attr('y2', 1).attr('stroke', '#0f172a').attr('stroke-width', 1.6);
      lg.append('line').attr('x1', 18).attr('x2', 18).attr('y1', -7).attr('y2', 1).attr('stroke', '#0f172a').attr('stroke-width', 1.6);
      lg.append('text')
        .attr('x', 24)
        .attr('y', 0)
        .attr('font-size', 10)
        .attr('fill', '#475569')
        .text('95% Wilson confidence range (wider = smaller sample size)');
    }

    // Subtle vertical gridlines
    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(5)
          .tickSize(-(H - m.top - m.bottom))
          .tickFormat(() => ''),
      )
      .call((g) => g.select('.domain').remove())
      .call((g) => g.selectAll('line').attr('stroke', '#e2e8f0').attr('stroke-dasharray', '2,3'));

    const fillColor = clade.clade === 'R-S1194' ? '#1d4ed8' : clade.color || '#1d4ed8';

    const buildTooltip = (d: CountryStat) => {
      const denomStr = d.ftdna_denominator ? d.ftdna_denominator.toLocaleString() : '—';
      const prevStr = d.prevalence_pct !== null ? `${d.prevalence_pct.toFixed(3)}%` : '—';
      const prevCiStr =
        d.prevalence_ci95_low !== null && d.prevalence_ci95_high !== null
          ? ` <span style="color:#94a3b8;">(95% CI: ${d.prevalence_ci95_low.toFixed(2)}%–${d.prevalence_ci95_high.toFixed(2)}%)</span>`
          : '';
      const estStr =
        d.est_living_men !== null
          ? `<br/>Est. living male carriers: <strong>${fmtMen(d.est_living_men)}</strong> <span style="color:#94a3b8;">(${fmtMen(d.est_living_men_low)}–${fmtMen(d.est_living_men_high)})</span>`
          : '';
      const rateStr =
        d.tests_per_million !== null
          ? `<br/>FTDNA testing rate: <strong>${Math.round(d.tests_per_million).toLocaleString()} kits / 1M pop</strong>${d.pop_millions ? ` (pop. ${d.pop_millions.toFixed(1)}M)` : ''}`
          : '';
      const diasporaTag = d.is_diaspora ? ' <span style="color:#cbd5e1;">(diaspora bucket)</span>' : '';
      const enrichStr =
        d.enrichment_vs_s1194 !== null && clade.clade !== 'R-S1194'
          ? `<br/>Enrichment vs. R-S1194: <strong>${d.enrichment_vs_s1194.toFixed(2)}&times;</strong>`
          : '';
      return `<strong>${d.country}</strong>${diasporaTag} (${clade.clade})<br/>
        Adjusted share: <strong>${prevStr}</strong>${prevCiStr}${estStr}${rateStr}<br/>
        Clade testers: <strong>${d.count.toLocaleString()}</strong> of ${denomStr} FTDNA country kits (${d.share_of_known_pct.toFixed(1)}% of known)${enrichStr}`;
    };

    svg
      .selectAll('rect.bar')
      .data(rows)
      .join('rect')
      .attr('class', 'bar')
      .attr('x', m.left)
      .attr('y', (d) => y(d.country)!)
      .attr('width', (d) => Math.max(2, x(valOf(d)) - m.left))
      .attr('height', y.bandwidth())
      .attr('rx', 3)
      .attr('fill', (d) => (mode === 'pop' && d.is_diaspora ? '#64748b' : fillColor))
      .attr('fill-opacity', (d) => (mode === 'pop' && d.is_diaspora ? 0.65 : 0.85))
      .attr('stroke', (d) => (mode === 'pop' && d.is_diaspora ? '#334155' : 'none'))
      .attr('stroke-dasharray', (d) => (mode === 'pop' && d.is_diaspora ? '4,3' : null))
      .style('cursor', 'pointer')
      .on('mousemove', (ev, d) => showTip(ev, buildTooltip(d)))
      .on('mouseleave', hideTip);

    // 95% Wilson CI whiskers in Adjusted Share and Est. Living Men modes
    if (showWhiskers) {
      const gCi = svg.append('g').attr('class', 'ci-whiskers').style('pointer-events', 'none');
      const capHalf = Math.min(4.5, y.bandwidth() * 0.28);

      gCi
        .selectAll('line.ci-stem')
        .data(rows)
        .join('line')
        .attr('class', 'ci-stem')
        .attr('x1', (d) => x(lowOf(d)))
        .attr('x2', (d) => x(highOf(d)))
        .attr('y1', (d) => y(d.country)! + y.bandwidth() / 2)
        .attr('y2', (d) => y(d.country)! + y.bandwidth() / 2)
        .attr('stroke', '#0f172a')
        .attr('stroke-opacity', 0.72)
        .attr('stroke-width', 1.6);

      gCi
        .selectAll('line.ci-cap-lo')
        .data(rows)
        .join('line')
        .attr('class', 'ci-cap-lo')
        .attr('x1', (d) => x(lowOf(d)))
        .attr('x2', (d) => x(lowOf(d)))
        .attr('y1', (d) => y(d.country)! + y.bandwidth() / 2 - capHalf)
        .attr('y2', (d) => y(d.country)! + y.bandwidth() / 2 + capHalf)
        .attr('stroke', '#0f172a')
        .attr('stroke-opacity', 0.72)
        .attr('stroke-width', 1.5);

      gCi
        .selectAll('line.ci-cap-hi')
        .data(rows)
        .join('line')
        .attr('class', 'ci-cap-hi')
        .attr('x1', (d) => x(highOf(d)))
        .attr('x2', (d) => x(highOf(d)))
        .attr('y1', (d) => y(d.country)! + y.bandwidth() / 2 - capHalf)
        .attr('y2', (d) => y(d.country)! + y.bandwidth() / 2 + capHalf)
        .attr('stroke', '#0f172a')
        .attr('stroke-opacity', 0.72)
        .attr('stroke-width', 1.5);
    }

    // Value labels positioned cleanly past bar (and past upper CI whisker when shown)
    svg
      .selectAll('text.val-lbl')
      .data(rows)
      .join('text')
      .attr('class', 'val-lbl')
      .attr('x', (d) => x(showWhiskers ? Math.max(valOf(d), highOf(d)) : valOf(d)) + 7)
      .attr('y', (d) => y(d.country)! + y.bandwidth() / 2)
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 10.8)
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .attr('fill', '#334155')
      .text((d) => {
        if (mode === 'prev') return `${(d.prevalence_pct ?? 0).toFixed(2)}% (n=${d.count})`;
        if (mode === 'pop') return `${fmtMen(d.est_living_men)} (n=${d.count})`;
        return `${d.count.toLocaleString()} (${d.share_of_known_pct.toFixed(1)}%)`;
      });

    // Axes
    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(
        d3
          .axisLeft(y)
          .tickSize(0)
          .tickFormat((c) => (mode === 'pop' && c === 'United States' ? 'United States*' : c)),
      )
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) =>
        g
          .selectAll('text')
          .attr('font-size', 11.5)
          .attr('font-weight', 600)
          .attr('fill', '#1e293b')
          .attr('dx', -6),
      );

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(5)
          .tickFormat((d) => {
            if (mode === 'prev') return `${Number(d).toFixed(1)}%`;
            if (mode === 'pop') return fmtAxisMen(Number(d));
            return String(d);
          }),
      )
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) => g.selectAll('text').attr('font-size', 10.5).attr('fill', '#64748b'));
  }

  function renderGapChart() {
    const container = document.getElementById('gap-chart')!;
    container.innerHTML = '';

    // Focus on actionable major subclades (non-root) sorted by missing Big Y descending
    const focusKeys = [
      'R-S6868',
      'R-S15363',
      'R-BY755',
      'R-A8039',
      'R-A8472',
      'R-Y126578',
      'R-FGC71677',
      'R-BY38950',
      'R-BY155305',
      'R-FTA36479',
    ];
    const items = focusKeys
      .map((k) => cladeMap.get(k))
      .filter((c): c is MajorClade => Boolean(c))
      .sort((a, b) => b.global_bigy_testers - a.global_bigy_testers);

    const W = Math.max(container.clientWidth || 520, 280);
    const rowH = 29;
    const m = { top: 28, right: 120, bottom: 32, left: 100 };
    const H = items.length * rowH + m.top + m.bottom;

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    // Legend at top
    const lg = svg.append('g').attr('transform', `translate(${m.left}, 12)`);
    lg.append('rect').attr('width', 11).attr('height', 11).attr('rx', 2).attr('y', -9).attr('fill', '#1d4ed8');
    lg.append('text').attr('x', 16).attr('y', 0).attr('font-size', 10.5).attr('fill', '#334155').text('In R-S1194 Project');
    lg.append('rect').attr('x', 135).attr('width', 11).attr('height', 11).attr('rx', 2).attr('y', -9).attr('fill', '#cbd5e1');
    lg.append('text').attr('x', 151).attr('y', 0).attr('font-size', 10.5).attr('fill', '#334155').text('Global Big Y Not Yet in Project');

    const xMax = d3.max(items, (d) => d.global_bigy_testers) || 1;
    const x = d3.scaleLinear().domain([0, xMax * 1.05]).nice().range([m.left, W - m.right]);
    const y = d3
      .scaleBand<string>()
      .domain(items.map((d) => d.clade))
      .range([m.top, H - m.bottom])
      .padding(0.26);

    // Subtle grid
    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(5)
          .tickSize(-(H - m.top - m.bottom))
          .tickFormat(() => ''),
      )
      .call((g) => g.select('.domain').remove())
      .call((g) => g.selectAll('line').attr('stroke', '#e2e8f0').attr('stroke-dasharray', '2,3'));

    // Total global bar (background = missing + in-project)
    svg
      .selectAll('rect.global-bar')
      .data(items)
      .join('rect')
      .attr('class', 'global-bar')
      .attr('x', m.left)
      .attr('y', (d) => y(d.clade)!)
      .attr('width', (d) => Math.max(2, x(d.global_bigy_testers) - m.left))
      .attr('height', y.bandwidth())
      .attr('rx', 3)
      .attr('fill', '#cbd5e1')
      .style('cursor', 'pointer')
      .on('click', (_ev, d) => {
        selectedCladeKey = d.clade;
        selectEl.value = d.clade;
        renderGeoChart();
      })
      .on('mousemove', (ev, d) => {
        showTip(
          ev,
          `<strong>${d.clade}</strong> (TMRCA ${fmtYear(d.tmrca_mean)})<br/>
           Global Big Y testers: <strong>${d.global_bigy_testers.toLocaleString()}</strong><br/>
           In R-S1194 project: <strong>${d.project_bigy_kits.toLocaleString()}</strong> (${d.project_coverage_pct.toFixed(1)}%)<br/>
           Unrecruited Big Y: <strong>${d.missing_bigy_estimate.toLocaleString()}</strong><br/>
           <em>Click bar to inspect country prevalence</em>`,
        );
      })
      .on('mouseleave', hideTip);

    // In-project bar overlaid on left
    svg
      .selectAll('rect.proj-bar')
      .data(items)
      .join('rect')
      .attr('class', 'proj-bar')
      .attr('x', m.left)
      .attr('y', (d) => y(d.clade)!)
      .attr('width', (d) => Math.max(2, x(d.project_bigy_kits) - m.left))
      .attr('height', y.bandwidth())
      .attr('rx', 3)
      .attr('fill', (d) => d.color || '#1d4ed8')
      .style('pointer-events', 'none');

    // Labels: in/global (cov%)
    svg
      .selectAll('text.gap-lbl')
      .data(items)
      .join('text')
      .attr('class', 'gap-lbl')
      .attr('x', (d) => x(d.global_bigy_testers) + 6)
      .attr('y', (d) => y(d.clade)! + y.bandwidth() / 2)
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 10.8)
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .attr('fill', (d) => (d.project_coverage_pct < 12 ? '#b91c1c' : '#334155'))
      .attr('font-weight', (d) => (d.project_coverage_pct < 12 ? 700 : 500))
      .text((d) => `${d.project_bigy_kits}/${d.global_bigy_testers} (${d.project_coverage_pct.toFixed(1)}%)`);

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).tickSize(0))
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) =>
        g
          .selectAll('text')
          .attr('font-size', 11)
          .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
          .attr('font-weight', 700)
          .attr('fill', '#1e293b')
          .attr('dx', -6),
      );

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).ticks(5))
      .call((g) => g.select('.domain').attr('stroke', '#cbd5e1'))
      .call((g) => g.selectAll('text').attr('font-size', 10.5).attr('fill', '#64748b'));
  }

  function renderMatrix() {
    tableBody.innerHTML = data.major_clades
      .map((c) => {
        const indent = '&nbsp;&nbsp;'.repeat(Math.min(c.depth, 5));
        const ciStr =
          c.tmrca_oldest !== null && c.tmrca_youngest !== null
            ? `<span class="muted">(${fmtYear(c.tmrca_oldest)}–${fmtYear(c.tmrca_youngest)})</span>`
            : '';
        const top3 = [...c.countries]
          .filter((x) => x.prevalence_pct !== null && x.count >= 1)
          .sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0))
          .slice(0, 3)
          .map((x) => `${x.country} <code>${x.prevalence_pct!.toFixed(2)}%</code>`)
          .join(', ');
        const lowCovClass = c.project_coverage_pct < 12 && c.global_bigy_testers >= 100 ? 'badge-accent' : 'badge-neutral';
        return `
          <tr class="clickable" data-clade="${c.clade}">
            <td>
              ${indent}<span class="clade-tag"><span class="legend-dot" style="background:${c.color}"></span><a href="${c.discover_url}" target="_blank" rel="noopener">${c.clade}</a></span>
              <div class="muted" style="margin-top:2px;font-size:0.74rem;">${lookupSet.has(c.clade) ? `<a href="./clade/${encodeURIComponent(c.clade)}/">Clade page</a>` : ''}${lookupSet.has(c.clade) && onCompare ? ' &middot; ' : ''}${onCompare ? `<button type="button" class="clade-link-btn" data-compare="${c.clade}" style="font-size:0.74rem;">Compare</button>` : ''}</div>
            </td>
            <td><strong>${fmtYear(c.tmrca_mean)}</strong> ${ciStr}</td>
            <td><strong>${c.global_bigy_testers.toLocaleString()}</strong></td>
            <td>${c.project_bigy_kits.toLocaleString()}</td>
            <td><span class="${lowCovClass}">${c.project_coverage_pct.toFixed(1)}%</span></td>
            <td>${c.missing_bigy_estimate.toLocaleString()}</td>
            <td>${top3 || '—'}</td>
          </tr>
        `;
      })
      .join('');

    tableBody.querySelectorAll('tr.clickable').forEach((tr) => {
      tr.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).closest('a, button')) return;
        const cladeKey = (tr as HTMLElement).dataset.clade;
        if (!cladeKey) return;
        selectedCladeKey = cladeKey;
        selectEl.value = cladeKey;
        renderGeoChart();
        document.getElementById('geo-bar-chart')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
    tableBody.querySelectorAll<HTMLButtonElement>('button[data-compare]').forEach((btn) => {
      btn.addEventListener('click', () => onCompare?.(btn.dataset.compare!));
    });
  }

  function renderHeatmap() {
    const container = document.getElementById('geo-heatmap');
    if (!container) return;
    container.innerHTML = '';

    const branchKeys = [
      'R-A8039',
      'R-A8472',
      'R-Y126578',
      'R-S6868',
      'R-S1211',
      'R-FGC71677',
      'R-S15363',
      'R-BY755',
      'R-BY155305',
      'R-BY38950',
    ];
    const branches = branchKeys.map((k) => cladeMap.get(k)).filter((c): c is MajorClade => Boolean(c));
    const cols = [
      'Netherlands',
      'Belgium',
      'Denmark',
      'Switzerland',
      'Germany',
      'France',
      'United Kingdom',
      'Ireland',
      'Norway',
      'United States',
    ];

    const W = Math.max(container.clientWidth || 920, 680);
    const cellH = 30;
    const m = { top: 52, right: 20, bottom: 18, left: 108 };
    const H = branches.length * cellH + m.top + m.bottom;

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('min-width', '680px')
      .style('width', '100%')
      .style('height', 'auto');

    const x = d3.scaleBand<string>().domain(cols).range([m.left, W - m.right]).padding(0.08);
    const y = d3.scaleBand<string>().domain(branches.map((b) => b.clade)).range([m.top, H - m.bottom]).padding(0.12);

    const colorScale = (enr: number | null, cnt: number) => {
      if (cnt === 0 || enr === null) return '#f8fafc';
      if (enr >= 3.0) return '#1d4ed8';
      if (enr >= 2.0) return '#3b82f6';
      if (enr >= 1.35) return '#93c5fd';
      if (enr >= 0.75) return '#e2e8f0';
      return '#f1f5f9';
    };

    const textColor = (enr: number | null, cnt: number) => {
      if (cnt === 0 || enr === null) return '#cbd5e1';
      return enr >= 2.0 ? '#ffffff' : '#0f172a';
    };

    // Column headers
    svg
      .selectAll('text.col-hdr')
      .data(cols)
      .join('text')
      .attr('class', 'col-hdr')
      .attr('x', (c) => x(c)! + x.bandwidth() / 2)
      .attr('y', m.top - 12)
      .attr('text-anchor', 'middle')
      .attr('font-size', 10.8)
      .attr('font-weight', 700)
      .attr('fill', '#334155')
      .text((c) => (c === 'United Kingdom' ? 'UK' : c === 'United States' ? 'USA' : c === 'Switzerland' ? 'Switz.' : c === 'Netherlands' ? 'Neth.' : c));

    // Row labels
    svg
      .selectAll('text.row-hdr')
      .data(branches)
      .join('text')
      .attr('class', 'row-hdr')
      .attr('x', m.left - 10)
      .attr('y', (b) => y(b.clade)! + y.bandwidth() / 2)
      .attr('text-anchor', 'end')
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 11)
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .attr('font-weight', 700)
      .attr('fill', '#0f172a')
      .style('cursor', 'pointer')
      .text((b) => b.clade)
      .on('click', (_ev, b) => {
        selectClade(b.clade);
        document.getElementById('geo-bar-chart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });

    // Cells
    const cells: { branch: MajorClade; country: string; stat: CountryStat | undefined }[] = [];
    for (const b of branches) {
      const byC = new Map(b.countries.map((c) => [c.country, c]));
      for (const col of cols) {
        cells.push({ branch: b, country: col, stat: byC.get(col) });
      }
    }

    const gCells = svg.append('g');
    gCells
      .selectAll('rect.hm-cell')
      .data(cells)
      .join('rect')
      .attr('class', 'hm-cell')
      .attr('x', (d) => x(d.country)!)
      .attr('y', (d) => y(d.branch.clade)!)
      .attr('width', x.bandwidth())
      .attr('height', y.bandwidth())
      .attr('rx', 4)
      .attr('fill', (d) => colorScale(d.stat?.enrichment_vs_s1194 ?? null, d.stat?.count ?? 0))
      .attr('stroke', '#e2e8f0')
      .attr('stroke-width', 0.8)
      .style('cursor', 'pointer')
      .on('click', (_ev, d) => {
        selectClade(d.branch.clade);
        document.getElementById('geo-bar-chart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      })
      .on('mousemove', (ev, d) => {
        const cnt = d.stat?.count ?? 0;
        const enr = d.stat?.enrichment_vs_s1194;
        const prev = d.stat?.prevalence_pct;
        const denom = d.stat?.ftdna_denominator;
        const msg =
          cnt === 0
            ? `<strong>${d.branch.clade} in ${d.country}</strong><br/>No testers reporting this country yet (of ${d.branch.global_bigy_testers} global Big Y kits).`
            : `<strong>${d.branch.clade} in ${d.country}</strong><br/>
               Enrichment vs. R-S1194 average: <strong>${enr !== null && enr !== undefined ? enr.toFixed(2) + '&times;' : '—'}</strong><br/>
               Testers: <strong>${cnt}</strong> (prevalence ${prev !== null && prev !== undefined ? prev.toFixed(3) + '%' : '—'}${denom ? ` of ${denom.toLocaleString()}` : ''})<br/>
               <em>Click to inspect ${d.branch.clade} bar chart</em>`;
        showTip(ev, msg);
      })
      .on('mouseleave', hideTip);

    gCells
      .selectAll('text.hm-val')
      .data(cells)
      .join('text')
      .attr('class', 'hm-val')
      .attr('x', (d) => x(d.country)! + x.bandwidth() / 2)
      .attr('y', (d) => y(d.branch.clade)! + y.bandwidth() / 2)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 10.5)
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .attr('font-weight', (d) => ((d.stat?.enrichment_vs_s1194 ?? 0) >= 1.35 ? 700 : 500))
      .attr('fill', (d) => textColor(d.stat?.enrichment_vs_s1194 ?? null, d.stat?.count ?? 0))
      .style('pointer-events', 'none')
      .text((d) => {
        const cnt = d.stat?.count ?? 0;
        const enr = d.stat?.enrichment_vs_s1194;
        if (cnt === 0 || enr === null || enr === undefined) return '—';
        return `${enr.toFixed(1)}×`;
      });
  }

  function render() {
    renderGeoChart();
    renderGapChart();
    renderHeatmap();
  }

  selectEl.addEventListener('change', () => {
    selectedCladeKey = selectEl.value;
    renderGeoChart();
  });

  function setMode(next: 'prev' | 'pop' | 'raw') {
    mode = next;
    btnPrev.classList.toggle('active', mode === 'prev');
    btnPop.classList.toggle('active', mode === 'pop');
    btnRaw.classList.toggle('active', mode === 'raw');
    renderGeoChart();
  }

  btnPrev.addEventListener('click', () => setMode('prev'));
  btnPop.addEventListener('click', () => setMode('pop'));
  btnRaw.addEventListener('click', () => setMode('raw'));

  includeUsChk?.addEventListener('change', () => {
    includeUsDiaspora = Boolean(includeUsChk.checked);
    renderGeoChart();
  });

  function selectClade(cladeKey: string) {
    if (!cladeMap.has(cladeKey)) return;
    selectedCladeKey = cladeKey;
    selectEl.value = cladeKey;
    renderGeoChart();
  }

  window.addEventListener('resize', render);
  renderMatrix();
  render();

  return { render, selectClade };
}
