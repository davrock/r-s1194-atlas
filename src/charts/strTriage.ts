import * as d3 from 'd3';
import type { AtlasData, PalindromeFlag } from '../types';
import { fmtYear } from './ltt';

const PALINDROME_EXPECTED: Record<string, number> = {
  DYS459: 2,
  DYS464: 4,
  CDY: 2,
  DYS385: 2,
  YCAII: 2,
};

function parseAlleles(val: string | undefined): number[] {
  if (!val) return [];
  const nums = val.match(/\d+/g);
  return nums ? nums.map(Number) : [];
}

function computeDistance(
  kitMarkers: Record<string, string>,
  modalMarkers: Record<string, string>,
  y37Order: string[],
  palindromeAdjust: boolean,
): { gd: number; compared: number } {
  let gd = 0;
  let compared = 0;
  for (const mk of y37Order) {
    const ka = parseAlleles(kitMarkers[mk]);
    const ma = parseAlleles(modalMarkers[mk]);
    if (ka.length === 0 || ma.length === 0) continue;
    compared += 1;
    if (ka.length === 1 && ma.length === 1) {
      if (ka[0] !== ma[0]) gd += 1;
    } else if (ka.length === ma.length) {
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] !== ma[i]) gd += 1;
      }
    } else if (palindromeAdjust) {
      // Treat copy-number structural expansion as 1 structural event instead of N separate steps
      gd += 1;
    } else {
      const minLen = Math.min(ka.length, ma.length);
      let diffs = Math.abs(ka.length - ma.length);
      for (let i = 0; i < minLen; i++) {
        if (ka[i] !== ma[i]) diffs += 1;
      }
      gd += diffs;
    }
  }
  return { gd, compared };
}

function parsePastedY37(raw: string, y37Order: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const trimmed = raw.trim();
  if (!trimmed) return out;

  const kvMatches = [...trimmed.matchAll(/([A-Za-z0-9-]+)\s*[:=]\s*([\d]+(?:-[\d]+)*)/g)];
  if (kvMatches.length >= 3) {
    const upperMap = new Map(y37Order.map((m) => [m.toUpperCase(), m]));
    for (const m of kvMatches) {
      const canonical = upperMap.get(m[1].toUpperCase());
      if (canonical) out[canonical] = m[2];
    }
    return out;
  }

  const tokens = trimmed
    .split(/[\t,\n;]+|\s+/)
    .map((t) => t.trim())
    .filter((t) => /^\d+(?:-\d+)*$/.test(t));

  for (let i = 0; i < Math.min(tokens.length, y37_markers_len(y37Order)); i++) {
    out[y37Order[i]] = tokens[i];
  }
  return out;
}

function y37_markers_len(order: string[]): number {
  return order.length;
}

