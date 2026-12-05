import type { AtlasData, CladeModal, HoldingKit, PalindromeFlag } from '../types';

const PALINDROME_EXPECTED: Record<string, number> = {
  DYS459: 2,
  DYS464: 4,
  CDY: 2,
  DYS385: 2,
  YCAII: 2,
};

function shortSubgroup(s: string): string {
  return s.replace(/\s*\(Consider Big Y.*?\)/gi, '').trim();
}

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
      // Raw FTDNA-style distance counts copy-number mismatch heavily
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

  // Support key=value or key:value pairs first
  const kvMatches = [...trimmed.matchAll(/([A-Za-z0-9-]+)\s*[:=]\s*([\d]+(?:-[\d]+)*)/g)];
  if (kvMatches.length >= 3) {
    const upperMap = new Map(y37Order.map((m) => [m.toUpperCase(), m]));
    for (const m of kvMatches) {
      const canonical = upperMap.get(m[1].toUpperCase());
      if (canonical) out[canonical] = m[2];
    }
    return out;
  }

  // Otherwise split sequential FTDNA Y-37 tokens (preserving hyphenated multi-copy like 9-10-10)
  const tokens = trimmed
    .split(/[\t,\n;]+|\s+/)
    .map((t) => t.trim())
    .filter((t) => /^\d+(?:-\d+)*$/.test(t));

  for (let i = 0; i < Math.min(tokens.length, y37Order.length); i++) {
    out[y37Order[i]] = tokens[i];
  }
  return out;
}

