import * as d3 from 'd3';
import type { AtlasData, PhyloNode } from '../types';
import { fmtYear } from './ltt';

type ColorMode = 'branch' | 'era' | 'bottleneck';

function eraColor(tmrca: number | null): string {
  if (tmrca === null) return '#94a3b8';
  if (tmrca <= -1500) return '#d97706'; // Early/Mid Bronze Age
  if (tmrca <= -800) return '#ca8a04';  // Late Bronze Age
  if (tmrca <= -250) return '#16a34a';  // Early/Mid Iron Age
  if (tmrca <= 400) return '#2563eb';   // Roman Era / Optimum
  if (tmrca <= 950) return '#7c3aed';   // Migration / Early Medieval
  return '#475569';                      // High Medieval / Modern
}

function bottleneckColor(yrs: number | null): string {
  if (yrs === null) return '#cbd5e1';
  if (yrs >= 3000) return '#b91c1c';
  if (yrs >= 2000) return '#dc2626';
  if (yrs >= 1200) return '#ea580c';
  if (yrs >= 600) return '#f59e0b';
  if (yrs >= 250) return '#3b82f6';
  return '#94a3b8';
}

interface HierarchyDatum extends PhyloNode {
  own_weight: number;
}

export function initPhyloExplorerModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
  onCompare?: (clade: string) => void,
) {
  const nodes = data.phylogeny.nodes;
  const nodeMap = new Map<string, PhyloNode>(nodes.map((n) => [n.clade, n]));
  const lookupSet = new Set(data.lookup.clades.map((c) => c.clade));

  // Compute non-double-counted leaf weight for D3 partition
  const directChildrenSum = new Map<string, number>();
  for (const n of nodes) {
    if (n.parent) {
      directChildrenSum.set(n.parent, (directChildrenSum.get(n.parent) || 0) + n.testers);
    }
  }
  const hData: HierarchyDatum[] = nodes.map((n) => {
    const childSum = directChildrenSum.get(n.clade) || 0;
    // If leaf, use its full testers; if internal, use basal-only remainder (min 0)
    const own = n.child_count === 0 ? Math.max(1, n.testers) : Math.max(0, n.testers - childSum);
    return { ...n, own_weight: own };
  });

  const root = d3
    .stratify<HierarchyDatum>()
    .id((d) => d.clade)
    .parentId((d) => d.parent)(hData)
    .sum((d) => d.own_weight)
    .sort((a, b) => (b.value || 0) - (a.value || 0));

  const partitionRoot = d3.partition<HierarchyDatum>().size([2 * Math.PI, root.height + 1])(root);
  const allPartNodes = partitionRoot.descendants();
  const partByClade = new Map(allPartNodes.map((p) => [p.data.clade, p]));

  let focusNode = partitionRoot;
  let colorMode: ColorMode = 'branch';

  const btnBranch = document.getElementById('phylo-color-branch') as HTMLButtonElement | null;
  const btnEra = document.getElementById('phylo-color-era') as HTMLButtonElement | null;
  const btnBot = document.getElementById('phylo-color-bottleneck') as HTMLButtonElement | null;
  const breadcrumbEl = document.getElementById('phylo-breadcrumb')!;
  const legendEl = document.getElementById('phylo-legend')!;
  const detailEl = document.getElementById('phylo-detail')!;

  function getFill(n: PhyloNode): string {
    if (colorMode === 'era') return eraColor(n.tmrca_mean);
    if (colorMode === 'bottleneck') return bottleneckColor(n.bottleneck_yrs);
    return n.color;
  }

  function renderLegend() {
    if (colorMode === 'era') {
      legendEl.innerHTML = [
        ['#d97706', 'Early/Mid Bronze (≤1500 BCE)'],
        ['#ca8a04', 'Late Bronze (1500–800 BCE)'],
        ['#16a34a', 'Iron Age (800–250 BCE)'],
        ['#2563eb', 'Roman Era (250 BCE–400 CE)'],
        ['#7c3aed', 'Migration / Early Med. (400–950 CE)'],
        ['#475569', 'High Med. / Modern (>950 CE)'],
      ]
        .map(([c, l]) => `<span class="legend-item"><span class="legend-dot" style="background:${c}"></span>${l}</span>`)
        .join('');
    } else if (colorMode === 'bottleneck') {
      legendEl.innerHTML = [
        ['#b91c1c', '≥3,000 yr unbroken block'],
        ['#dc2626', '2,000–2,999 yr'],
        ['#ea580c', '1,200–1,999 yr'],
        ['#f59e0b', '600–1,199 yr'],
        ['#3b82f6', '250–599 yr'],
        ['#94a3b8', '<250 yr'],
      ]
        .map(([c, l]) => `<span class="legend-item"><span class="legend-dot" style="background:${c}"></span>${l}</span>`)
        .join('');
    } else {
      legendEl.innerHTML = data.ancient.buckets
        .slice(0, 7)
        .map((b) => `<span class="legend-item"><span class="legend-dot" style="background:${b.color}"></span>${b.label}</span>`)
        .join('');
    }
  }

  function renderDetail(n: PhyloNode) {
    const share = ((n.testers / Math.max(1, data.meta.global_bigy_testers)) * 100).toFixed(1);
    const botLabel =
      n.bottleneck_yrs !== null
        ? `${n.bottleneck_yrs.toLocaleString()} years (${fmtYear(n.formed_mean)} &rarr; ${fmtYear(n.tmrca_mean)})`
        : '—';
    const rateNote =
      n.bottleneck_yrs && n.variants_count > 0
        ? ` (~${Math.round(n.bottleneck_yrs / n.variants_count)} yrs/SNP)`
        : '';

    detailEl.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.4rem;">
        <h3><code>${n.clade}</code></h3>
        <span class="badge-neutral">${n.testers.toLocaleString()} global Big Y (${share}%)</span>
      </div>
      <div class="detail-kv">
        <span>Parent Branch</span><span>${n.parent ? `<code>${n.parent}</code>` : 'Root (R-S1194)'}</span>
        <span>Formed &rarr; Shared Ancestor</span><span><strong>${fmtYear(n.formed_mean)}</strong> &rarr; <strong>${fmtYear(n.tmrca_mean)}</strong></span>
        <span>Years Without Split</span><span><strong>${botLabel}</strong></span>
        <span>Defining SNPs</span><span><strong>${n.variants_count}</strong> mutations${rateNote}</span>
        <span>Direct Child Branches</span><span><strong>${n.child_count}</strong>${n.child_count >= 4 ? ' <span class="badge-accent">Founder Starburst</span>' : ''}</span>
        <span>Tree Depth</span><span>Level ${n.depth} below R-S1194</span>
      </div>
      <div style="margin-top:0.65rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
        ${n.parent ? `<button type="button" id="phylo-zoom-parent" class="btn-secondary">&uarr; Zoom Out to ${n.parent}</button>` : ''}
        ${n.clade !== 'R-S1194' ? '<button type="button" id="phylo-zoom-root" class="btn-ghost">Reset to R-S1194</button>' : ''}
        ${lookupSet.has(n.clade) ? `<a class="btn-secondary" href="./clade/${encodeURIComponent(n.clade)}/">Clade page</a>` : ''}
        ${onCompare ? '<button type="button" id="phylo-compare-btn" class="btn-ghost">Compare MRCA</button>' : ''}
        <a class="btn-ghost" href="${n.discover_url}" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
      </div>
    `;

    document.getElementById('phylo-zoom-parent')?.addEventListener('click', () => {
      if (n.parent) zoomToClade(n.parent);
    });
    document.getElementById('phylo-zoom-root')?.addEventListener('click', () => zoomToClade('R-S1194'));
    document.getElementById('phylo-compare-btn')?.addEventListener('click', () => onCompare?.(n.clade));
  }

  function renderBreadcrumb() {
    const chain = focusNode.ancestors().reverse();
    breadcrumbEl.innerHTML = chain
      .map((p, i) => {
        const isLast = i === chain.length - 1;
        return isLast
          ? `<strong><code>${p.data.clade}</code></strong> <span class="muted">(${p.data.testers.toLocaleString()} testers)</span>`
          : `<button type="button" class="crumb-btn" data-clade="${p.data.clade}">${p.data.clade}</button> <span class="muted">&rsaquo;</span> `;
      })
      .join('');
    breadcrumbEl.querySelectorAll<HTMLButtonElement>('.crumb-btn').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.clade) zoomToClade(b.dataset.clade);
      });
    });
  }

  function renderSunburst() {
    const container = document.getElementById('phylo-sunburst')!;
    container.innerHTML = '';
    const size = Math.min(Math.max(container.clientWidth || 500, 280), 540);
    const radius = size / 2;
    const maxVisibleRings = 5;
    const innerR = radius * 0.21;
    const ringW = (radius - innerR - 8) / maxVisibleRings;

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `${-radius} ${-radius} ${size} ${size}`)
      .style('width', '100%')
      .style('max-width', `${size}px`)
      .style('height', 'auto')
      .style('display', 'block')
      .style('margin', '0 auto');

    const x0F = focusNode.x0;
    const x1F = focusNode.x1;
    const y0F = focusNode.y0;
    const spanX = Math.max(1e-6, x1F - x0F);

    const visible = focusNode.descendants().filter((d) => {
      if (d === focusNode) return false;
      const relDepth = d.depth - focusNode.depth;
      return relDepth >= 1 && relDepth <= maxVisibleRings && d.x1 > d.x0;
    });

    const arc = d3
      .arc<d3.HierarchyRectangularNode<HierarchyDatum>>()
      .startAngle((d) => Math.max(0, Math.min(2 * Math.PI, ((d.x0 - x0F) / spanX) * 2 * Math.PI)))
      .endAngle((d) => Math.max(0, Math.min(2 * Math.PI, ((d.x1 - x0F) / spanX) * 2 * Math.PI)))
      .padAngle((d) => Math.min((((d.x1 - d.x0) / spanX) * 2 * Math.PI) / 2, 0.005))
      .padRadius(innerR)
      .innerRadius((d) => innerR + (d.y0 - y0F - 1) * ringW)
      .outerRadius((d) => Math.max(innerR, innerR + (d.y1 - y0F - 1) * ringW - 1.5));

    svg
      .append('g')
      .selectAll('path')
      .data(visible)
      .join('path')
      .attr('d', arc)
      .attr('fill', (d) => getFill(d.data))
      .attr('fill-opacity', (d) => {
        const rel = d.depth - focusNode.depth;
        return Math.max(0.55, 0.96 - (rel - 1) * 0.08);
      })
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 0.8)
      .style('cursor', 'pointer')
      .on('click', (_, d) => {
        if (d.data.child_count > 0) {
          zoomToClade(d.data.clade);
        } else {
          renderDetail(d.data);
        }
      })
      .on('mousemove', (ev, d) => {
        const n = d.data;
        showTip(
          ev,
          `<strong><code>${n.clade}</code></strong> (${n.testers.toLocaleString()} global Big Y)<br/>Formed: <b>${fmtYear(n.formed_mean)}</b> &rarr; TMRCA: <b>${fmtYear(n.tmrca_mean)}</b><br/>Bottleneck: <b>${n.bottleneck_yrs !== null ? `${n.bottleneck_yrs.toLocaleString()} yrs` : '—'}</b> &bull; ${n.variants_count} SNPs &bull; ${n.child_count} children`,
        );
      })
      .on('mouseleave', hideTip);

    // Readable radial labels on wide-enough arcs
    const labeled = visible.filter((d) => {
      const ang = ((d.x1 - d.x0) / spanX) * 2 * Math.PI;
      const rel = d.depth - focusNode.depth;
      return ang > (rel <= 2 ? 0.14 : 0.22);
    });

    svg
      .append('g')
      .style('pointer-events', 'none')
      .selectAll('text')
      .data(labeled)
      .join('text')
      .attr('transform', (d) => {
        const a0 = ((d.x0 - x0F) / spanX) * 2 * Math.PI;
        const a1 = ((d.x1 - x0F) / spanX) * 2 * Math.PI;
        const midAngle = ((a0 + a1) / 2) * (180 / Math.PI) - 90;
        const midR = innerR + (d.y0 - y0F - 0.5) * ringW;
        const flip = midAngle > 90 ? 180 : 0;
        return `rotate(${midAngle}) translate(${midR},0) rotate(${flip})`;
      })
      .attr('dy', '0.35em')
      .attr('text-anchor', 'middle')
      .attr('font-size', (d) => (d.depth - focusNode.depth <= 2 ? 9.5 : 8.2))
      .attr('font-weight', 700)
      .attr('fill', '#ffffff')
      .text((d) => d.data.clade.replace(/^R-/, ''));

    // Center zoom-out circle
    const center = svg.append('g').style('cursor', focusNode.parent ? 'pointer' : 'default');
    center
      .append('circle')
      .attr('r', innerR - 3)
      .attr('fill', '#0f172a')
      .attr('stroke', '#93c5fd')
      .attr('stroke-width', 1.5);
    center
      .append('text')
      .attr('text-anchor', 'middle')
      .attr('y', -5)
      .attr('font-size', 11.5)
      .attr('font-weight', 800)
      .attr('fill', '#ffffff')
      .text(focusNode.data.clade);
    center
      .append('text')
      .attr('text-anchor', 'middle')
      .attr('y', 10)
      .attr('font-size', 9.5)
      .attr('fill', '#cbd5e1')
      .text(`${focusNode.data.testers.toLocaleString()} Big Y`);
    if (focusNode.parent) {
      center
        .append('text')
        .attr('text-anchor', 'middle')
        .attr('y', 23)
        .attr('font-size', 8.5)
        .attr('fill', '#93c5fd')
        .text('↑ click to zoom out');
      center.on('click', () => {
        if (focusNode.parent) zoomToClade(focusNode.parent.data.clade);
      });
    }
  }

  function renderScatter() {
    const container = document.getElementById('phylo-scatter')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 560, 280);
    const H = 350;
    const m = { top: 24, right: 24, bottom: 44, left: 54 };

    const pts = nodes.filter((n) => n.parent !== null && n.bottleneck_yrs !== null && n.testers >= 1);

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const xMax = Math.max(4500, (d3.max(pts, (d) => d.bottleneck_yrs || 0) || 4000) * 1.05);
    const x = d3.scaleLinear().domain([0, xMax]).nice().range([m.left, W - m.right]);
    const y = d3
      .scaleLog()
      .domain([1, Math.max(3000, d3.max(pts, (d) => d.testers) || 2600)])
      .nice()
      .range([H - m.bottom, m.top]);

    // Highlight zone: long bottlenecks (>= 2500 yrs)
    const x2500 = x(2500);
    svg
      .append('rect')
      .attr('x', x2500)
      .attr('y', m.top)
      .attr('width', Math.max(0, W - m.right - x2500))
      .attr('height', H - m.top - m.bottom)
      .attr('fill', 'rgba(220, 38, 38, 0.05)');
    svg
      .append('text')
      .attr('x', x2500 + 6)
      .attr('y', m.top + 13)
      .attr('font-size', 9.5)
      .attr('font-weight', 700)
      .attr('fill', '#991b1b')
      .text('Multi-Millennium Sleeper Bottlenecks (≥2,500 yrs)');

    // Gridlines
    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(
        d3
          .axisLeft(y)
          .tickValues([1, 3, 10, 30, 100, 300, 1000, 3000])
          .tickSize(-(W - m.left - m.right))
          .tickFormat(() => ''),
      )
      .call((g) => g.select('.domain').remove())
      .call((g) => g.selectAll('line').attr('stroke', '#e2e8f0').attr('stroke-dasharray', '2,3'));

    // Points
    svg
      .append('g')
      .selectAll('circle')
      .data(pts)
      .join('circle')
      .attr('cx', (d) => x(d.bottleneck_yrs || 0))
      .attr('cy', (d) => y(Math.max(1, d.testers)))
      .attr('r', (d) => (d.child_count >= 4 ? 7.2 : d.child_count >= 3 ? 5.5 : 3.8))
      .attr('fill', (d) => d.color)
      .attr('fill-opacity', (d) => (d.child_count >= 4 || (d.bottleneck_yrs || 0) >= 2500 ? 0.92 : 0.65))
      .attr('stroke', (d) => (d.child_count >= 4 ? '#0f172a' : '#ffffff'))
      .attr('stroke-width', (d) => (d.child_count >= 4 ? 1.8 : 0.9))
      .style('cursor', 'pointer')
      .on('click', (_, d) => zoomToClade(d.child_count > 0 ? d.clade : d.parent || 'R-S1194', d.clade))
      .on('mousemove', (ev, d) => {
        showTip(
          ev,
          `<strong><code>${d.clade}</code></strong> (parent <code>${d.parent}</code>)<br/>Bottleneck: <b>${d.bottleneck_yrs?.toLocaleString()} yrs</b> (${fmtYear(d.formed_mean)} &rarr; ${fmtYear(d.tmrca_mean)})<br/>Global Big Y: <b>${d.testers.toLocaleString()}</b> &bull; Child clades: <b>${d.child_count}</b> &bull; ${d.variants_count} SNPs`,
        );
      })
      .on('mouseleave', hideTip);

    // Callout labels for top landmarks
    const landmarks = [
      { id: 'R-FTA50002', dx: -8, dy: -10, anchor: 'end', note: 'R-FTA50002 (4,379y)' },
      { id: 'R-BY47247', dx: -6, dy: 14, anchor: 'end', note: 'R-BY47247 (3,759y)' },
      { id: 'R-FGC69357', dx: 10, dy: -8, anchor: 'start', note: 'R-FGC69357 ★ 7 kids (395 CE)' },
      { id: 'R-S21770', dx: 10, dy: -6, anchor: 'start', note: 'R-S21770 ★ 4 kids (112 CE)' },
      { id: 'R-CTS4528', dx: 10, dy: 4, anchor: 'start', note: 'R-CTS4528 ★ 7 kids' },
    ];
    const gLab = svg.append('g').style('pointer-events', 'none');
    for (const lm of landmarks) {
      const n = nodeMap.get(lm.id);
      if (!n || n.bottleneck_yrs === null) continue;
      gLab
        .append('text')
        .attr('x', x(n.bottleneck_yrs) + lm.dx)
        .attr('y', y(Math.max(1, n.testers)) + lm.dy)
        .attr('text-anchor', lm.anchor)
        .attr('font-size', 9.6)
        .attr('font-weight', 700)
        .attr('fill', '#0f172a')
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 3)
        .attr('paint-order', 'stroke')
        .text(lm.note);
    }

    // Axes
    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).ticks(6).tickFormat((d) => `${Number(d).toLocaleString()} yr`))
      .call((g) => g.selectAll('text').attr('font-size', 10.5).attr('fill', '#334155'));

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).tickValues([1, 3, 10, 30, 100, 300, 1000, 3000]).tickFormat((d) => String(d)))
      .call((g) => g.selectAll('text').attr('font-size', 10.5).attr('fill', '#334155'));

    svg
      .append('text')
      .attr('x', (m.left + W - m.right) / 2)
      .attr('y', H - 7)
      .attr('text-anchor', 'middle')
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .attr('fill', '#475569')
      .text('Unbroken Bottleneck Duration (TMRCA − Formed, years)');

    svg
      .append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -(H / 2))
      .attr('y', 15)
      .attr('text-anchor', 'middle')
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .attr('fill', '#475569')
      .text('Global Big Y Testers (log scale)');
  }

  function renderTables() {
    const sbBody = document.querySelector('#phylo-starburst-table tbody')!;
    sbBody.innerHTML = data.phylogeny.starbursts
      .map(
        (n) => `
          <tr class="clickable" data-clade="${n.clade}">
            <td><span class="clade-tag"><span class="legend-dot" style="background:${n.color}"></span><code>${n.clade}</code></span></td>
            <td><strong>${n.child_count}</strong></td>
            <td>${fmtYear(n.tmrca_mean)}</td>
            <td>${n.testers.toLocaleString()}</td>
            <td>${n.variants_count}</td>
          </tr>
        `,
      )
      .join('');

    const botBody = document.querySelector('#phylo-bottleneck-table tbody')!;
    botBody.innerHTML = data.phylogeny.bottlenecks
      .map(
        (n) => `
          <tr class="clickable" data-clade="${n.clade}">
            <td><span class="clade-tag"><span class="legend-dot" style="background:${n.color}"></span><code>${n.clade}</code></span></td>
            <td><strong>${n.bottleneck_yrs?.toLocaleString()} yr</strong></td>
            <td>${fmtYear(n.formed_mean)} &rarr; ${fmtYear(n.tmrca_mean)}</td>
            <td>${n.variants_count}</td>
            <td>${n.testers.toLocaleString()}</td>
          </tr>
        `,
      )
      .join('');

    [sbBody, botBody].forEach((tb) => {
      tb.querySelectorAll<HTMLTableRowElement>('tr.clickable').forEach((tr) => {
        tr.addEventListener('click', () => {
          const id = tr.dataset.clade;
          if (!id) return;
          const nd = nodeMap.get(id);
          if (!nd) return;
          zoomToClade(nd.child_count > 0 ? nd.clade : nd.parent || 'R-S1194', nd.clade);
          document.getElementById('phylo-sunburst')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });
    });
  }

  function zoomToClade(cladeKey: string, detailClade?: string) {
    const target = partByClade.get(cladeKey) || partitionRoot;
    focusNode = target;
    renderBreadcrumb();
    renderSunburst();
    const det = (detailClade && nodeMap.get(detailClade)) || focusNode.data;
    renderDetail(det);
  }

  function setColorMode(mode: ColorMode) {
    colorMode = mode;
    btnBranch?.classList.toggle('active', mode === 'branch');
    btnEra?.classList.toggle('active', mode === 'era');
    btnBot?.classList.toggle('active', mode === 'bottleneck');
    renderLegend();
    renderSunburst();
  }

  btnBranch?.addEventListener('click', () => setColorMode('branch'));
  btnEra?.addEventListener('click', () => setColorMode('era'));
  btnBot?.addEventListener('click', () => setColorMode('bottleneck'));

  renderLegend();
  renderBreadcrumb();
  renderDetail(focusNode.data);
  renderTables();

  function renderAll() {
    renderSunburst();
    renderScatter();
  }

  window.addEventListener('resize', renderAll);
  renderAll();

  return {
    render: renderAll,
    zoomToClade,
  };
}
