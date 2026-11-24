"""
OpenStax M7: deterministic Pass A scan for physiological variables and dynamic processes.

Why:
    Builds a ranked backlog of biological/physiological models 3DNS needs across
    OpenStax Anatomy and Physiology 2e sections before selecting published models.

Caveats:
    - Deterministic keyword/sentence extraction (pass "A-deterministic", NO AI).
      An AI Pass B cross-check is separate (M6/M7 follow-up once a model/API is chosen).
    - Outputs a report and backlog only; builds zero simulation models.
    - Prefers body paragraphs, notes, and equations over exercises when selecting
      verbatim evidence sentences.

Sources:
    - public/data/text/openstax/{toc.json,sections/*.json} (CC BY-NC-SA 4.0)
    - public/data/text/openstax/links.json (optional, when linked)

Usage:
    npm run openstax:dynamics
"""
import argparse
import os
import re
import sys
from collections import Counter
from datetime import date

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
for p in (ROOT_DIR, CURRENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from fetch_openstax import OUT_DIR, SECTIONS_DIR, write_utf8_json  # noqa: E402
from link_openstax import iter_section_texts, iter_toc_sections, load_json  # noqa: E402
from pipeline import ui  # noqa: E402

STEP = {
    "name": "openstax_dynamics",
    "after": ["openstax", "openstax:link"],
    "inputs": {
        "toc": os.path.join(OUT_DIR, "toc.json"),
        "links": os.path.join(OUT_DIR, "links.json"),
        "sections_dir": SECTIONS_DIR,
    },
    "outputs": {
        "report": os.path.join(BUNDLE_DIR, "reports", "openstax_dynamics.json"),
        "backlog": os.path.join(ROOT_DIR, ".temp", "lesson-dynamics-backlog.md"),
    },
    "network": False,
}

# Physiological dynamics domains and deterministic cues (phrases avoid generic single-word false positives).
DYNAMICS_DOMAINS = [
    {
        "id": "homeostasis_feedback",
        "title": "Homeostasis & Negative/Positive Feedback Control",
        "variables": ["set point", "controlled variable", "effector response", "feedback gain"],
        "cues": [
            "negative feedback", "positive feedback", "homeostatic", "homeostasis",
            "set point", "control center", "feedback loop", "feedback mechanism",
        ],
    },
    {
        "id": "membrane_transport_gradients",
        "title": "Membrane Transport, Osmosis & Electrochemical Gradients",
        "variables": ["osmolarity", "tonicity", "concentration gradient", "Na+/K+ pump flux"],
        "cues": [
            "osmolarity", "osmotic pressure", "osmosis", "electrochemical gradient",
            "concentration gradient", "sodium-potassium pump", "active transport",
            "facilitated diffusion", "hypertonic", "hypotonic", "isotonic",
        ],
    },
    {
        "id": "action_potential_excitability",
        "title": "Membrane Excitability & Action Potential Propagation",
        "variables": ["membrane potential (Vm)", "threshold potential", "Na+/K+ conductance", "conduction velocity"],
        "cues": [
            "action potential", "resting membrane potential", "depolarization",
            "repolarization", "hyperpolarization", "threshold potential",
            "refractory period", "graded potential", "saltatory conduction",
            "voltage-gated sodium", "voltage-gated potassium",
        ],
    },
    {
        "id": "synaptic_neurotransmission",
        "title": "Synaptic Transmission & Neuromodulation",
        "variables": ["neurotransmitter release", "EPSP", "IPSP", "synaptic delay", "receptor occupancy"],
        "cues": [
            "synaptic cleft", "chemical synapse", "neurotransmitter",
            "excitatory postsynaptic", "inhibitory postsynaptic", "epsp", "ipsp",
            "temporal summation", "spatial summation", "acetylcholinesterase", "reuptake",
        ],
    },
    {
        "id": "autonomic_control",
        "title": "Autonomic Balance (Sympathetic / Parasympathetic Tone)",
        "variables": ["sympathetic tone", "parasympathetic tone", "vagal tone", "autonomic reflex"],
        "cues": [
            "sympathetic division", "parasympathetic division", "autonomic tone",
            "autonomic reflex", "fight-or-flight", "rest-and-digest", "vagal tone",
            "adrenergic receptor", "muscarinic receptor", "nicotinic receptor",
        ],
    },
    {
        "id": "muscle_contraction_mechanics",
        "title": "Excitation-Contraction Coupling & Cross-Bridge Force",
        "variables": ["intracellular Ca2+", "sarcomere force/tension", "cross-bridge cycling rate", "motor unit recruitment"],
        "cues": [
            "sliding filament", "cross-bridge", "excitation-contraction coupling",
            "sarcoplasmic reticulum", "muscle tension", "motor unit recruitment",
            "length-tension", "isometric contraction", "isotonic contraction", "muscle fatigue",
        ],
    },
    {
        "id": "cardiac_cycle_output",
        "title": "Cardiac Cycle, Stroke Volume & Cardiac Output",
        "variables": ["heart rate (HR)", "stroke volume (SV)", "cardiac output (CO)", "EDV / ESV", "ejection fraction"],
        "cues": [
            "cardiac output", "stroke volume", "heart rate", "cardiac cycle",
            "end-diastolic volume", "end-systolic volume", "frank-starling",
            "preload", "afterload", "contractility", "ejection fraction", "sinoatrial node",
        ],
    },
    {
        "id": "hemodynamics_blood_pressure",
        "title": "Arterial Blood Pressure, Vascular Resistance & Baroreflex",
        "variables": ["mean arterial pressure (MAP)", "systolic/diastolic pressure", "peripheral resistance", "capillary filtration (NFP)"],
        "cues": [
            "blood pressure", "mean arterial pressure", "peripheral resistance",
            "baroreceptor", "vasoconstriction", "vasodilation", "pulse pressure",
            "venous return", "capillary exchange", "net filtration pressure", "poiseuille",
        ],
    },
    {
        "id": "hemostasis_coagulation",
        "title": "Hemostasis, Platelet Plugging & Coagulation Cascade",
        "variables": ["clotting cascade activation", "fibrin formation", "fibrinolysis rate"],
        "cues": [
            "hemostasis", "coagulation cascade", "platelet plug", "fibrinogen",
            "prothrombin", "thrombin", "fibrinolysis", "plasmin", "tissue factor",
        ],
    },
    {
        "id": "immune_inflammatory_response",
        "title": "Innate Inflammation, Cytokine Signaling & Adaptive Kinetics",
        "variables": ["cytokine concentration", "antibody titer", "leukocyte chemotaxis"],
        "cues": [
            "inflammatory response", "cytokine", "complement cascade",
            "clonal selection", "antibody titer", "primary immune response",
            "secondary immune response", "antigen presentation", "phagocytosis",
        ],
    },
    {
        "id": "pulmonary_ventilation",
        "title": "Pulmonary Ventilation Mechanics & Lung Volumes",
        "variables": ["intrapulmonary pressure", "intrapleural pressure", "tidal volume", "minute ventilation", "compliance"],
        "cues": [
            "boyle's law", "tidal volume", "vital capacity", "alveolar ventilation",
            "intrapulmonary pressure", "intrapleural pressure", "lung compliance",
            "airway resistance", "pulmonary surfactant", "respiratory rate",
        ],
    },
    {
        "id": "gas_exchange_transport",
        "title": "Alveolar-Capillary Gas Exchange & O2/CO2 Transport",
        "variables": ["PO2 / PCO2 partial pressures", "Hb-O2 saturation", "bicarbonate buffer shift"],
        "cues": [
            "partial pressure", "dalton's law", "henry's law", "external respiration",
            "internal respiration", "oxyhemoglobin", "dissociation curve", "bohr effect",
            "chloride shift", "chemoreceptor", "carbonic anhydrase",
        ],
    },
    {
        "id": "renal_filtration_clearance",
        "title": "Glomerular Filtration (GFR), Tubular Reabsorption & RAAS",
        "variables": ["glomerular filtration rate (GFR)", "net filtration pressure", "renal clearance", "renin / angiotensin II"],
        "cues": [
            "glomerular filtration rate", "gfr", "tubular reabsorption",
            "tubular secretion", "myogenic mechanism", "tubuloglomerular feedback",
            "renin-angiotensin", "angiotensin ii", "countercurrent multiplier", "micturition",
        ],
    },
    {
        "id": "water_electrolyte_balance",
        "title": "Fluid Volume, Osmolarity (ADH) & Na+/K+ (Aldosterone)",
        "variables": ["extracellular osmolarity", "ADH levels", "aldosterone", "ANP", "plasma Na+/K+"],
        "cues": [
            "antidiuretic hormone", "aldosterone", "atrial natriuretic",
            "osmoreceptor", "fluid balance", "electrolyte balance",
            "water intoxication", "dehydration", "thirst mechanism", "aquaporin",
        ],
    },
    {
        "id": "acid_base_ph_regulation",
        "title": "Acid-Base Balance & Bicarbonate/Respiratory Compensation",
        "variables": ["arterial blood pH", "PaCO2", "plasma HCO3-", "H+ excretion"],
        "cues": [
            "acid-base balance", "bicarbonate buffer", "respiratory acidosis",
            "respiratory alkalosis", "metabolic acidosis", "metabolic alkalosis",
            "blood ph", "henderson-hasselbalch", "phosphate buffer",
        ],
    },
    {
        "id": "glucose_energy_metabolism",
        "title": "Blood Glucose Homeostasis, Insulin/Glucagon & ATP Flux",
        "variables": ["blood glucose", "insulin / glucagon", "metabolic rate", "glycogenolysis / gluconeogenesis"],
        "cues": [
            "blood glucose", "insulin", "glucagon", "glycogenesis", "glycogenolysis",
            "gluconeogenesis", "basal metabolic rate", "absorptive state", "postabsorptive state",
            "cellular respiration", "atp synthesis",
        ],
    },
    {
        "id": "hpa_stress_endocrine",
        "title": "HPA Axis Stress Response (CRH -> ACTH -> Cortisol)",
        "variables": ["CRH", "ACTH", "cortisol", "general adaptation syndrome stage"],
        "cues": [
            "cortisol", "adrenocorticotropic", "corticotropin-releasing",
            "general adaptation syndrome", "hypothalamic-pituitary-adrenal",
            "glucocorticoid", "epinephrine", "norepinephrine",
        ],
    },
    {
        "id": "thyroid_metabolic_axis",
        "title": "HPT Axis (TRH -> TSH -> T3/T4) & Metabolic Rate",
        "variables": ["TRH", "TSH", "T3 / T4 levels", "basal metabolic rate"],
        "cues": [
            "thyroid-stimulating hormone", "thyroxine", "triiodothyronine",
            "thyrotropin-releasing", "iodide trapping", "calorigenic",
            "hypothyroidism", "hyperthyroidism",
        ],
    },
    {
        "id": "calcium_bone_homeostasis",
        "title": "Calcium Homeostasis (PTH, Calcitriol, Calcitonin) & Bone Remodeling",
        "variables": ["serum Ca2+", "PTH", "calcitriol", "calcitonin", "osteoclast/osteoblast rate"],
        "cues": [
            "parathyroid hormone", "calcitonin", "calcitriol", "bone remodeling",
            "blood calcium", "calcium homeostasis", "osteoclast", "hypocalcemia", "hypercalcemia",
        ],
    },
    {
        "id": "thermoregulation",
        "title": "Thermoregulation & Heat Transfer",
        "variables": ["core body temperature", "skin blood flow", "sweat rate", "shivering thermogenesis"],
        "cues": [
            "thermoregulation", "body temperature", "sweat glands", "shivering",
            "heat loss", "hypothalamic thermostat", "vasomotor",
        ],
    },
    {
        "id": "digestive_motility_secretion",
        "title": "GI Motility, Digestive Secretion & Nutrient Absorption",
        "variables": ["gastric pH", "peristalsis rate", "gastrin / secretin / CCK", "absorption flux"],
        "cues": [
            "peristalsis", "segmentation", "gastric emptying", "gastrin",
            "secretin", "cholecystokinin", "cephalic phase", "gastric phase",
            "intestinal phase", "hydrochloric acid",
        ],
    },
    {
        "id": "reproductive_hpg_cycle",
        "title": "HPG Axis & Ovarian/Uterine Cyclical Hormonal Dynamics",
        "variables": ["GnRH pulse", "FSH / LH", "estrogen", "progesterone", "hCG"],
        "cues": [
            "menstrual cycle", "ovarian cycle", "luteinizing hormone",
            "follicle-stimulating hormone", "gonadotropin-releasing",
            "progesterone", "estradiol", "luteal phase", "follicular phase",
            "labor contractions", "oxytocin",
        ],
    },
]

SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9(])")