export function initStrTriageModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
) {
  const palBadgeEl = document.getElementById('pal-count-badge')!;
  const palBody = document.querySelector('#pal-table tbody')!;
  const holdingTotalEl = document.getElementById('str-holding-count')!;
  const holdingSummaryBody = document.querySelector('#str-holding-summary-table tbody')!;

  const pasteInput = document.getElementById('str-paste-input') as HTMLTextAreaElement;
  const pasteRunBtn = document.getElementById('str-paste-run') as HTMLButtonElement;
  const pasteDemoBtn = document.getElementById('str-paste-demo') as HTMLButtonElement;
  const pasteClearBtn = document.getElementById('str-paste-clear') as HTMLButtonElement;
  const pasteOutput = document.getElementById('str-paste-output')!;

  const {
    palindrome_summary: palSum,
    holding_summary: holdingRows,
    holding_scored_total: holdingTotal,
    clade_modals: modals,
    y37_markers,
    demo_example: demoEx,
  } = data.str_triage;

  // 1. Aggregate AZFc Palindrome Branches Table (SNP-only, zero kit numbers or surnames)
  const pct = ((palSum.triple_locus_count / Math.max(1, palSum.total_kits_scanned)) * 100).toFixed(1);
  palBadgeEl.textContent = `${palSum.triple_locus_count} of ${palSum.total_kits_scanned} kits (${pct}%)`;

  palBody.innerHTML = palSum.branches
    .map(
      (b) => `
        <tr>
          <td><code>${b.haplogroup}</code></td>
          <td>${b.test_level}</td>
          <td><code>${b.copy_profile}</code></td>
        </tr>
      `,
    )
    .join('');

  // 2. Aggregate Holding-Bucket Summary Table (zero individual kit numbers or surnames)
  holdingTotalEl.textContent = String(holdingTotal);
  const modalMap = new Map(modals.map((m) => [m.clade, m]));
  holdingSummaryBody.innerHTML = holdingRows
    .map((r) => {
      const mInfo = modalMap.get(r.clade);
      const pctTight = r.total_kits > 0 ? Math.round((r.tight_gd4_kits / r.total_kits) * 100) : 0;
      return `
        <tr>
          <td><span class="clade-tag"><span class="legend-dot" style="background:${r.color}"></span>${r.label}</span></td>
          <td>${mInfo ? `n=${mInfo.n_bigy_kits} Big Y` : '—'}</td>
          <td><strong>${r.total_kits}</strong></td>
          <td><strong>${r.tight_gd4_kits}</strong> <span class="muted">(${pctTight}%)</span></td>
          <td>${r.median_gd_adj !== null ? `GD ${r.median_gd_adj}` : '—'}</td>
        </tr>
      `;
    })
    .join('');

  // 3. 100%-Local Paste-Your-Own Y-37 Calculator
  function analyzeCustomPaste(label?: string) {
    const parsed = parsePastedY37(pasteInput.value, y37_markers);
    const nParsed = Object.keys(parsed).length;
    if (nParsed < 5) {
      pasteOutput.innerHTML =
        '<p class="muted">Please paste at least 5 numeric Y-37 marker values (e.g. <code>13 24 14 10 11-14 ...</code> or <code>DYS459=9-10-10, DYS464=14-15-17-17-17-17, CDY=36-38-38</code>).</p>';
      return;
    }

    const flags: PalindromeFlag[] = [];
    for (const [mk, exp] of Object.entries(PALINDROME_EXPECTED)) {
      const vals = parseAlleles(parsed[mk]);
      if (vals.length > 0 && vals.length !== exp) {
        flags.push({
          marker: mk,
          observed_copies: vals.length,
          expected_copies: exp,
          value: parsed[mk],
        });
      }
    }

    const strictCount = flags.filter((f) => f.marker === 'DYS459' || f.marker === 'DYS464' || f.marker === 'CDY').length;
    const palBadgeElLocal = document.createElement('span');
    if (strictCount >= 3) {
      palBadgeElLocal.className = 'badge-accent';
      palBadgeElLocal.textContent = 'AZFc b2/b4 Triple-Locus Duplication Detected';
    } else if (flags.length > 0) {
      palBadgeElLocal.className = 'badge-warn';
      palBadgeElLocal.textContent = `${flags.length} copy-number anomaly (${flags.map((f) => `${f.marker}=${f.value}`).join(', ')})`;
    } else {
      palBadgeElLocal.className = 'badge-neutral';
      palBadgeElLocal.textContent = 'Normal copy counts across palindromic loci';
    }

    const scored = modals
      .map((m) => {
        const r = computeDistance(parsed, m.modal_y37, y37_markers, false);
        const a = computeDistance(parsed, m.modal_y37, y37_markers, true);
        return { modal: m, gdRaw: r.gd, gdAdj: a.gd, compared: a.compared };
      })
      .sort((a, b) => a.gdAdj - b.gdAdj || a.gdRaw - b.gdRaw);

    const best = scored[0];
    const diffs: { mk: string; kv: string; mv: string }[] = [];
    if (best) {
      for (const mk of y37_markers) {
        const kv = parsed[mk];
        const mv = best.modal.modal_y37[mk];
        if (kv && mv && kv !== mv) diffs.push({ mk, kv, mv });
      }
    }

    const frag = document.createDocumentFragment();

    const headRow = document.createElement('div');
    headRow.className = 'card-head-row';
    headRow.style.marginBottom = '0.45rem';
    const headStrong = document.createElement('strong');
    headStrong.textContent = label ? label : `Parsed ${nParsed} Y-37 marker slots`;
    headRow.append(headStrong, palBadgeElLocal);
    frag.appendChild(headRow);

    const inflation = best ? best.gdRaw - best.gdAdj : 0;
    if (inflation > 0 && best) {
      const inflationP = document.createElement('p');
      inflationP.className = 'small-note';
      inflationP.style.color = '#991b1b';
      inflationP.style.fontWeight = '600';
      inflationP.style.marginBottom = '0.5rem';
      const stepsStrong = document.createElement('strong');
      stepsStrong.textContent = `+${inflation} steps`;
      inflationP.append(
        document.createTextNode('Structural inflation alert: Copy-number expansions inflate raw FTDNA distance by '),
        stepsStrong,
        document.createTextNode(
          ` against the closest clade modal (${best.modal.label}: raw GD ${best.gdRaw} \u2192 adjusted GD ${best.gdAdj}).`,
        ),
      );
      frag.appendChild(inflationP);
    }

    const table = document.createElement('table');
    table.className = 'data-table';
    table.style.marginBottom = '0.5rem';

    const thead = document.createElement('thead');
    const headTr = document.createElement('tr');
    for (const col of ['Placed Big Y Clade Modal', 'Adj. GD', 'Raw GD', 'Markers']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = col;
      headTr.appendChild(th);
    }
    thead.appendChild(headTr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    scored.forEach((s, idx) => {
      const tr = document.createElement('tr');
      if (idx === 0) {
        tr.style.background = '#eff6ff';
        tr.style.fontWeight = '600';
      }

      const tdModal = document.createElement('td');
      const cladeTag = document.createElement('span');
      cladeTag.className = 'clade-tag';
      const dot = document.createElement('span');
      dot.className = 'legend-dot';
      dot.style.background = s.modal.color;
      cladeTag.append(dot, document.createTextNode(s.modal.label));
      tdModal.appendChild(cladeTag);

      const tdAdj = document.createElement('td');
      const adjStrong = document.createElement('strong');
      adjStrong.textContent = String(s.gdAdj);
      tdAdj.appendChild(adjStrong);

      const tdRaw = document.createElement('td');
      tdRaw.appendChild(document.createTextNode(String(s.gdRaw)));
      if (s.gdRaw !== s.gdAdj) {
        tdRaw.appendChild(document.createTextNode(' '));
        const warnSpan = document.createElement('span');
        warnSpan.className = 'badge-warn';
        warnSpan.textContent = `+${s.gdRaw - s.gdAdj}`;
        tdRaw.appendChild(warnSpan);
      }

      const tdCompared = document.createElement('td');
      tdCompared.textContent = String(s.compared);

      tr.append(tdModal, tdAdj, tdRaw, tdCompared);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    frag.appendChild(table);

    const noteDiv = document.createElement('div');
    noteDiv.className = 'small-note';
    noteDiv.style.margin = '0';
    const remStrong = document.createElement('strong');
    remStrong.textContent = 'Reminder:';
    const diffStrong = document.createElement('strong');
    diffStrong.textContent = `Differing markers vs. #1 modal (${best?.modal.label || '\u2014'}):`;
    noteDiv.append(
      remStrong,
      document.createTextNode(
        ' STR modals give a rough pre-upgrade hint only \u2014 Big Y-700 SNP testing is required for definitive placement.',
      ),
      document.createElement('br'),
      diffStrong,
      document.createTextNode(' '),
    );
    if (diffs.length > 0) {
      diffs.slice(0, 12).forEach((d, idx) => {
        if (idx > 0) noteDiv.appendChild(document.createTextNode(' \u2022 '));
        const code = document.createElement('code');
        code.textContent = d.mk;
        noteDiv.append(code, document.createTextNode(`: ${d.kv} vs ${d.mv}`));
      });
      if (diffs.length > 12) {
        noteDiv.appendChild(document.createTextNode(` (+${diffs.length - 12} more)`));
      }
    } else {
      noteDiv.appendChild(document.createTextNode('Exact match on all compared markers!'));
    }
    frag.appendChild(noteDiv);

    pasteOutput.replaceChildren(frag);
  }

  pasteRunBtn.addEventListener('click', () => analyzeCustomPaste());
  pasteClearBtn.addEventListener('click', () => {
    pasteInput.value = '';
    pasteOutput.innerHTML =
      '<p class="muted">Paste your own Y-37 values above or click <strong>Try Duplication Example</strong> to compare raw vs. palindrome-adjusted distance locally in your browser.</p>';
  });
  pasteDemoBtn.addEventListener('click', () => {
    if (demoEx?.y37 && Object.keys(demoEx.y37).length > 0) {
      pasteInput.value = y37_markers.map((m) => demoEx.y37[m] || '').filter(Boolean).join(' ');
      analyzeCustomPaste(demoEx.label);
    }
  });

  // 4. Anonymous 7x7 STR Convergence Matrix (proves visually why STRs cannot replace Big Y)
  function renderConvergenceMatrix() {
    const container = document.getElementById('str-conv-matrix');
    if (!container) return;
    container.innerHTML = '';
    const cells = data.str_triage.convergence_matrix || [];
    if (cells.length === 0) return;

    const clades = modals.map((m) => m.clade);
    const shortName = (c: string) => c.replace(/^R-/, '');
    const W = Math.max(container.clientWidth || 620, 480);
    const H = 290;
    const m = { top: 44, right: 18, bottom: 18, left: 108 };

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const x = d3.scaleBand<string>().domain(clades).range([m.left, W - m.right]).padding(0.08);
    const y = d3.scaleBand<string>().domain(clades).range([m.top, H - m.bottom]).padding(0.08);

    function cellFill(gd: number, same: boolean): string {
      if (same) return '#f1f5f9';
      if (gd <= 6) return '#fde8e8'; // Soft rose convergence trap (easy on the eye, high contrast)
      if (gd <= 8) return '#fef3c7';
      if (gd <= 11) return '#ebf2fa';
      return '#f7f5f0';
    }

    function cellStroke(gd: number, isDiag: boolean): string {
      if (isDiag) return 'rgba(148,163,184,0.22)';
      if (gd <= 6) return '#e5a3a3';
      if (gd <= 8) return '#e9c87a';
      return '#ffffff';
    }

    function cellInk(gd: number, isDiag: boolean): string {
      if (isDiag) return '#94a3b8';
      if (gd <= 6) return '#9b1c1c';
      if (gd <= 8) return '#92400e';
      if (gd <= 11) return '#1e3a5f';
      return '#52606d';
    }

    svg
      .selectAll('rect.conv-cell')
      .data(cells)
      .join('rect')
      .attr('class', 'conv-cell')
      .attr('x', (d) => x(d.col_clade)!)
      .attr('y', (d) => y(d.row_clade)!)
      .attr('width', x.bandwidth())
      .attr('height', y.bandwidth())
      .attr('rx', 4)
      .attr('fill', (d) => cellFill(d.gd, d.row_clade === d.col_clade))
      .attr('stroke', (d) => cellStroke(d.gd, d.row_clade === d.col_clade))
      .attr('stroke-width', 1.1)
      .on('mousemove', (ev, d) => {
        if (d.row_clade === d.col_clade) {
          showTip(ev, `<strong>${d.row_label}</strong> (self modal)`);
        } else {
          showTip(
            ev,
            `<strong>${d.row_label}</strong> vs <strong>${d.col_label}</strong><br/>Y-37 Modal Distance: <b>GD ${d.gd}</b> / ${d.compared} markers<br/>True SNP MRCA: <code>${d.shared_snp}</code> (<b>${fmtYear(d.shared_tmrca)}</b>)${d.gd <= 6 ? '<br/><span style="color:#fca5a5;font-weight:700;">⚠ Convergence trap: ~4,000–5,000 yrs apart yet GD ≤ 6!</span>' : ''}`,
          );
        }
      })
      .on('mouseleave', hideTip);

    svg
      .selectAll('text.conv-val')
      .data(cells)
      .join('text')
      .attr('x', (d) => x(d.col_clade)! + x.bandwidth() / 2)
      .attr('y', (d) => y(d.row_clade)! + y.bandwidth() / 2)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 11)
      .attr('font-weight', (d) => (d.row_clade === d.col_clade ? 500 : 700))
      .attr('fill', (d) => cellInk(d.gd, d.row_clade === d.col_clade))
      .style('pointer-events', 'none')
      .text((d) => (d.row_clade === d.col_clade ? '—' : `GD ${d.gd}`));

    // Top labels
    svg
      .append('g')
      .attr('transform', `translate(0,${m.top - 8})`)
      .selectAll('text')
      .data(clades)
      .join('text')
      .attr('x', (c) => x(c)! + x.bandwidth() / 2)
      .attr('text-anchor', 'middle')
      .attr('font-size', 10.2)
      .attr('font-family', 'ui-monospace, Menlo, monospace')
      .attr('font-weight', 700)
      .attr('fill', '#334155')
      .text((c) => shortName(c));

    // Left labels
    svg
      .append('g')
      .attr('transform', `translate(${m.left - 8},0)`)
      .selectAll('text')
      .data(clades)
      .join('text')
      .attr('y', (c) => y(c)! + y.bandwidth() / 2)
      .attr('text-anchor', 'end')
      .attr('dominant-baseline', 'middle')
      .attr('font-size', 10.2)
      .attr('font-family', 'ui-monospace, Menlo, monospace')
      .attr('font-weight', 700)
      .attr('fill', '#0f172a')
      .text((c) => c);
  }

  window.addEventListener('resize', renderConvergenceMatrix);
  renderConvergenceMatrix();

  return {
    renderConvergence: renderConvergenceMatrix,
    openPalindromeDemo() {
      if (demoEx?.y37 && Object.keys(demoEx.y37).length > 0) {
        pasteInput.value = y37_markers.map((m) => demoEx.y37[m] || '').filter(Boolean).join(' ');
        analyzeCustomPaste(demoEx.label);
      }
    },
  };
}
