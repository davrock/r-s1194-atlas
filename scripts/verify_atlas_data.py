#!/usr/bin/env python3
"""
Automated integrity & EU GDPR privacy verification gate for public/data/s1194-atlas.json.
Fails loudly on any count mismatch, errata contamination, or member PII / surname leak.
"""
import json
import os
import re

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

    # 3. EU GDPR / Zero-PII gate: zero member surnames, zero individual kit lists
    assert '"surname"' not in raw, "GDPR VIOLATION: 'surname' key found in public JSON!"
    assert '"kit"' not in raw, "GDPR VIOLATION: 'kit' key found in public JSON!"
    assert "holding_kits" not in d["str_triage"], "GDPR VIOLATION: individual holding_kits leaked!"
    assert "palindrome_anomalies" not in d["str_triage"], "GDPR VIOLATION: individual palindrome_anomalies leaked!"
    assert "kits" not in d["lookup"], "GDPR VIOLATION: individual lookup.kits leaked!"
    assert d["str_triage"]["palindrome_summary"]["triple_locus_count"] == 3, "Expected 3 triple-locus palindrome branches"
    assert d["str_triage"]["holding_scored_total"] >= 100, "Expected aggregate holding_scored_total >= 100"

    emails = re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", raw)
    assert not emails, f"PRIVACY VIOLATION: emails found in public JSON: {emails[:5]}"
    for forbidden in ["genealogy.db", "lstudies", "gmail.com"]:
        assert forbidden.lower() not in raw.lower(), f"GDPR/PRIVACY VIOLATION: forbidden token '{forbidden}' in public JSON!"

    # 4. LTT, Phylogeny & Convergence Matrix sanity
    all_ltt = d["ltt"]["series"]["ALL"]
    assert all_ltt["clade_count"] >= 300, f"Too few LTT clades: {all_ltt['clade_count']}"
    assert (
        len(d["ltt"]["bins"])
        == len(all_ltt["raw_per_century"])
        == len(all_ltt["ci_smoothed_per_century"])
        == len(all_ltt["light_smoothed_per_century"])
        == len(all_ltt["ci_rate_per_100"])
        == len(all_ltt["light_rate_per_100"])
    )
    assert len(d["phylogeny"]["nodes"]) == meta["discover_clades_loaded"], "Phylogeny node count mismatch!"
    assert len(d["phylogeny"]["starbursts"]) >= 5, "Missing starbursts!"
    assert len(d["phylogeny"]["bottlenecks"]) >= 5, "Missing bottlenecks!"
    assert len(d["str_triage"]["convergence_matrix"]) == 49, "Expected 7x7=49 convergence matrix cells!"

    # 5. Country Wilson CI, testing rate & population-weighted living men sanity
    root_countries = {c["country"]: c for c in mc["R-S1194"]["countries"]}
    for cname in ("Netherlands", "Germany", "France", "United Kingdom", "Belgium", "Ireland", "United States"):
        c = root_countries[cname]
        assert c["prevalence_ci95_low"] <= c["prevalence_pct"] <= c["prevalence_ci95_high"], f"Bad CI for {cname}"
        assert c["tests_per_million"] > 0 and c["est_living_men"] > 0, f"Missing rate/est_living_men for {cname}"
    assert root_countries["United States"]["is_diaspora"] is True
    assert root_countries["Germany"]["is_diaspora"] is False
    assert root_countries["Germany"]["est_living_men"] > root_countries["United Kingdom"]["est_living_men"] > root_countries["Ireland"]["est_living_men"]

    print(
        f"PASS: All integrity & EU GDPR zero-PII checks passed!\n"
        f"  Discover v{meta['discover_tree_version']}: {root_n} global Big Y testers across {meta['discover_clades_loaded']} clades\n"
        f"  Phylogeny: {len(d['phylogeny']['nodes'])} sunburst nodes, {len(d['phylogeny']['starbursts'])} starbursts, {len(d['phylogeny']['bottlenecks'])} long bottlenecks\n"
        f"  Project aggregate: {meta['project_in_s1194_kits']} in-clade kits ({meta['project_bigy_kits']} Big Y, {d['str_triage']['holding_scored_total']} holding scored — 0 surnames/kits exported)\n"
        f"  Ancient DNA: {meta['ancient_geocoded']} geocoded + {meta['ancient_pending_coords']} pending-coords + {len(d['ancient']['errata'])} BAM errata\n"
        f"  STR Helper: {len(d['str_triage']['clade_modals'])} Big Y modals, {len(d['str_triage']['convergence_matrix'])} convergence cells, {d['str_triage']['palindrome_summary']['triple_locus_count']} AZFc SNP branches"
    )


if __name__ == "__main__":
    main()
