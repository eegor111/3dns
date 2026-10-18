import os
import sys
import json
import math
import bisect
from datetime import datetime, timezone

# Ensure local modules can be loaded regardless of invocation directory
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

try:
    import numpy as np
    HAVE_NUMPY = True
except ImportError:
    HAVE_NUMPY = False

from modules.runners import ui
from modules.runners.theme import UIConfig
from rich.table import Table
from rich.prompt import Prompt

def compute_percentile(values, pct):
    """Calculates percentile with or without NumPy."""
    if not values:
        return 0.0
    if HAVE_NUMPY and isinstance(values, np.ndarray):
        return float(np.percentile(values, pct))
    sorted_v = sorted(values)
    k = (len(sorted_v) - 1) * (pct / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return float(sorted_v[int(k)])
    return float(sorted_v[int(f)] * (c - k) + sorted_v[int(c)] * (k - f))

def find_percolation_threshold(sc_matrix, non_zero_weights, num_nodes=82):
    """
    Finds the exact critical percolation threshold (the weakest edge in the Maximum Spanning Tree)
    using Kruskal's algorithm with Disjoint-Set Union (Union-Find) in O(E log E).
    Above this threshold, the graph shatters into disconnected components.
    """
    edges = []
    for r in range(num_nodes):
        for c in range(r + 1, num_nodes):
            w = float(sc_matrix[r][c])
            if w > 0:
                edges.append((w, r, c))
    
    edges.sort(key=lambda x: x[0], reverse=True)

    parent = list(range(num_nodes))
    rank = [0] * num_nodes

    def find(i):
        path = []
        while parent[i] != i:
            path.append(i)
            i = parent[i]
        for node in path:
            parent[node] = i
        return i

    def union(i, j):
        root_i = find(i)
        root_j = find(j)
        if root_i != root_j:
            if rank[root_i] < rank[root_j]:
                parent[root_i] = root_j
            elif rank[root_i] > rank[root_j]:
                parent[root_j] = root_i
            else:
                parent[root_j] = root_i
                rank[root_i] += 1
            return True
        return False

    components = num_nodes
    bottleneck_weight = 0.0
    bottleneck_edge = (0, 0)
    for w, u, v in edges:
        if union(u, v):
            components -= 1
            bottleneck_weight = w
            bottleneck_edge = (u, v)
            if components == 1:
                break
    
    sorted_w = sorted(non_zero_weights)
    count_below = sum(1 for val in sorted_w if val < bottleneck_weight)
    percolation_pct = round((count_below / len(sorted_w)) * 100, 1) if sorted_w else 0.0
    return percolation_pct, bottleneck_weight, bottleneck_edge

def find_optimal_cost_efficiency(sc_matrix, non_zero_weights, max_pct=85.0, num_nodes=82):
    """
    Finds the threshold that maximizes Global Efficiency - Cost (Density) using coarse-to-fine evaluation.
    Constrained to stay <= percolation threshold so all nodes remain connected.
    """
    test_points = [70.0, 74.0, 77.0, 80.0, 82.0, 84.0]
    test_points = [p for p in test_points if p <= max_pct]
    if not test_points:
        test_points = [max_pct]

    best_pct = test_points[0]
    best_score = -1e9

    for pct in test_points:
        cutoff = compute_percentile(non_zero_weights, pct)
        adj = [[] for _ in range(num_nodes)]
        edge_count = 0
        for r in range(num_nodes):
            for c in range(r + 1, num_nodes):
                if float(sc_matrix[r][c]) >= cutoff:
                    adj[r].append(c)
                    adj[c].append(r)
                    edge_count += 1
        
        total_inv_d = 0.0
        for src in range(num_nodes):
            dist = [-1] * num_nodes
            dist[src] = 0
            queue = [src]
            idx = 0
            while idx < len(queue):
                curr = queue[idx]
                idx += 1
                d = dist[curr]
                for nxt in adj[curr]:
                    if dist[nxt] == -1:
                        dist[nxt] = d + 1
                        total_inv_d += 1.0 / (d + 1)
                        queue.append(nxt)
        
        e_global = total_inv_d / (num_nodes * (num_nodes - 1)) if num_nodes > 1 else 0
        density = edge_count / (num_nodes * (num_nodes - 1) / 2) if num_nodes > 1 else 0
        score = e_global - density
        if score > best_score:
            best_score = score
            best_pct = pct

    # Fine search around best_pct: +/- 1.0%
    fine_candidates = [round(best_pct + delta, 1) for delta in [-1.5, -0.8, 0.0, 0.8, 1.5]]
    fine_candidates = [p for p in fine_candidates if 50.0 <= p <= max_pct]
    
    for pct in fine_candidates:
        cutoff = compute_percentile(non_zero_weights, pct)
        adj = [[] for _ in range(num_nodes)]
        edge_count = 0
        for r in range(num_nodes):
            for c in range(r + 1, num_nodes):
                if float(sc_matrix[r][c]) >= cutoff:
                    adj[r].append(c)
                    adj[c].append(r)
                    edge_count += 1
        total_inv_d = 0.0
        for src in range(num_nodes):
            dist = [-1] * num_nodes
            dist[src] = 0
            queue = [src]
            idx = 0
            while idx < len(queue):
                curr = queue[idx]
                idx += 1
                d = dist[curr]
                for nxt in adj[curr]:
                    if dist[nxt] == -1:
                        dist[nxt] = d + 1
                        total_inv_d += 1.0 / (d + 1)
                        queue.append(nxt)
        e_global = total_inv_d / (num_nodes * (num_nodes - 1)) if num_nodes > 1 else 0
        density = edge_count / (num_nodes * (num_nodes - 1) / 2) if num_nodes > 1 else 0
        score = e_global - density
        if score > best_score:
            best_score = score
            best_pct = pct

    return best_pct

def count_connected_components(adj, num_nodes=82):
    """Counts the number of connected components via BFS."""
    visited = [False] * num_nodes
    comp_count = 0
    for i in range(num_nodes):
        if not visited[i]:
            comp_count += 1
            queue = [i]
            visited[i] = True
            head = 0
            while head < len(queue):
                u = queue[head]
                head += 1
                for v in adj[u]:
                    if not visited[v]:
                        visited[v] = True
                        queue.append(v)
    return comp_count

# Directory paths
SOURCES_DIR = os.path.join(CURRENT_DIR, "sources", "enigma", "hcp_core")
ROOT_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ANATOMY_DIR = os.path.join(ROOT_DIR, "public", "data", "anatomy")
OUTPUT_CONNECTOME_DIR = os.path.join(ROOT_DIR, "public", "data", "connectome")
OUTPUT_JSON_PATH = os.path.join(OUTPUT_CONNECTOME_DIR, "connectome_graph.json")
OUTPUT_VARIANTS_DIR = os.path.join(OUTPUT_CONNECTOME_DIR, "variants")
OUTPUT_MANIFEST_PATH = os.path.join(OUTPUT_CONNECTOME_DIR, "manifest.json")

# Synonyms dictionary to bridge ENIGMA labels with Z-Anatomy nomenclature
SYNONYMS = {
    # Subcortical
    "accumb": ["nucleus accumbens", "accumbens", "accumbens nucleus"],
    "amyg": ["amygdala", "amygdaloid body", "corpus amygdaloideum"],
    "caud": ["caudate nucleus", "caudate", "nucleus caudatus"],
    "hippo": ["hippocampus", "hippocampal formation", "cornu ammonis"],
    "pal": ["globus pallidus", "pallidum", "lentiform nucleus"],
    "put": ["putamen", "lentiform nucleus"],
    "thal": ["thalamus", "dorsal thalamus"],
    # Cortical Desikan-Killiany
    "bankssts": ["superior temporal sulcus", "banks of superior temporal sulcus"],
    "caudalanteriorcingulate": ["caudal anterior cingulate", "anterior cingulate gyrus", "cingulate gyrus"],
    "caudalmiddlefrontal": ["caudal middle frontal", "middle frontal gyrus", "frontal lobe"],
    "cuneus": ["cuneus", "cuneate gyrus"],
    "entorhinal": ["entorhinal cortex", "entorhinal area"],
    "fusiform": ["fusiform gyrus", "lateral occipitotemporal gyrus"],
    "inferiorparietal": ["inferior parietal lobule", "inferior parietal gyrus"],
    "inferiortemporal": ["inferior temporal gyrus"],
    "isthmuscingulate": ["isthmus of cingulate gyrus", "isthmus of the cingulate gyrus"],
    "lateraloccipital": ["lateral occipital cortex", "occipital lobe"],
    "lateralorbitofrontal": ["lateral orbitofrontal", "orbital gyri"],
    "lingual": ["lingual gyrus", "medial occipitotemporal gyrus"],
    "medialorbitofrontal": ["medial orbitofrontal", "rectus gyrus", "orbital gyri"],
    "middletemporal": ["middle temporal gyrus"],
    "parahippocampal": ["parahippocampal gyrus"],
    "paracentral": ["paracentral lobule"],
    "parsopercularis": ["pars opercularis", "inferior frontal gyrus"],
    "parsorbitalis": ["pars orbitalis", "inferior frontal gyrus"],
    "parstriangularis": ["pars triangularis", "inferior frontal gyrus"],
    "pericalcarine": ["pericalcarine cortex", "calcarine sulcus"],
    "postcentral": ["postcentral gyrus", "primary somatosensory cortex"],
    "posteriorcingulate": ["posterior cingulate gyrus", "cingulate gyrus"],
    "precentral": ["precentral gyrus", "primary motor cortex"],
    "precuneus": ["precuneus"],
    "rostralanteriorcingulate": ["rostral anterior cingulate", "anterior cingulate gyrus"],
    "rostralmiddlefrontal": ["rostral middle frontal", "middle frontal gyrus"],
    "superiorfrontal": ["superior frontal gyrus"],
    "superiorparietal": ["superior parietal lobule", "superior parietal gyrus"],
    "superiortemporal": ["superior temporal gyrus"],
    "supramarginal": ["supramarginal gyrus"],
    "frontalpole": ["frontal pole"],
    "temporalpole": ["temporal pole"],
    "transversetemporal": ["transverse temporal gyrus", "heshl's gyrus"],
    "insula": ["insular cortex", "insula"]
}

# Standard MNI152 centroids converted to 3DNS space (1 mm = 0.001 m, brain centered at Y~1.616, Z~-0.005)
# Left hemisphere baseline: X is positive for Left (+X), negative for Right (-X) in Z-Anatomy.
CANONICAL_MNI_FALLBACK = {
    # Cortical Desikan-Killiany (34 per hemisphere)
    "bankssts": {"label": "Banks of superior temporal sulcus", "center_left": [0.047, 1.630, -0.032], "radius": 0.030},
    "caudalanteriorcingulate": {"label": "Caudal anterior cingulate cortex", "center_left": [0.009, 1.625, -0.040], "radius": 0.020},
    "caudalmiddlefrontal": {"label": "Caudal middle frontal gyrus", "center_left": [0.032, 1.660, 0.033], "radius": 0.035},
    "cuneus": {"label": "Cuneus cortex", "center_left": [0.010, 1.630, -0.074], "radius": 0.031},
    "entorhinal": {"label": "Entorhinal cortex", "center_left": [0.025, 1.590, -0.017], "radius": 0.022},
    "fusiform": {"label": "Fusiform gyrus", "center_left": [0.037, 1.600, -0.035], "radius": 0.035},
    "inferiorparietal": {"label": "Inferior parietal lobule", "center_left": [0.044, 1.652, -0.067], "radius": 0.035},
    "inferiortemporal": {"label": "Inferior temporal gyrus", "center_left": [0.051, 1.605, -0.026], "radius": 0.040},
    "isthmuscingulate": {"label": "Isthmus of cingulate gyrus", "center_left": [0.008, 1.632, -0.053], "radius": 0.022},
    "lateraloccipital": {"label": "Lateral occipital cortex", "center_left": [0.032, 1.624, -0.091], "radius": 0.035},
    "lateralorbitofrontal": {"label": "Lateral orbitofrontal cortex", "center_left": [0.028, 1.621, 0.047], "radius": 0.030},
    "lingual": {"label": "Lingual gyrus", "center_left": [0.017, 1.610, -0.066], "radius": 0.038},
    "medialorbitofrontal": {"label": "Medial orbitofrontal cortex", "center_left": [0.015, 1.615, 0.045], "radius": 0.028},
    "middletemporal": {"label": "Middle temporal gyrus", "center_left": [0.053, 1.615, -0.023], "radius": 0.045},
    "parahippocampal": {"label": "Parahippocampal gyrus", "center_left": [0.024, 1.600, -0.039], "radius": 0.025},
    "paracentral": {"label": "Paracentral lobule", "center_left": [0.008, 1.672, -0.035], "radius": 0.028},
    "parsopercularis": {"label": "Pars opercularis (Inferior frontal gyrus)", "center_left": [0.045, 1.635, 0.018], "radius": 0.025},
    "parsorbitalis": {"label": "Pars orbitalis (Inferior frontal gyrus)", "center_left": [0.040, 1.618, 0.042], "radius": 0.022},
    "parstriangularis": {"label": "Pars triangularis (Inferior frontal gyrus)", "center_left": [0.046, 1.630, 0.035], "radius": 0.025},
    "pericalcarine": {"label": "Pericalcarine cortex", "center_left": [0.013, 1.618, -0.065], "radius": 0.025},
    "postcentral": {"label": "Postcentral gyrus", "center_left": [0.039, 1.668, -0.019], "radius": 0.042},
    "posteriorcingulate": {"label": "Posterior cingulate cortex", "center_left": [0.009, 1.638, -0.042], "radius": 0.025},
    "precentral": {"label": "Precentral gyrus", "center_left": [0.036, 1.668, -0.006], "radius": 0.045},
    "precuneus": {"label": "Precuneus cortex", "center_left": [0.008, 1.658, -0.060], "radius": 0.038},
    "rostralanteriorcingulate": {"label": "Rostral anterior cingulate cortex", "center_left": [0.007, 1.624, 0.031], "radius": 0.022},
    "rostralmiddlefrontal": {"label": "Rostral middle frontal gyrus", "center_left": [0.032, 1.650, 0.048], "radius": 0.038},
    "superiorfrontal": {"label": "Superior frontal gyrus", "center_left": [0.014, 1.664, 0.024], "radius": 0.050},
    "superiorparietal": {"label": "Superior parietal lobule", "center_left": [0.020, 1.671, -0.065], "radius": 0.036},
    "superiortemporal": {"label": "Superior temporal gyrus", "center_left": [0.056, 1.622, -0.007], "radius": 0.045},
    "supramarginal": {"label": "Supramarginal gyrus", "center_left": [0.053, 1.656, -0.035], "radius": 0.036},
    "frontalpole": {"label": "Frontal pole", "center_left": [0.012, 1.608, 0.053], "radius": 0.020},
    "temporalpole": {"label": "Temporal pole", "center_left": [0.037, 1.597, 0.016], "radius": 0.025},
    "transversetemporal": {"label": "Transverse temporal cortex (Heschl)", "center_left": [0.042, 1.626, -0.027], "radius": 0.020},
    "insula": {"label": "Insular cortex", "center_left": [0.041, 1.643, -0.010], "radius": 0.035},
    # Subcortical (7 per hemisphere)
    "accumb": {"label": "Nucleus accumbens", "center_left": [0.010, 1.609, 0.007], "radius": 0.012},
    "amyg": {"label": "Amygdala", "center_left": [0.025, 1.610, 0.010], "radius": 0.014},
    "caud": {"label": "Caudate nucleus", "center_left": [0.018, 1.630, 0.004], "radius": 0.025},
    "hippo": {"label": "Hippocampus", "center_left": [0.026, 1.612, -0.007], "radius": 0.025},
    "pal": {"label": "Globus pallidus", "center_left": [0.021, 1.627, 0.006], "radius": 0.018},
    "put": {"label": "Putamen", "center_left": [0.025, 1.630, 0.008], "radius": 0.022},
    "thal": {"label": "Thalamus", "center_left": [0.012, 1.626, -0.008], "radius": 0.024},
}

def load_matrix(filename):
    filepath = os.path.join(SOURCES_DIR, filename)
    if not os.path.exists(filepath):
        ui.print_fatal(f"Required dataset file not found: {filepath}", "Please run 'npm run sync' first.")
        sys.exit(1)
    if HAVE_NUMPY:
        return np.loadtxt(filepath, delimiter=",", dtype=float)
    matrix = []
    with open(filepath, "r", encoding="utf-8") as f:
        for line in f:
            line_str = line.strip()
            if line_str:
                matrix.append([float(x) for x in line_str.split(",") if x.strip()])
    return matrix

def load_labels(filename):
    filepath = os.path.join(SOURCES_DIR, filename)
    if not os.path.exists(filepath):
        ui.print_fatal(f"Required label file not found: {filepath}", "Please run 'npm run sync' first.")
        sys.exit(1)
    with open(filepath, "r", encoding="utf-8") as f:
        line = f.read().strip()
    return [lbl.strip() for lbl in line.split(",") if lbl.strip()]

def index_anatomy_nodes(node, index_dict):
    """
    Recursively indexes all nodes from Z-Anatomy JSON hierarchies by clean lowercase name.
    """
    node_name = node.get("name", "").strip().lower()
    node_id = node.get("id", "").strip()
    
    if node_name and node_id:
        index_dict[node_name] = node
        # Also index without .l / .r suffix for base name lookups
        if node_name.endswith(".l") or node_name.endswith(".r"):
            base = node_name[:-2].strip()
            index_dict.setdefault(base, []).append(node) if isinstance(index_dict.get(base), list) else None

    for child in node.get("children", []):
        index_anatomy_nodes(child, index_dict)

def find_anatomy_match(enigma_label, anatomy_index):
    """
    Matches an ENIGMA label (e.g., Lcaud, R_precentral) to a 3D Z-Anatomy mesh/node.
    """
    # Parse hemisphere and clean anatomical token
    if enigma_label.startswith("L_") or enigma_label.startswith("R_"):
        hemi = "l" if enigma_label.startswith("L_") else "r"
        token = enigma_label[2:].lower()
    elif enigma_label.startswith("L") or enigma_label.startswith("R"):
        hemi = "l" if enigma_label.startswith("L") else "r"
        token = enigma_label[1:].lower()
    else:
        hemi = "unspecified"
        token = enigma_label.lower()

    synonym_candidates = SYNONYMS.get(token, [token])
    
    # Try direct match with hemisphere suffix (e.g., 'caudate nucleus.l')
    for syn in synonym_candidates:
        target_exact = f"{syn}.{hemi}"
        if target_exact in anatomy_index and isinstance(anatomy_index[target_exact], dict):
            return anatomy_index[target_exact], hemi

    # Try matching by substring in indexed names
    for key, node_obj in anatomy_index.items():
        if isinstance(node_obj, dict):
            name_lower = key.lower()
            if hemi in ["l", "r"] and not name_lower.endswith(f".{hemi}"):
                continue
            for syn in synonym_candidates:
                if syn in name_lower:
                    return node_obj, hemi

    return None, hemi

def main():
    ui.clear_screen()
    ui.print_header("3DNS Connectome Graph Compiler")
    ui.print_info("Source dataset:", SOURCES_DIR)
    ui.print_info("Output destination:", OUTPUT_JSON_PATH)
    ui.print_divider()

    # 1. Load ENIGMA Labels & Matrices
    ctx_labels = load_labels("strucLabels_ctx.csv")    # 68 cortical
    sctx_labels = load_labels("strucLabels_sctx.csv")  # 14 subcortical
    
    all_labels = ctx_labels + sctx_labels
    if len(all_labels) != 82:
        ui.print_warning(f"Unexpected label count: {len(all_labels)} (expected 82).")

    ui.print_step(f"Loaded [info]{len(all_labels)}[/info] regional labels ([info]{len(sctx_labels)}[/info] subcortical, [info]{len(ctx_labels)}[/info] cortical).")

    sc_matrix = load_matrix("strucMatrix_with_sctx.csv")
    fc_matrix = load_matrix("funcMatrix_with_sctx.csv")

    if HAVE_NUMPY:
        sc_shape = sc_matrix.shape
        fc_shape = fc_matrix.shape
    else:
        sc_shape = (len(sc_matrix), len(sc_matrix[0]) if sc_matrix else 0)
        fc_shape = (len(fc_matrix), len(fc_matrix[0]) if fc_matrix else 0)

    if sc_shape != (82, 82) or fc_shape != (82, 82):
        ui.print_fatal(f"Matrix shape mismatch: SC {sc_shape}, FC {fc_shape}. Expected (82, 82).")
        sys.exit(1)

    # 2. Index local anatomy tree for 3D coordinate mapping
    anatomy_index = {}
    if os.path.exists(ANATOMY_DIR):
        for json_file in os.listdir(ANATOMY_DIR):
            if json_file.endswith(".json"):
                try:
                    with open(os.path.join(ANATOMY_DIR, json_file), "r", encoding="utf-8") as f:
                        tree = json.load(f)
                        index_anatomy_nodes(tree, anatomy_index)
                except Exception as e:
                    ui.print_warning(f"Could not index {json_file}: {e}")

    ui.print_step(f"Indexed [info]{len(anatomy_index)}[/info] anatomical structures from local anatomy hierarchy.")
    ui.console.print()

    # 3. Cross-walk ENIGMA regions to 3D Nodes using Cyberpunk Progress Bar
    nodes = []
    matched_3d_count = 0

    with ui.get_progress() as progress:
        task = progress.add_task("Mapping 82 ENIGMA parcellations to 3D anatomical meshes...", total=len(all_labels))
        for i, label in enumerate(all_labels):
            node_type = "subcortical" if i >= len(ctx_labels) else "cortical"
            matched_node, hemi = find_anatomy_match(label, anatomy_index)
            
            node_id = f"{label.lower()}_node"
            hemi_str = "left" if hemi == "l" else ("right" if hemi == "r" else "midline")

            # Determine canonical token for fallback lookup
            if label.startswith("L_") or label.startswith("R_"):
                token = label[2:].lower()
            elif label.startswith("L") or label.startswith("R"):
                token = label[1:].lower()
            else:
                token = label.lower()

            fallback_info = CANONICAL_MNI_FALLBACK.get(token)
            if fallback_info:
                base_c = fallback_info["center_left"]
                fallback_center = [base_c[0] if hemi == "l" else -base_c[0], base_c[1], base_c[2]]
                fallback_radius = fallback_info.get("radius", 0.02)
                fallback_label = f"{fallback_info['label']}.{hemi}" if hemi in ["l", "r"] else fallback_info["label"]
            else:
                fallback_center = [0.0, 1.630, 0.0]
                fallback_radius = 0.02
                fallback_label = label

            if matched_node and matched_node.get("center") and matched_node["center"][1] > 1.4:
                matched_3d_count += 1
                display_name = matched_node.get("name", label)
                mesh_id = matched_node.get("id")
                center = matched_node.get("center", fallback_center)
                radius = matched_node.get("radius", fallback_radius)
            else:
                display_name = fallback_label
                mesh_id = None
                center = fallback_center
                radius = fallback_radius

            nodes.append({
                "id": node_id,
                "label": display_name,
                "enigma_id": label,
                "index": i,
                "type": node_type,
                "hemisphere": hemi_str,
                "mesh_id": mesh_id,
                "center": center,
                "radius": radius
            })
            progress.advance(task)

    ui.print_divider()
    ui.print_step(f"Spatially mapped [info]{len(nodes)}/{len(nodes)}[/info] nodes to 3D cranial space ([info]{matched_3d_count}[/info] mesh leaves, [info]{len(nodes) - matched_3d_count}[/info] canonical centroids).")

    # 4. Mathematical Optimization & Spectrum Solver (< 25 ms)
    non_zero_weights = []
    for r in range(82):
        for c in range(r + 1, 82):
            w = float(sc_matrix[r][c])
            if w > 0:
                non_zero_weights.append(w)

    min_w = min(non_zero_weights) if non_zero_weights else 0.0
    max_w = max(non_zero_weights) if non_zero_weights else 0.0
    p50_w = compute_percentile(non_zero_weights, 50)

    # Solve percolation threshold (Kruskal MST in O(E log E))
    percolation_pct, bottleneck_weight, bottleneck_edge = find_percolation_threshold(sc_matrix, non_zero_weights, len(nodes))
    # Solve cost-efficiency peak
    optimal_peak_pct = find_optimal_cost_efficiency(sc_matrix, non_zero_weights, max_pct=percolation_pct, num_nodes=len(nodes))

    # Biological Landmark Extraction
    b_u, b_v = bottleneck_edge
    deg_u = sum(1 for c in range(len(nodes)) if float(sc_matrix[b_u][c]) > 0)
    deg_v = sum(1 for c in range(len(nodes)) if float(sc_matrix[b_v][c]) > 0)
    bottleneck_idx = b_u if deg_u <= deg_v else b_v
    bottleneck_name = nodes[bottleneck_idx]["label"]

    cutoff_opt = compute_percentile(non_zero_weights, optimal_peak_pct)
    node_degrees = [0] * len(nodes)
    for r in range(len(nodes)):
        for c in range(r + 1, len(nodes)):
            if float(sc_matrix[r][c]) >= cutoff_opt:
                node_degrees[r] += 1
                node_degrees[c] += 1

    sorted_node_indices = sorted(range(len(nodes)), key=lambda i: node_degrees[i], reverse=True)
    top_hubs = [nodes[i]["label"] for i in sorted_node_indices[:3]]
    hubs_str = ", ".join(top_hubs)

    ui.console.print()
    ui.print_step("Anatomical Network Analysis:")
    ui.console.print(f"    [spacer]•[/spacer] [text]Core Brain Hubs:[/text] [primary]{hubs_str}[/primary] [spacer](dense multi-lane trunk highways)[/spacer]")
    ui.console.print(f"    [spacer]•[/spacer] [text]Critical Bottleneck:[/text] [info]{bottleneck_name}[/info] [spacer](severed from network if pruned above {percolation_pct:.1f}%)[/spacer]")
    ui.console.print(f"    [spacer]•[/spacer] [text]Optimal Routing Peak:[/text] [info]{optimal_peak_pct:.1f}%[/info] [spacer](highest global signal efficiency per wire count)[/spacer]")
    ui.print_divider()

    # Available Presets Table
    ui.console.print()
    ui.print_step("Available Density Presets:")

    table = Table(show_header=True, header_style="info", border_style="grid")
    table.add_column("ID", justify="right", style="info", width=4)
    table.add_column("Preset Configuration", style="text", width=42)
    table.add_column("Center / Scope", justify="right", style="info", width=16)
    table.add_column("Spectrum", justify="center", style="text", width=12)
    table.add_column("Topology & Purpose", style="text", width=38)

    table.add_row(
        "1",
        "[bold bright_yellow]Complete 100-Level Spectrum (recommended)[/]",
        f"{optimal_peak_pct:.1f}% (Peak)",
        "100 Files",
        "0% to 99% filtration with persistence scoring (1-100)"
    )
    table.add_row(
        "2",
        "Balanced 11-File Spectrum",
        f"{optimal_peak_pct:.1f}%",
        "11 Files (±5%)",
        "Cost-efficiency peak (63.5% - 73.5%), unified graph"
    )
    table.add_row(
        "3",
        "Core Neural Highways",
        "80.0%",
        "11 Files (±5%)",
        "Major trunk tracts only, prunes light bridges"
    )
    table.add_row(
        "4",
        "Full Exploratory Web",
        "55.0%",
        "11 Files (±5%)",
        "Dense mesh including light associative fibers"
    )
    table.add_row(
        "5",
        "Custom Configuration",
        "Custom",
        "User Defined",
        "Specify manual center, step increment, and spread"
    )

    ui.console.print(table)

    preset_choice = Prompt.ask(
        "\n[info]Select preset ID[/info] [spacer](Press Enter for 1 - Complete 100-Level Spectrum)[/spacer]",
        console=ui.console,
        default="1"
    ).strip()

    if preset_choice == "2":
        center_pct = optimal_peak_pct
        step_val = 1.0
        spread_val = 5
        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    elif preset_choice == "3":
        center_pct = 80.0
        step_val = 1.0
        spread_val = 5
        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    elif preset_choice == "4":
        center_pct = 55.0
        step_val = 1.0
        spread_val = 5
        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    elif preset_choice == "5":
        center_prompt = Prompt.ask(
            f"\n[info]?[/info] [text]Enter center percentile[/text] ([primary]0-99%[/primary], default: [info]{optimal_peak_pct:.1f}[/info])",
            console=ui.console,
            default=f"{optimal_peak_pct:.1f}"
        )
        try:
            center_pct = float(center_prompt.strip())
        except Exception:
            center_pct = optimal_peak_pct

        step_prompt = Prompt.ask(
            "[info]?[/info] [text]Enter step increment in %[/text] ([primary]e.g. 1.0[/primary], default: [info]1.0[/info])",
            console=ui.console,
            default="1.0"
        )
        try:
            step_val = max(0.1, float(step_prompt.strip()))
        except Exception:
            step_val = 1.0

        spread_prompt = Prompt.ask(
            "[info]?[/info] [text]Enter steps on each side[/text] ([primary]default: 5 -> 11 files[/primary])",
            console=ui.console,
            default="5"
        )
        try:
            spread_val = max(1, int(spread_prompt.strip()))
        except Exception:
            spread_val = 5

        total_files_count = 2 * spread_val + 1
        pct_spectrum = []
        for offset in range(-spread_val, spread_val + 1):
            target_p = round(center_pct + offset * step_val, 1)
            target_p = max(0.0, min(99.9, target_p))
            pct_spectrum.append((offset, target_p))
    else:
        # Default: 1 - Complete 100-Level Spectrum (0% to 99%)
        center_pct = optimal_peak_pct
        step_val = 1.0
        total_files_count = 100
        pct_spectrum = [(p - int(round(optimal_peak_pct)), float(p)) for p in range(100)]

    ui.console.print()
    ui.print_step(
        f"Compiling [info]{total_files_count}[/info]-point spectrum centered at [info]{center_pct:.1f}%[/info] "
        f"(range: [primary]{pct_spectrum[0][1]:.1f}%[/primary] to [primary]{pct_spectrum[-1][1]:.1f}%[/primary], step: [info]{step_val:.1f}%[/info])."
    )

    # 5. Build and Export Spectrum of Graphs with Persistence Scoring
    os.makedirs(OUTPUT_CONNECTOME_DIR, exist_ok=True)
    os.makedirs(OUTPUT_VARIANTS_DIR, exist_ok=True)

    manifest_variants = []
    num_nodes = len(nodes)
    possible_edges = num_nodes * (num_nodes - 1) // 2
    sorted_weights = sorted(non_zero_weights)

    with ui.get_progress() as progress:
        task = progress.add_task(f"Generating {total_files_count}-file connectome spectrum...", total=len(pct_spectrum))
        
        for offset, p_val in pct_spectrum:
            cutoff = compute_percentile(non_zero_weights, p_val)
            edges = []
            adj = [[] for _ in range(num_nodes)]
            sc_fc_count = 0

            for r in range(num_nodes):
                for c in range(r + 1, num_nodes):
                    sc_val = float(sc_matrix[r][c])
                    fc_val = float(fc_matrix[r][c])

                    if sc_val >= cutoff:
                        adj[r].append(c)
                        adj[c].append(r)
                        src_id = nodes[r]["id"]
                        tgt_id = nodes[c]["id"]
                        edge_id = f"e_{nodes[r]['enigma_id']}_{nodes[c]['enigma_id']}"
                        is_joint = abs(fc_val) > 0.1
                        if is_joint:
                            sc_fc_count += 1

                        # Persistence Rank: percentage of 100 filtration slices this edge survives
                        idx = bisect.bisect_right(sorted_weights, sc_val)
                        rank_pct = (idx / len(sorted_weights)) * 100.0
                        persistence = max(1, min(100, int(math.ceil(rank_pct))))

                        edges.append({
                            "id": edge_id,
                            "source": src_id,
                            "target": tgt_id,
                            "structural_weight": round(sc_val, 4),
                            "functional_weight": round(fc_val, 4),
                            "persistence": persistence,
                            "type": "structural_and_functional" if is_joint else "structural"
                        })

            is_connected = (count_connected_components(adj, num_nodes) == 1)
            is_optimal = (int(round(p_val)) == int(round(optimal_peak_pct))) if len(pct_spectrum) == 100 else (offset == 0)

            # Format filename
            p_str = f"{p_val:.1f}".replace(".", "_") if not p_val.is_integer() else f"{int(p_val)}"
            variant_rel_path = f"variants/connectome_p{p_str}.json"
            variant_abs_path = os.path.join(OUTPUT_VARIANTS_DIR, f"connectome_p{p_str}.json")

            payload = {
                "metadata": {
                    "title": "3DNS Human Connectome Graph",
                    "source": "ENIGMA Toolbox (Human Connectome Project Normative Connectome)",
                    "parcellation": "Desikan-Killiany (68 cortex) + Subcortical (14 nuclei)",
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "percentile": p_val,
                    "cutoff_weight": round(cutoff, 4),
                    "optimal_percentile": optimal_peak_pct,
                    "percolation_percentile": percolation_pct,
                    "persistence_metric": "survival_count_0_to_100",
                    "node_count": num_nodes,
                    "edge_count": len(edges),
                    "density": round(len(edges) / possible_edges, 4) if possible_edges else 0,
                    "is_connected": is_connected,
                    "is_optimal": is_optimal,
                    "matched_3d_meshes": matched_3d_count
                },
                "nodes": nodes,
                "edges": edges
            }

            # Write variant file
            with open(variant_abs_path, "w", encoding="utf-8") as f:
                json.dump(payload, f, indent=2)

            # If optimal center, also write main connectome_graph.json
            if is_optimal:
                with open(OUTPUT_JSON_PATH, "w", encoding="utf-8") as f:
                    json.dump(payload, f, indent=2)

            manifest_variants.append({
                "offset": offset,
                "percentile": p_val,
                "cutoff_weight": round(cutoff, 4),
                "edge_count": len(edges),
                "density_pct": round((len(edges) / possible_edges) * 100, 1) if possible_edges else 0,
                "is_connected": is_connected,
                "is_optimal": is_optimal,
                "file": "connectome_graph.json" if is_optimal else variant_rel_path
            })

            progress.advance(task)

    # 6. Export Catalog Manifest
    manifest_payload = {
        "title": "3DNS Connectome Spectrum Catalog",
        "parcellation": "Desikan-Killiany (68 cortex) + Subcortical (14 nuclei)",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "node_count": num_nodes,
        "matched_3d_meshes": matched_3d_count,
        "center_percentile": center_pct,
        "optimal_percentile": optimal_peak_pct,
        "percolation_percentile": percolation_pct,
        "persistence_metric": "survival_count_0_to_100",
        "step_size": step_val,
        "total_variants": len(manifest_variants),
        "default_file": "connectome_graph.json",
        "variants": manifest_variants
    }

    with open(OUTPUT_MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest_payload, f, indent=2)

    # 7. Stylized Cyberpunk Spectrum Report Table
    ui.console.print()
    if len(manifest_variants) > 15:
        milestone_pcts = {0, 10, 25, 50, int(round(optimal_peak_pct)), int(round(percolation_pct)), 80, 90, 95, 99}
        items_to_render = []
        seen_p = set()
        for item in manifest_variants:
            p_int = int(round(item["percentile"]))
            if (p_int in milestone_pcts or item["is_optimal"]) and p_int not in seen_p:
                seen_p.add(p_int)
                items_to_render.append(item)
        items_to_render.sort(key=lambda x: x["percentile"])
        ui.print_step(f"Connectome Spectrum Report (Displaying {len(items_to_render)}/{len(manifest_variants)} Key Topological Milestones):")
    else:
        ui.print_step("Connectome Multi-Density Spectrum Report:")
        items_to_render = manifest_variants

    table = Table(show_header=True, header_style="info", border_style="grid")
    table.add_column("Milestone / Step", style="text", justify="center", width=18)
    table.add_column("Percentile", justify="right", style="text", width=12)
    table.add_column("Cutoff", justify="right", style="text", width=10)
    table.add_column("Edges", justify="right", style="primary", width=10)
    table.add_column("Density", justify="right", style="text", width=10)
    table.add_column("Network Topology", justify="center", width=18)
    table.add_column("Export Target", style="spacer", width=30)

    for item in items_to_render:
        is_opt = item["is_optimal"]
        is_perc = (int(round(item["percentile"])) == int(round(percolation_pct)))
        if is_opt:
            step_label = "[bold bright_yellow]Optimal Peak[/]"
        elif is_perc:
            step_label = "[bold #00FFFF]Bottleneck[/]"
        elif item["percentile"] == 0:
            step_label = "[text]Full Web[/]"
        elif item["percentile"] == 99:
            step_label = "[primary]Core Trunk[/]"
        else:
            step_label = f"P{int(round(item['percentile']))}" if len(manifest_variants) == 100 else (f"+{item['offset']}" if item['offset'] > 0 else f"{item['offset']}")
            
        topo_label = "[#00FFFF]✓ CONNECTED[/]" if item["is_connected"] else "[bold bright_red]✖ FRAGMENTED[/]"
        pct_styled = f"[bold bright_yellow]{item['percentile']:.1f}%[/]" if is_opt else f"{item['percentile']:.1f}%"
        edge_styled = f"[bold bright_yellow]{item['edge_count']}[/]" if is_opt else str(item["edge_count"])
        
        table.add_row(
            step_label,
            pct_styled,
            f"{item['cutoff_weight']:.2f}",
            edge_styled,
            f"{item['density_pct']:.1f}%",
            topo_label,
            item["file"]
        )

    ui.console.print(table)
    ui.print_divider()
    ui.print_step(f"Default optimal graph exported to: [info]{OUTPUT_JSON_PATH}[/info]")
    ui.print_step(f"Catalog manifest exported to: [info]{OUTPUT_MANIFEST_PATH}[/info]")
    ui.print_step(f"Exported [info]{len(manifest_variants)}[/info] variant graphs into: [info]{OUTPUT_VARIANTS_DIR}[/info]")

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        ui.console.print()
        ui.print_info("Execution interrupted by user.")
        sys.exit(0)
    except Exception as e:
        ui.print_fatal("Connectome compilation failed:", str(e))
        sys.exit(1)
