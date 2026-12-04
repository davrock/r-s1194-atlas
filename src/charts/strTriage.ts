import type { AtlasData, CladeModal, HoldingKit } from '../types';

function shortSubgroup(s: string): string {
  // Trim verbose trailing parentheticals for clean table scan
  return s.replace(/\s*\(Consider Big Y.*?\)/gi, '').trim();
}

export function initStrTriageModule(data: AtlasData) {
  const palBadgeEl = document.getElementById('pal-count-badge')!;
  const palBody = document.querySelector('#pal-table tbody')!;
  const subgroupSelect = document.getElementById('str-subgroup-filter') as HTMLSelectElement;
  const searchInput = document.getElementById('str-kit-search') as HTMLInputElement;
  const inspectorEl = document.getElementById('str-kit-inspector')!;
  const holdingCountEl = document.getElementById('str-holding-count')!;
  const holdingBody = document.querySelector('#str-holding-table tbody')!;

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
    ...sortedSubgroups.map(([sg, count]) => `<option value="${sg.replace(/"/g, '&quot;')}">${shortSubgroup(sg)} (${count})</option>`),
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
}
