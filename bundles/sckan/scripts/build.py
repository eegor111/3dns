"""
Turn SCKAN's neuron populations into native keys, 1-hop statements and InterLex passports.

Why:
    SCKAN describes autonomic and sensory neuron *populations*: where their cell bodies sit, which
    nerves and ganglia their axons pass through, and where they end, with sympathetic /
    parasympathetic and pre- / post-ganglionic labels and the papers that support them. A population
    is not one A -> B link, so it gets its own key and each fact about it is one statement
    (ADR 0018: 1-hop only, nothing flattened). Places keep their native IDs (UBERON, InterLex `ILX:`)
    and meet the 3D model through Core's crosswalk (ADR 0020).

How:
    1. Parse `npo-merged.ttl` + `sparc-community-terms.ttl` with rdflib.
    2. Keep only SCKAN's own populations: neuron types whose defining class is one of SCKAN_SETS
       (NLP-curated, ApiNATOMY simple / complex models, Composer). Other neuron catalogues in the same
       file (Allen, Markram, Huang, …) are left out.
    3. For each population, one statement per fact in its OWL definition (soma in, axon in, axon ends
       in, dendrite in, sensory ending in, forward connection to another population, phenotypes) and
       per extra label (species, circuit role, sympathetic / parasympathetic). "Part of X" wrappers
       around a place are read as the place X. The predicate keeps SCKAN's own verb (`ilxtr:`); the
       mapping to Relation Ontology verbs is Core's shared relations list (step 2, not here).
    4. The population's route (`neuronPartialOrder`, a tree of places from cell body outwards) is
       stored on its key, not as statements: it is the population's shape, not a separate claim.
    5. InterLex places used by SCKAN get a key with their label. `subClassOf UBERON:x` becomes a
       passport `ILX · skos:broadMatch · UBERON` (the ILX place is a narrower kind; never merged,
       ADR 0020); `is part of UBERON:x` becomes a `BFO:0000050` statement.
    6. A read-only report measures coverage: species, sets, unhandled OWL shapes, how many places
       reach a key with a 3D mesh through the crosswalk.

Requires: fetch.py (pinned files in `.temp/source_cache/sckan/<TAG>/`). Python package `rdflib`.

Sources:
    - .temp/source_cache/sckan/<TAG>/npo-merged.ttl (CC BY 4.0)
    - .temp/source_cache/sckan/<TAG>/sparc-community-terms.ttl (CC BY 4.0; InterLex terms, CC BY)
    - Read-only report inputs: public/data/crosswalk/crosswalk.json,
      bundles/zanatomy/maps/nodes_to_fipat.tsv

Outputs:
    - public/data/sckan/keys.json
    - public/data/sckan/statements.tsv
    - bundles/sckan/maps/passports.sssom.tsv
    - bundles/sckan/reports/build_report.json

Usage: python bundles/sckan/scripts/build.py
"""
import csv
import importlib.util
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import date

try:
    import rdflib
    from rdflib import OWL, RDF, RDFS, URIRef, BNode
    from rdflib.collection import Collection
except ImportError:
    raise SystemExit("rdflib is missing: pip install -r pipeline/requirements.txt")

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))