export function initStrTriageModule(data: AtlasData) {
  const palBadgeEl = document.getElementById('pal-count-badge')!;
  const palBody = document.querySelector('#pal-table tbody')!;
  const subgroupSelect = document.getElementById('str-subgroup-filter') as HTMLSelectElement;
  const searchInput = document.getElementById('str-kit-search') as HTMLInputElement;
  const inspectorEl = document.getElementById('str-kit-inspector')!;
  const holdingCountEl = document.getElementById('str-holding-count')!;
  const holdingBody = document.querySelector('#str-holding-table tbody')!;

  // Mode toggle + Paste calculator controls
  const btnModeHolding = document.getElementById('str-mode-holding') as HTMLButtonElement;
  const btnModePaste = document.getElementById('str-mode-paste') as HTMLButtonElement;
  const paneHolding = document.getElementById('str-pane-holding')!;
  const panePaste = document.getElementById('str-pane-paste')!;
  const pasteInput = document.getElementById('str-paste-input') as HTMLTextAreaElement;
  const pasteRunBtn = document.getElementById('str-paste-run') as HTMLButtonElement;
  const pasteDemoBtn = document.getElementById('str-paste-demo') as HTMLButtonElement;
  const pasteClearBtn = document.getElementById('str-paste-clear') as HTMLButtonElement;
  const pasteOutput = document.getElementById('str-paste-output')!;

  const { palindrome_anomalies: anomalies, holding_kits: allHolding, clade_modals: modals, y37_markers } =
    data.str_triage;
  const modalMap = new Map<string, CladeModal>(modals.map((m) => [m.clade, m]));

  // 1. AZFc Palindrome Anomalies Table
  const pct = ((anomalies.length / Math.max(1, data.meta.project_in_s1194_kits)) * 100).toFixed(1);
  palBadgeEl.textContent = `${anomalies.length} of ${data.meta.project_in_s1194_kits} kits (${pct}%)`;

  palBody.innerHTML = anomalies
    .map((a) => {
      const byMarker = new Map(a.flags.map((f) => [f.marker, f.value]));
      return `
        <tr>
          <td><code>${a.kit}</code></td>
          <td><strong>${a.surname || '—'}</strong><br/><span class="muted">${a.country || '—'}</span></td>
          <td><code>${a.haplogroup}</code><br/><span class="muted">${a.test_level || '—'}</span></td>
          <td><code>${byMarker.get('DYS459') || '—'}</code></td>
          <td><code>${byMarker.get('DYS464') || '—'}</code></td>
          <td><code>${byMarker.get('CDY') || '—'}</code></td>
        </tr>
      `;
    })
    .join('');

  // 2. Holding-Bucket Subgroup Filter
  const subgroupCounts = new Map<string, number>();
  for (const k of allHolding) {
    subgroupCounts.set(k.subgroup, (subgroupCounts.get(k.subgroup) || 0) + 1);
  }
  const sortedSubgroups = [...subgroupCounts.entries()].sort((a, b) => b[1] - a[1]);

  subgroupSelect.innerHTML = [
    `<option value="__ALL__">All holding buckets (${allHolding.length})</option>`,
    ...sortedSubgroups.map(
      ([sg, count]) => `<option value="${sg.replace(/"/g, '&quot;')}">${shortSubgroup(sg)} (${count})</option>`,
    ),
  ].join('');

  let selectedKitId: string | null = allHolding[0]?.kit ?? null;

  function renderInspector(kit: HoldingKit) {
    const top1 = kit.closest_clades[0];
    const top1Modal = top1 ? modalMap.get(top1.clade) : null;

    const diffs: string[] = [];
    if (top1Modal) {
      for (const m of y37_markers) {
        const kv = kit.y37[m];
        const mv = top1Modal.modal_y37[m];
        if (kv && mv && kv !== mv) {
          diffs.push(`<code>${m}</code>: ${kv} vs ${mv}`);
        }
      }
    }

    const palStatus =
      kit.palindrome_flags.length > 0
        ? `<span class="badge-accent">${kit.palindrome_flags.length} palindrome anomaly (${kit.palindrome_flags.map((f) => `${f.marker}=${f.value}`).join(', ')})</span>`
        : '<span class="badge-neutral">Normal copy count (DYS459/464/CDY)</span>';

    const modalRows = kit.closest_clades
      .map((c, idx) => {
        const mInfo = modalMap.get(c.clade);
        const color = mInfo?.color || '#334155';
        const diffNote = c.gd_adj !== c.gd_raw ? ` <span class="badge-warn">raw ${c.gd_raw}</span>` : '';
        return `
          <tr${idx === 0 ? ' style="background:#eff6ff;font-weight:600;"' : ''}>
            <td><span class="clade-tag"><span class="legend-dot" style="background:${color}"></span>${c.label}</span></td>
            <td><strong>${c.gd_adj}</strong>${diffNote}</td>
            <td>${c.compared}</td>
            <td>${mInfo ? `n=${mInfo.n_bigy_kits} Big Y` : '—'}</td>
          </tr>
        `;
      })
      .join('');

    inspectorEl.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.45rem;">
        <strong>Kit <code>${kit.kit}</code> — ${kit.surname || 'Unknown'} (${kit.country || 'Origin unlisted'})</strong>
        ${palStatus}
      </div>
      <p class="small-note" style="margin-bottom:0.55rem;">
        <strong>Holding bucket:</strong> ${kit.subgroup} &bull; <strong>Test:</strong> ${kit.test_level || 'STR'} &bull; <strong>Y-37 markers present:</strong> ${kit.y37_count}
      </p>
      <table class="data-table" style="margin-bottom:0.55rem;">
        <thead>
          <tr>
            <th scope="col">Placed Big Y Clade Modal</th>
            <th scope="col">Adj. GD</th>
            <th scope="col">Markers</th>
            <th scope="col">Modal Size</th>
          </tr>
        </thead>
        <tbody>${modalRows}</tbody>
      </table>
      <div class="small-note" style="margin:0;">
        <strong>Differing Y-37 markers vs. #1 modal (${top1?.label || '—'}):</strong>
        ${diffs.length > 0 ? diffs.slice(0, 14).join(' &bull; ') + (diffs.length > 14 ? ` (+${diffs.length - 14} more)` : '') : 'Exact match on all compared markers!'}
      </div>
    `;
  }

  function analyzeCustomPaste(label?: string) {
    const parsed = parsePastedY37(pasteInput.value, y37_markers);
    const nParsed = Object.keys(parsed).length;
    if (nParsed < 5) {
      pasteOutput.innerHTML =
        '<p class="muted">Please paste at least 5 numeric Y-37 marker values (e.g. <code>13 24 14 10 11-14 ...</code> or <code>DYS459=9-10-10, DYS464=14-15-17-17-17-17, CDY=36-38-38</code>).</p>';
      return;
    }

    // Detect palindrome copy-number anomalies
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
        ? '<span class="badge-accent">AZFc b2/b4 Triple-Locus Duplication Detected!</span>'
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
        <strong>Differing markers vs. #1 modal (${best?.modal.label || '—'}):</strong>
        ${diffs.length > 0 ? diffs.slice(0, 12).join(' &bull; ') + (diffs.length > 12 ? ` (+${diffs.length - 12} more)` : '') : 'Exact match on all compared markers!'}
      </div>
    `;
  }

  function setMode(mode: 'holding' | 'paste') {
    const isPaste = mode === 'paste';
    btnModeHolding.classList.toggle('active', !isPaste);
    btnModePaste.classList.toggle('active', isPaste);
    paneHolding.hidden = isPaste;
    panePaste.hidden = !isPaste;
  }

  btnModeHolding.addEventListener('click', () => setMode('holding'));
  btnModePaste.addEventListener('click', () => setMode('paste'));
  pasteRunBtn.addEventListener('click', () => analyzeCustomPaste());
  pasteClearBtn.addEventListener('click', () => {
    pasteInput.value = '';
    pasteOutput.innerHTML =
      '<p class="muted">Paste Y-37 values above or click <strong>Try Palindrome Example</strong> to see raw vs. palindrome-adjusted distance across all 7 placed Big Y clade modals.</p>';
  });
  pasteDemoBtn.addEventListener('click', () => {
    const demoKit = anomalies.find((a) => a.kit === 'IN155661') || anomalies[0];
    if (demoKit?.y37) {
      pasteInput.value = y37_markers.map((m) => demoKit.y37?.[m] || '').filter(Boolean).join(' ');
      analyzeCustomPaste(`Demo: Kit ${demoKit.kit} (${demoKit.surname}, ${demoKit.haplogroup}) — ${y37_markers.length} Y-37 slots`);
    }
  });

  function renderTable() {
    const sg = subgroupSelect.value;
    const q = searchInput.value.trim().toLowerCase();

    const filtered = allHolding.filter((k) => {
      if (sg !== '__ALL__' && k.subgroup !== sg) return false;
      if (!q) return true;
      const topLabel = k.closest_clades[0]?.label.toLowerCase() || '';
      return (
        k.kit.toLowerCase().includes(q) ||
        k.surname.toLowerCase().includes(q) ||
        k.country.toLowerCase().includes(q) ||
        k.subgroup.toLowerCase().includes(q) ||
        topLabel.includes(q)
      );
    });

    holdingCountEl.textContent = String(filtered.length);

    if (filtered.length === 0) {
      holdingBody.innerHTML = '<tr><td colspan="8" class="muted">No holding-bucket kits match this filter.</td></tr>';
      return;
    }

    holdingBody.innerHTML = filtered
      .map((k) => {
        const c1 = k.closest_clades[0];
        const c2 = k.closest_clades[1];
        const m1 = c1 ? modalMap.get(c1.clade) : undefined;
        const m2 = c2 ? modalMap.get(c2.clade) : undefined;
        const delta1 = c1 && c1.gd_adj !== c1.gd_raw ? ` <span class="badge-warn">raw ${c1.gd_raw}</span>` : '';
        const palCell =
          k.palindrome_flags.length > 0
            ? `<span class="badge-accent">${k.palindrome_flags.length} locus</span>`
            : '<span class="muted">Normal</span>';
        const selectedStyle = k.kit === selectedKitId ? ' style="background:#eff6ff;"' : '';

        return `
          <tr class="clickable" data-kit="${k.kit}"${selectedStyle}>
            <td><code>${k.kit}</code></td>
            <td><strong>${k.surname || '—'}</strong></td>
            <td>${k.country || '—'}</td>
            <td>${shortSubgroup(k.subgroup)}</td>
            <td><code>${k.test_level || '—'}</code></td>
            <td>
              ${
                c1
                  ? `<span class="clade-tag"><span class="legend-dot" style="background:${m1?.color || '#334155'}"></span>${c1.label}</span> <span class="muted">(GD ${c1.gd_adj}/${c1.compared})</span>${delta1}`
                  : '—'
              }
            </td>
            <td>
              ${
                c2
                  ? `<span class="clade-tag"><span class="legend-dot" style="background:${m2?.color || '#334155'}"></span>${c2.label}</span> <span class="muted">(GD ${c2.gd_adj})</span>`
                  : '—'
              }
            </td>
            <td>${palCell}</td>
          </tr>
        `;
      })
      .join('');

    const kitById = new Map(filtered.map((k) => [k.kit, k]));
    holdingBody.querySelectorAll('tr.clickable').forEach((tr) => {
      tr.addEventListener('click', () => {
        const id = (tr as HTMLElement).dataset.kit;
        if (!id) return;
        const found = kitById.get(id);
        if (!found) return;
        selectedKitId = id;
        setMode('holding');
        renderInspector(found);
        renderTable();
      });
    });
  }

  subgroupSelect.addEventListener('change', renderTable);
  searchInput.addEventListener('input', renderTable);

  if (allHolding.length > 0) {
    renderInspector(allHolding[0]);
  }
  renderTable();

  return {
    inspectHoldingKit(kitId: string) {
      const found = allHolding.find((k) => k.kit === kitId);
      if (!found) return;
      selectedKitId = found.kit;
      setMode('holding');
      subgroupSelect.value = '__ALL__';
      searchInput.value = found.kit;
      renderInspector(found);
      renderTable();
    },
    openPalindromeDemo(kitId?: string) {
      setMode('paste');
      const target = (kitId && anomalies.find((a) => a.kit === kitId)) || anomalies[0];
      if (target?.y37) {
        pasteInput.value = y37_markers.map((m) => target.y37?.[m] || '').filter(Boolean).join(' ');
        analyzeCustomPaste(`Kit ${target.kit} (${target.surname}, ${target.haplogroup}) — ${y37_markers.length} Y-37 slots`);
      }
    },
  };
}
