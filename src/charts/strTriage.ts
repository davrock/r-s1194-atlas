import type { AtlasData, PalindromeFlag } from '../types';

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

export function initStrTriageModule(data: AtlasData) {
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
    const palBadge =
      strictCount >= 3
        ? '<span class="badge-accent">AZFc b2/b4 Triple-Locus Duplication Detected</span>'
        : flags.length > 0
          ? `<span class="badge-warn">${flags.length} copy-number anomaly (${flags.map((f) => `${f.marker}=${f.value}`).join(', ')})</span>`
          : '<span class="badge-neutral">Normal copy counts across palindromic loci</span>';

    const scored = modals
      .map((m) => {
        const r = computeDistance(parsed, m.modal_y37, y37_markers, false);
        const a = computeDistance(parsed, m.modal_y37, y37_markers, true);
        return { modal: m, gdRaw: r.gd, gdAdj: a.gd, compared: a.compared };
      })
      .sort((a, b) => a.gdAdj - b.gdAdj || a.gdRaw - b.gdRaw);

    const best = scored[0];
    const diffs: string[] = [];
    if (best) {
      for (const mk of y37_markers) {
        const kv = parsed[mk];
        const mv = best.modal.modal_y37[mk];
        if (kv && mv && kv !== mv) diffs.push(`<code>${mk}</code>: ${kv} vs ${mv}`);
      }
    }

    const inflation = best ? best.gdRaw - best.gdAdj : 0;
    const inflationNote =
      inflation > 0
        ? `<p class="small-note" style="color:#991b1b;font-weight:600;margin-bottom:0.5rem;">Structural inflation alert: Copy-number expansions inflate raw FTDNA distance by <strong>+${inflation} steps</strong> against the closest clade modal (${best.modal.label}: raw GD ${best.gdRaw} &rarr; adjusted GD ${best.gdAdj}).</p>`
        : '';

    const rowsHtml = scored
      .map(
        (s, idx) => `
          <tr${idx === 0 ? ' style="background:#eff6ff;font-weight:600;"' : ''}>
            <td><span class="clade-tag"><span class="legend-dot" style="background:${s.modal.color}"></span>${s.modal.label}</span></td>
            <td><strong>${s.gdAdj}</strong></td>
            <td>${s.gdRaw}${s.gdRaw !== s.gdAdj ? ` <span class="badge-warn">+${s.gdRaw - s.gdAdj}</span>` : ''}</td>
            <td>${s.compared}</td>
          </tr>
        `,
      )
      .join('');

    pasteOutput.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.45rem;">
        <strong>${label ? label : `Parsed ${nParsed} Y-37 marker slots`}</strong>
        ${palBadge}
      </div>
      ${inflationNote}
      <table class="data-table" style="margin-bottom:0.5rem;">
        <thead>
          <tr>
            <th scope="col">Placed Big Y Clade Modal</th>
            <th scope="col">Adj. GD</th>
            <th scope="col">Raw GD</th>
            <th scope="col">Markers</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="small-note" style="margin:0;">
        <strong>Reminder:</strong> STR modals give a rough pre-upgrade hint only — Big Y-700 SNP testing is required for definitive placement.<br/>
        <strong>Differing markers vs. #1 modal (${best?.modal.label || '—'}):</strong>
        ${diffs.length > 0 ? diffs.slice(0, 12).join(' &bull; ') + (diffs.length > 12 ? ` (+${diffs.length - 12} more)` : '') : 'Exact match on all compared markers!'}
      </div>
    `;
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

  return {
    openPalindromeDemo() {
      if (demoEx?.y37 && Object.keys(demoEx.y37).length > 0) {
        pasteInput.value = y37_markers.map((m) => demoEx.y37[m] || '').filter(Boolean).join(' ');
        analyzeCustomPaste(demoEx.label);
      }
    },
  };
}