def _load_local_fetch():
    """Load this bundle's fetch.py by file path to avoid cross-bundle module collisions."""
    spec = importlib.util.spec_from_file_location("_sckan_fetch", os.path.join(HERE, "fetch.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_fetch = _load_local_fetch()
VERSION = _fetch.VERSION
NPO_PATH = _fetch.NPO_PATH
TERMS_PATH = _fetch.TERMS_PATH

OUT_DATA_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "sckan", "data")
KEYS_OUT_PATH = os.path.join(OUT_DATA_DIR, "keys.json")
STATEMENTS_OUT_PATH = os.path.join(OUT_DATA_DIR, "statements.tsv")
MAPS_DIR = os.path.join(BUNDLE_DIR, "maps")
PASSPORTS_PATH = os.path.join(MAPS_DIR, "passports.sssom.tsv")
REPORTS_DIR = os.path.join(BUNDLE_DIR, "reports")
REPORT_PATH = os.path.join(REPORTS_DIR, "build_report.json")
CROSSWALK_PATH = os.path.join(ROOT_DIR, "public", "data", "crosswalk", "crosswalk.json")
ZANATOMY_MAP_PATH = os.path.join(ROOT_DIR, "bundles", "zanatomy", "maps", "nodes_to_fipat.tsv")

SOURCE_TAG = f"sckan:{VERSION}"

ILXTR = "http://uri.interlex.org/tgbugs/uris/readable/"
ILX_BASE = "http://uri.interlex.org/base/ilx_"
OBO = "http://purl.obolibrary.org/obo/"
COMPOSER = "http://uri.interlex.org/composer/uris/set/"
PART_OF = URIRef(OBO + "BFO_0000050")
ILX_PART_OF = URIRef(ILX_BASE + "0112785")  # InterLex "Is part of"
PARTIAL_ORDER = URIRef(ILXTR + "neuronPartialOrder")
CITATION = URIRef(ILXTR + "literatureCitation")
SKOS_PREF = URIRef("http://www.w3.org/2004/02/skos/core#prefLabel")
DEFINITION = URIRef(OBO + "IAO_0000115")

# Defining classes of SCKAN's own population sets (first member of each owl:intersectionOf).
SCKAN_SETS = {
    ILXTR + "NeuronSparcNlp": "sparc-nlp",
    ILXTR + "NeuronApinatSimple": "apinat-simple",
    ILXTR + "NeuronApinatComplex": "apinat-complex",
    ILXTR + "NeuronComposer": "composer",
}

# Properties whose value is a place. Everything else in a definition is a phenotype / label.
PLACE_PROPS = {
    "hasSomaLocatedIn", "hasSomaLocatedInLayer", "hasAxonLocatedIn", "hasAxonPresynapticElementIn",
    "hasAxonSensorySubcellularElementIn", "hasAxonLeadingToSensorySubcellularElementIn",
    "hasDendriteLocatedIn", "hasAxonSensorySubcellularStructure",
}
POPULATION_PROPS = {"hasForwardConnectionPhenotype"}

KNOWN_PREFIXES = [
    (OBO, lambda local: local.replace("_", ":", 1)),
    (ILX_BASE, lambda local: "ILX:" + local),
    (ILXTR, lambda local: "ilxtr:" + local),
    (COMPOSER, lambda local: "composer:" + local),
]
CURIE_MAP = {
    "UBERON": OBO + "UBERON_", "NCBITaxon": OBO + "NCBITaxon_", "PATO": OBO + "PATO_",
    "BFO": OBO + "BFO_", "ILX": ILX_BASE, "ilxtr": ILXTR, "composer": COMPOSER,
}


def curie(node):
    """Short, stable ID for a URI: UBERON:…, ILX:…, NCBITaxon:…, ilxtr:… (else the full URI)."""
    s = str(node)
    for base, fn in KNOWN_PREFIXES:
        if s.startswith(base):
            return fn(s[len(base):])
    return s


def local_name(node):
    """Last path segment of a URI (property names)."""
    return str(node).rstrip("/").rsplit("/", 1)[-1]


def label_of(g, node):
    """Best English label: skos:prefLabel, then rdfs:label."""
    for p in (SKOS_PREF, RDFS.label):
        v = g.value(node, p)
        if v is not None:
            return str(v)
    return None


class Unhandled:
    """Counts OWL shapes the build skips, so the report shows what was left out."""

    def __init__(self):
        self.counts = Counter()

    def add(self, kind):
        self.counts[kind] += 1


def place_values(g, value, skipped):
    """URIs a restriction value points at, unwrapping 'part of X' and region ∩ layer intersections."""
    if isinstance(value, URIRef):
        return [value]
    if g.value(value, OWL.onProperty) is not None:
        prop = g.value(value, OWL.onProperty)
        inner = g.value(value, OWL.someValuesFrom)
        if prop not in (PART_OF, ILX_PART_OF) or inner is None:
            skipped.add(f"nested restriction on {local_name(prop)}")
            return []
        return place_values(g, inner, skipped)
    members = g.value(value, OWL.intersectionOf)
    if members is not None:
        out = []
        for m in Collection(g, members):
            out.extend(place_values(g, m, skipped))
        return out
    if g.value(value, OWL.unionOf) is not None:
        skipped.add("place given as a union (either/or)")
        return []
    skipped.add("place of unknown shape")
    return []


def definition_facts(g, cls, skipped):
    """(property name, value URI) pairs from a population's owl:equivalentClass intersection."""
    facts = []
    set_name = None
    for eq in g.objects(cls, OWL.equivalentClass):
        members = g.value(eq, OWL.intersectionOf)
        if members is None:
            continue
        for item in Collection(g, members):
            if isinstance(item, URIRef):
                set_name = SCKAN_SETS.get(str(item), set_name)
                continue
            if g.value(item, OWL.complementOf) is not None:
                skipped.add("negated phenotype (not X)")
                continue
            prop = g.value(item, OWL.onProperty)
            value = g.value(item, OWL.someValuesFrom)
            if prop is None or value is None:
                skipped.add("nested class expression in definition")
                continue
            name = local_name(prop)
            if name in PLACE_PROPS:
                for v in place_values(g, value, skipped):
                    facts.append((name, v))
            elif isinstance(value, URIRef):
                facts.append((name, value))
            else:
                skipped.add(f"non-URI value on {name}")
    return set_name, facts


def subclass_facts(g, cls):
    """(property name, value URI) pairs from rdfs:subClassOf restrictions (species, roles, systems)."""
    facts = []
    for sup in g.objects(cls, RDFS.subClassOf):
        prop = g.value(sup, OWL.onProperty)
        value = g.value(sup, OWL.someValuesFrom)
        if prop is not None and isinstance(value, URIRef):
            facts.append((local_name(prop), value))
    return facts


def route_tree(g, node, skipped):
    """Partial-order list -> nested [place IDs, [children]]. A blank head = several starting places."""
    items = list(Collection(g, node))
    if not items:
        return None
    head, rest = items[0], items[1:]
    if isinstance(head, URIRef):
        places = [curie(head)]
    elif g.value(head, RDF.first) is not None:
        places = [curie(x) for x in Collection(g, head) if isinstance(x, URIRef)]
    else:
        places = []  # blank root: the route starts in several places at once
    children = [c for c in (route_tree(g, child, skipped) for child in rest) if c]
    return [places, children] if children else [places]


def parse():
    """Read both Turtle files and return populations, place terms and counters."""
    g = rdflib.Graph()
    g.parse(NPO_PATH, format="turtle")
    g.parse(TERMS_PATH, format="turtle")
    skipped = Unhandled()

    populations = {}
    for cls in set(g.subjects(OWL.equivalentClass, None)):
        if not isinstance(cls, URIRef):
            continue
        local = Unhandled()
        set_name, facts = definition_facts(g, cls, local)
        if set_name is None:
            continue
        skipped.counts.update(local.counts)
        facts += subclass_facts(g, cls)
        po = g.value(cls, PARTIAL_ORDER)
        populations[cls] = {
            "set": set_name,
            "label": label_of(g, cls),
            "facts": facts,
            "route": route_tree(g, po, skipped) if po is not None else None,
            "citations": sorted(str(c) for c in g.objects(cls, CITATION)),
        }
    return g, populations, skipped


def build(g, populations):
    """Keys, statements and passports from the parsed populations."""
    keys = {}
    statements = []
    places = set()

    for cls, pop in sorted(populations.items(), key=lambda kv: curie(kv[0])):
        pid = curie(cls)
        reference = " | ".join(pop["citations"])
        species = sorted({curie(v) for p, v in pop["facts"] if p == "hasInstanceInTaxon"})
        key = {"en": pop["label"], "set": pop["set"], "species": species}
        if pop["route"]:
            key["route"] = pop["route"]
        if pop["citations"]:
            key["refs"] = pop["citations"]
        # ApiNATOMY "simple" types summarise a detailed ("complex") model of the same name
        if pop["set"] == "apinat-simple":
            key["summaryOf"] = pid.replace("ilxtr:apinat-simple/", "ilxtr:", 1)
        keys[pid] = key
        seen = set()
        for prop, value in pop["facts"]:
            row = (pid, f"ilxtr:{prop}", curie(value))
            if row in seen:
                continue
            seen.add(row)
            statements.append(row + (prop, "assertion", SOURCE_TAG, reference))
            if prop in PLACE_PROPS:
                places.add(value)

    # Display names for every object the statements point at (UBERON places, phenotypes, species).
    # Only names: SCKAN is not the authority on these IDs, so they get no key of their own here.
    labels = {}
    for pid, _, obj, *_ in statements:
        if obj not in keys and obj not in labels:
            for uri in (base + obj.split(":", 1)[1] for prefix, base in CURIE_MAP.items()
                        if obj.startswith(prefix + ":")):
                name = label_of(g, URIRef(uri))
                if name:
                    labels[obj] = name
                    break

    passports = []
    for place in sorted(places, key=curie):
        pid = curie(place)
        if not pid.startswith("ILX:"):
            continue
        entry = {"en": label_of(g, place)}
        definition = g.value(place, DEFINITION)
        if definition is not None:
            entry["def"] = str(definition)
        keys[pid] = entry
        for sup in g.objects(place, RDFS.subClassOf):
            if isinstance(sup, URIRef) and curie(sup).startswith("UBERON:"):
                passports.append((pid, entry["en"] or "", "skos:broadMatch", curie(sup),
                                  label_of(g, sup) or "", "semapv:ManualMappingCuration",
                                  "sckan:subClassOf", "unreviewed", "ILX place is a narrower kind"))
            elif isinstance(sup, BNode) and g.value(sup, OWL.onProperty) in (PART_OF, ILX_PART_OF):
                whole = g.value(sup, OWL.someValuesFrom)
                if isinstance(whole, URIRef):
                    statements.append((pid, "BFO:0000050", curie(whole), "is part of",
                                       "definition", SOURCE_TAG, ""))
        for whole in g.objects(place, ILX_PART_OF):
            if isinstance(whole, URIRef):
                statements.append((pid, "BFO:0000050", curie(whole), "is part of",
                                   "definition", SOURCE_TAG, ""))
    for pid in [k for k in labels if k in keys]:
        del labels[pid]
    return keys, statements, passports, places, labels


def write_outputs(keys, statements, passports, labels):
    """Write keys.json, statements.tsv and passports.sssom.tsv."""
    os.makedirs(OUT_DATA_DIR, exist_ok=True)
    os.makedirs(MAPS_DIR, exist_ok=True)
    payload = {
        "about": (
            "SCKAN neuron populations (route tree, species, papers) and the InterLex places they "
            "use, keyed by native IDs. Facts about them are in statements.tsv."
        ),
        "source": f"SCKAN (NIH SPARC), release {_fetch.TAG}",
        "licence": "CC-BY-4.0",
        "version": VERSION,
        "curie_map": CURIE_MAP,
        "keys": keys,
        "labels": labels,
    }
    with open(KEYS_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    fields = ("subject", "predicate", "object", "source_predicate", "knowledge_level", "source",
              "value", "unit", "n", "reference")
    with open(STATEMENTS_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        w.writerow(fields)
        for subj, pred, obj, src_pred, level, src, ref in statements:
            w.writerow((subj, pred, obj, src_pred, level, src, "", "", "", ref))

    header = [
        "mapping_set_id: 3dns/bundles/sckan/passports",
        "license: https://creativecommons.org/publicdomain/zero/1.0/",
        f"mapping_date: {date.today().isoformat()}",
        "mapping_tool: bundles/sckan/scripts/build.py",
        f"subject_vocabulary: InterLex terms used by SCKAN {_fetch.TAG} (ILX:<id>)",
        "curie_map:",
        "  ILX: http://uri.interlex.org/base/ilx_",
        "  UBERON: http://purl.obolibrary.org/obo/UBERON_",
    ]
    with open(PASSPORTS_PATH, "w", encoding="utf-8", newline="\n") as f:
        for line in header:
            f.write(f"# {line}\n")
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        w.writerow(("subject_id", "subject_label", "predicate_id", "object_id", "object_label",
                    "mapping_justification", "match_method", "review", "comment"))
        w.writerows(passports)


def mesh_keys():
    """FIPAT keys that have a Z-Anatomy mesh (sides stripped), or None if the map is missing."""
    if not os.path.exists(ZANATOMY_MAP_PATH):
        return None
    out = set()
    with open(ZANATOMY_MAP_PATH, encoding="utf-8") as f:
        for line in f:
            if line.startswith("#"):
                continue
            for cell in line.rstrip("\n").split("\t"):
                if re.match(r"^(TNA|TA2):", cell):
                    out.add(re.sub(r"\.(l|r)$", "", cell))
    return out


def part_of_parents(statements, passports):
    """Parents for roll-up: `BFO:0000050` (part of) from FMA, UBERON and SCKAN, plus ILX broader kinds."""
    parents = defaultdict(set)
    for rel in ("fma", "uberon"):
        path = os.path.join(ROOT_DIR, "extensions", "datasets", rel, "data", "statements.tsv")
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                if row["predicate"] == "BFO:0000050":
                    parents[row["subject"]].add(row["object"])
    for subj, pred, obj, *_ in statements:
        if pred == "BFO:0000050":
            parents[subj].add(obj)
    for subj, _, _, obj, *_ in passports:
        parents[subj].add(obj)
    return parents


def mesh_reach(place_ids, statements, passports, max_steps=6):
    """How many places reach a meshed FIPAT key: same structure, or by walking up 'part of'."""
    meshed = mesh_keys()
    if meshed is None or not os.path.exists(CROSSWALK_PATH):
        return {"status": "skipped (crosswalk or zanatomy map not built)"}
    with open(CROSSWALK_PATH, encoding="utf-8") as f:
        cw = json.load(f)
    cluster_of = {}
    for cluster in cw.get("clusters", []):
        for member in cluster:
            cluster_of[member] = cluster
    parents = part_of_parents(statements, passports)

    def has_mesh(pid):
        return any(m in meshed for m in cluster_of.get(pid, (pid,)))

    def steps_to_mesh(pid):
        """0 = own mesh; n = mesh found n part-of steps up; None = none within max_steps."""
        seen, frontier = {pid}, [pid]
        for step in range(max_steps + 1):
            if any(has_mesh(p) for p in frontier):
                return step
            nxt = []
            for p in frontier:
                for member in cluster_of.get(p, (p,)):
                    for q in parents.get(member, ()):
                        if q not in seen:
                            seen.add(q)
                            nxt.append(q)
            frontier = nxt
        return None

    steps = {p: steps_to_mesh(p) for p in place_ids}
    own = sum(1 for s in steps.values() if s == 0)
    rolled = sum(1 for s in steps.values() if s)
    return {
        "places": len(place_ids),
        "own_mesh": own,
        "mesh_of_a_larger_part": rolled,
        "no_mesh": len(place_ids) - own - rolled,
        "steps": steps,
        "note": "Mesh = FIPAT key in a Core crosswalk cluster that Z-Anatomy maps a node to. "
                "Roll-up walks 'part of' (FMA, UBERON, SCKAN) and ILX broader kinds.",
    }


def population_reach(keys, statements, steps):
    """Human populations whose start / end can be lit on a mesh (own or a larger part)."""
    ends = ("hasAxonPresynapticElementIn", "hasAxonSensorySubcellularElementIn")
    by_pop = defaultdict(list)
    for subj, _, obj, src_pred, *_ in statements:
        by_pop[subj].append((src_pred, obj))
    human = [k for k, v in keys.items() if "set" in v and "NCBITaxon:9606" in v["species"]]

    def lit(pop, preds):
        return any(steps.get(o) is not None for p, o in by_pop[pop] if p in preds)

    start = {p for p in human if lit(p, ("hasSomaLocatedIn",))}
    end = {p for p in human if lit(p, ends)}
    return {"human": len(human), "start_lit": len(start), "end_lit": len(end),
            "both_lit": len(start & end)}


def report(populations, keys, statements, passports, places, skipped):
    """Write the read-only coverage report."""
    os.makedirs(REPORTS_DIR, exist_ok=True)
    pops = [k for k, v in keys.items() if "set" in v]
    human = [k for k in pops if "NCBITaxon:9606" in keys[k]["species"]]
    place_ids = sorted({curie(p) for p in places})
    ilx_ids = [p for p in place_ids if p.startswith("ILX:")]
    reach = mesh_reach(place_ids, statements, passports)
    steps = reach.pop("steps", {})
    data = {
        "source": _fetch.TAG,
        "generated": date.today().isoformat(),
        "populations": {
            "total": len(pops),
            "by_set": dict(Counter(keys[k]["set"] for k in pops)),
            "with_human": len(human),
            "human_only": sum(1 for k in human if keys[k]["species"] == ["NCBITaxon:9606"]),
            "no_species": sum(1 for k in pops if not keys[k]["species"]),
            "species": dict(Counter(s for k in pops for s in keys[k]["species"]).most_common()),
            "with_route": sum(1 for k in pops if "route" in keys[k]),
            "with_papers": sum(1 for k in pops if "refs" in keys[k]),
        },
        "statements": {
            "total": len(statements),
            "by_predicate": dict(Counter(s[1] for s in statements).most_common()),
        },
        "places": {
            "total": len(place_ids),
            "by_prefix": dict(Counter(p.split(":")[0] for p in place_ids).most_common()),
            "ilx_labelled": sum(1 for p in ilx_ids if keys.get(p, {}).get("en")),
            "ilx_with_uberon_passport": len({p[0] for p in passports}),
            "mesh_reach": reach,
        },
        "human_populations_on_mesh": population_reach(keys, statements, steps) if steps else {},
        "skipped_owl_shapes": dict(skipped.counts.most_common()),
    }
    with open(REPORT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    return data


def main():
    """Parse, build, write, report."""
    for path in (NPO_PATH, TERMS_PATH):
        if not os.path.exists(path):
            raise SystemExit(f"Missing {path}: run bundles/sckan/scripts/fetch.py first.")
    g, populations, skipped = parse()
    keys, statements, passports, places, labels = build(g, populations)
    write_outputs(keys, statements, passports, labels)
    data = report(populations, keys, statements, passports, places, skipped)
    print(json.dumps({k: data[k] for k in ("populations", "places", "human_populations_on_mesh")},
                     indent=2))


if __name__ == "__main__":
    sys.exit(main())
