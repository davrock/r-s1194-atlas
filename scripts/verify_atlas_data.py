#!/usr/bin/env python3
"""
Automated integrity & privacy verification gate for public/data/s1194-atlas.json.
Fails loudly on any count mismatch, errata contamination, stale kit placement, or private leak.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS_PATH = os.path.join(ROOT, "public", "data", "s1194-atlas.json")


def main():
    with open(ATLAS_PATH, "r", encoding="utf-8") as f:
        raw = f.read()
    d = json.loads(raw)
    meta = d["meta"]

    # 1. Discover root & child sum integrity
    mc = {c["clade"]: c for c in d["major_clades"]}
    root_n = mc["R-S1194"]["global_bigy_testers"]
    child_sum = mc["R-CTS4528"]["global_bigy_testers"] + mc["R-A8039"]["global_bigy_testers"]
    assert root_n == child_sum, f"Root ({root_n}) != CTS4528 + A8039 ({child_sum})"
    assert root_n >= 2600, f"Unexpectedly low global testers: {root_n}"
    assert meta["discover_tree_version"].startswith("2026."), f"Bad version: {meta['discover_tree_version']}"

    # 2. Ancient DNA integrity & NEO735 exclusion
    all_anc = d["ancient"]["geocoded"] + d["ancient"]["pending_coords"]
    codes = [a["code"] for a in all_anc]
    assert len(codes) == len(set(codes)), "Duplicate ancient sample codes!"
    assert "NEO735" not in codes, "ERRATA VIOLATION: NEO735 leaked into positive ancient samples!"
    assert "denisova8" not in codes, "Outgroup denisova8 leaked into R-S1194 ancient samples!"
    assert any(e["code"] == "NEO735" for e in d["ancient"]["errata"]), "NEO735 missing from errata log!"
    assert len(d["ancient"]["geocoded"]) >= 25, f"Too few geocoded burials: {len(d['ancient']['geocoded'])}"

    # 3. Live project integrity: IN155661 must NOT be in 30479a holding bucket!
    holding_ids = {k["kit"] for k in d["str_triage"]["holding_kits"]}
    assert "IN155661" not in holding_ids, "STALE PLACEMENT: IN155661 should be in 30475, NOT holding bucket!"
    pal_map = {p["kit"]: p for p in d["str_triage"]["palindrome_anomalies"]}
    assert "IN155661" in pal_map and len(pal_map["IN155661"]["flags"]) == 3, "IN155661 should show 3-locus palindrome burst!"

    # 4. Privacy audit: zero emails, zero living-family sidecar tokens
    emails = re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", raw)
    assert not emails, f"PRIVACY VIOLATION: emails found in public JSON: {emails[:5]}"
    for forbidden in ["davidrockett", "KROCKETT", "lstudies", "genealogy.db", "Morrison's Road"]:
        assert forbidden.lower() not in raw.lower(), f"PRIVACY VIOLATION: forbidden token {forbidden}"

    # 5. LTT sanity
    all_ltt = d["ltt"]["series"]["ALL"]
    assert all_ltt["clade_count"] >= 300, f"Too few LTT clades: {all_ltt['clade_count']}"
    assert len(d["ltt"]["bins"]) == len(all_ltt["raw_per_century"]) == len(all_ltt["ci_smoothed_per_century"])

    print(
        f"PASS: All integrity & privacy checks passed!\n"
        f"  Discover v{meta['discover_tree_version']}: {root_n} global Big Y testers across {meta['discover_clades_loaded']} clades\n"
        f"  Project live: {meta['project_in_s1194_kits']} in-clade Y-DNA kits ({meta['project_bigy_kits']} Big Y, {meta['project_holding_kits']} holding-bucket)\n"
        f"  Ancient DNA: {meta['ancient_geocoded']} geocoded + {meta['ancient_pending_coords']} pending-coords + {len(d['ancient']['errata'])} BAM errata\n"
        f"  STR Triage: {len(d['str_triage']['clade_modals'])} Big Y modals, {len(d['str_triage']['holding_kits'])} holding kits scored, {len(d['str_triage']['palindrome_anomalies'])} palindromic kits"
    )


if __name__ == "__main__":
    main()