def split_sentences(text):
    clean = " ".join(text.split())
    if not clean:
        return []
    return [s.strip() for s in SENTENCE_SPLIT_RE.split(clean) if s.strip()]


def path_priority(path):
    if path.startswith("blocks[") and ".problem[" not in path and ".solution[" not in path:
        return 0
    if path.startswith("objectives["):
        return 1
    if path.startswith("glossary["):
        return 2
    if path == "title":
        return 3
    return 4


def compile_domain_patterns():
    compiled = []
    for dom in DYNAMICS_DOMAINS:
        pats = []
        for cue in dom["cues"]:
            # Word boundaries prevent substring accidents such as "gfr" inside another token.
            escaped = re.escape(cue)
            pats.append((cue, re.compile(rf"(?<![A-Za-z0-9]){escaped}(?![A-Za-z0-9])", re.IGNORECASE)))
        compiled.append((dom, pats))
    return compiled


def run_extract():
    toc_doc = load_json(STEP["inputs"]["toc"], None)
    if not toc_doc:
        ui.print_fatal("OpenStax toc.json not found.", "Run `npm run openstax` first.")
        return False

    links_doc = load_json(STEP["inputs"]["links"], {}) or {}
    links_sections = links_doc.get("sections", {})
    toc_sections = list(iter_toc_sections(toc_doc))
    compiled_domains = compile_domain_patterns()

    sections_out = []
    domain_buckets = {
        dom["id"]: {
            "id": dom["id"],
            "title": dom["title"],
            "variables": dom["variables"],
            "sections": [],
            "totalCueHits": 0,
            "sampleSentences": [],
        }
        for dom in DYNAMICS_DOMAINS
    }
    sections_with_dynamics = 0

    for sec_meta in toc_sections:
        sid = sec_meta["id"]
        sec_doc = load_json(os.path.join(STEP["inputs"]["sections_dir"], f"{sid}.json"), None)
        if not sec_doc:
            continue

        sec_matches = {dom["id"]: {"cues": Counter(), "sentences": []} for dom in DYNAMICS_DOMAINS}
        for path, _, text in iter_section_texts(sec_doc):
            prio = path_priority(path)
            sentences = split_sentences(text) or [text.strip()]
            for sent in sentences:
                if len(sent) < 25 and prio != 0:
                    continue
                for dom, pats in compiled_domains:
                    matched_cues = [cue for cue, rx in pats if rx.search(sent)]
                    if not matched_cues:
                        continue
                    bucket = sec_matches[dom["id"]]
                    for cue in matched_cues:
                        bucket["cues"][cue] += 1
                    if len(bucket["sentences"]) < 12:
                        bucket["sentences"].append({
                            "priority": prio,
                            "cueCount": len(matched_cues),
                            "cues": matched_cues,
                            "path": path,
                            "sentence": sent,
                        })

        sec_substances = sorted({m["substance"] for m in links_sections.get(sid, []) if "substance" in m})
        matched_domains = []
        for dom in DYNAMICS_DOMAINS:
            did = dom["id"]
            info = sec_matches[did]
            total_hits = sum(info["cues"].values())
            if total_hits < 2 and len(info["cues"]) < 2:
                # Require either >=2 distinct cues or >=2 total cue hits in the section to limit passing mentions.
                continue
            evidence = sorted(info["sentences"], key=lambda s: (s["priority"], -s["cueCount"], len(s["sentence"])))[:3]
            clean_evidence = [
                {"path": e["path"], "cues": e["cues"], "sentence": e["sentence"]}
                for e in evidence
            ]
            matched_domains.append({
                "id": did,
                "title": dom["title"],
                "variables": dom["variables"],
                "cueHits": total_hits,
                "distinctCues": len(info["cues"]),
                "topCues": [c for c, _ in info["cues"].most_common(6)],
                "evidence": clean_evidence,
            })

            db = domain_buckets[did]
            db["totalCueHits"] += total_hits
            db["sections"].append({
                "sectionId": sid,
                "number": sec_doc.get("number") or sec_meta.get("number"),
                "title": sec_doc.get("title") or sec_meta.get("title"),
                "cueHits": total_hits,
                "distinctCues": len(info["cues"]),
                "topEvidence": clean_evidence[0] if clean_evidence else None,
            })
            if len(db["sampleSentences"]) < 5 and clean_evidence:
                db["sampleSentences"].append({
                    "sectionId": sid,
                    "number": sec_doc.get("number") or sec_meta.get("number"),
                    "title": sec_doc.get("title") or sec_meta.get("title"),
                    **clean_evidence[0],
                })

        if matched_domains:
            sections_with_dynamics += 1
        matched_domains.sort(key=lambda d: (-d["cueHits"], -d["distinctCues"], d["id"]))
        sections_out.append({
            "sectionId": sid,
            "number": sec_doc.get("number") or sec_meta.get("number"),
            "title": sec_doc.get("title") or sec_meta.get("title"),
            "substancesLinked": sec_substances,
            "dynamics": matched_domains,
        })

    ranked_backlog = sorted(
        domain_buckets.values(),
        key=lambda d: (-len(d["sections"]), -d["totalCueHits"], d["id"]),
    )
    for row in ranked_backlog:
        row["sectionCount"] = len(row["sections"])
        row["sections"].sort(key=lambda s: (-s["cueHits"], -s["distinctCues"], s["sectionId"]))

    today = date.today().isoformat()
    report_doc = {
        "generated": today,
        "pass": "A-deterministic",
        "note": (
            "Deterministic keyword/sentence extraction from OpenStax A&P 2e sections. "
            "No LLM Pass B has run yet; no published models were selected or built here."
        ),
        "title": toc_doc.get("title"),
        "commit": toc_doc.get("commit"),
        "stats": {
            "sectionsTotal": len(sections_out),
            "sectionsWithDynamics": sections_with_dynamics,
            "domainsDefined": len(DYNAMICS_DOMAINS),
            "domainsMatched": sum(1 for d in ranked_backlog if d["sectionCount"] > 0),
        },
        "rankedModelsNeeded": ranked_backlog,
        "sections": sections_out,
    }
    write_utf8_json(STEP["outputs"]["report"], report_doc)

    # Write human-readable backlog markdown in .temp/lesson-dynamics-backlog.md
    lines = [
        "# OpenStax Lesson -> Dynamics Backlog (Pass A, Deterministic)",
        "",
        f"- **Generated:** {today}",
        f"- **Source:** {toc_doc.get('title')} (commit `{toc_doc.get('commit')}`, {toc_doc.get('licence')})",
        f"- **Pass:** `A-deterministic` (regex/phrase scan over real section text; **no AI Pass B run yet**, **no models built**)",
        f"- **Coverage:** {sections_with_dynamics} / {len(sections_out)} sections matched >= 2 dynamic cues across {report_doc['stats']['domainsMatched']} model domains.",
        "",
        "## Ranked Physiological Models Needed",
        "",
        "| Rank | Model Domain | Sections | Cue Hits | Key Variables |",
        "| ---: | --- | ---: | ---: | --- |",
    ]
    for rank, dom in enumerate(ranked_backlog, 1):
        if dom["sectionCount"] == 0:
            continue
        vars_str = ", ".join(dom["variables"])
        lines.append(f"| {rank} | {dom['title']} (`{dom['id']}`) | {dom['sectionCount']} | {dom['totalCueHits']} | {vars_str} |")

    lines.extend(["", "## Model Details & Cited Section Sentences", ""])
    for rank, dom in enumerate(ranked_backlog, 1):
        if dom["sectionCount"] == 0:
            continue
        lines.append(f"### {rank}. {dom['title']} (`{dom['id']}` — {dom['sectionCount']} sections)")
        lines.append("")
        lines.append(f"- **Variables:** {', '.join(dom['variables'])}")
        top_sec_labels = [f"§{s['number']} {s['title']}" if s.get("number") else s["title"] for s in dom["sections"][:6]]
        lines.append(f"- **Top sections:** {'; '.join(top_sec_labels)}")
        for sample in dom["sampleSentences"][:3]:
            sec_ref = f"§{sample['number']}" if sample.get("number") else sample["sectionId"]
            lines.append(f"- **Evidence ({sec_ref}, `{sample['path']}`):** \"{sample['sentence']}\"")
        lines.append("")

    os.makedirs(os.path.dirname(STEP["outputs"]["backlog"]), exist_ok=True)
    with open(STEP["outputs"]["backlog"], "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines).rstrip() + "\n")

    top_title = ranked_backlog[0]["title"] if ranked_backlog and ranked_backlog[0]["sectionCount"] else "none"
    ui.print_summary("OpenStax M7 Dynamics (Pass A)", {
        "Sections scanned": len(sections_out),
        "Sections with dynamics": sections_with_dynamics,
        "Domains matched": f"{report_doc['stats']['domainsMatched']} / {len(DYNAMICS_DOMAINS)}",
        "Top needed domain": top_title,
        "JSON report": os.path.relpath(STEP["outputs"]["report"], ROOT_DIR),
        "Backlog markdown": os.path.relpath(STEP["outputs"]["backlog"], ROOT_DIR),
    })
    return True


def main():
    parser = argparse.ArgumentParser(description="Scan OpenStax sections deterministically for physiological dynamics.")
    parser.parse_args()
    return 0 if run_extract() else 1


if __name__ == "__main__":
    sys.exit(main())
