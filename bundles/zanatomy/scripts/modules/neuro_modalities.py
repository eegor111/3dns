"""
Neuro Modalities Engine: Terminologia Anatomica & Functional Classification
Classifies peripheral and cranial nerves into:
- 'motor'   : Efferent somatomotor / visceromotor (CNS -> Periphery)
- 'sensory' : Afferent somatosensory / viscerosensory (Periphery -> CNS)
- 'mixed'   : Both efferent and afferent fibers running in shared fascicles
"""

import re

# Explicit canonical overrides for high-profile nerves
CANONICAL_OVERRIDES = {
    # Pure Cranial Sensory
    "olfactory nerve (i)": "sensory",
    "optic nerve (ii)": "sensory",
    "vestibulocochlear nerve (viii)": "sensory",
    "cochlear nerve": "sensory",
    "vestibular nerve": "sensory",
    "ophthalmic nerve": "sensory",
    "maxillary nerve": "sensory",
    
    # Pure Cranial Motor
    "oculomotor nerve (iii)": "motor",
    "trochlear nerve (iv)": "motor",
    "abducent nerve (vi)": "motor",
    "accessory nerve (xi)": "motor",
    "hypoglossal nerve (xii)": "motor",
    
    # Mixed Cranial
    "trigeminal nerve (v)": "mixed",
    "mandibular nerve": "mixed",
    "facial nerve (vii)": "mixed",
    "glossopharyngeal nerve (ix)": "mixed",
    "vagus nerve (x)": "mixed",
    
    # Spinal Roots
    "anterior root of spinal nerve": "motor",
    "ventral root of spinal nerve": "motor",
    "posterior root of spinal nerve": "sensory",
    "dorsal root of spinal nerve": "sensory",
    "posterior horn of spinal cord": "sensory",
    "anterior horn of spinal cord": "motor",
    
    # Pure Peripheral Motor Branches
    "deep branch of radial nerve": "motor",
    "posterior interosseous nerve": "motor",
    "anterior interosseous nerve": "motor",
    "nerve to mylohyoid": "motor",
    "lateral pectoral nerve": "motor",
    "medial pectoral nerve": "motor",
    "subscapular nerve": "motor",
    "thoracodorsal nerve": "motor",
    "long thoracic nerve": "motor",
    "dorsal scapular nerve": "motor",
    "suprascapular nerve": "motor",
    "superior gluteal nerve": "motor",
    "inferior gluteal nerve": "motor",
    "nerve to piriformis": "motor",
    "nerve to obturator internus": "motor",
    "nerve to quadratus femoris": "motor",
    
    # Pure Cutaneous Sensory Branches
    "sural nerve": "sensory",
    "saphenous nerve": "sensory",
    "lateral cutaneous nerve of forearm": "sensory",
    "medial cutaneous nerve of forearm": "sensory",
    "posterior cutaneous nerve of forearm": "sensory",
    "lateral cutaneous nerve of thigh": "sensory",
    "posterior cutaneous nerve of thigh": "sensory",
    "superficial fibular nerve": "sensory",
    "superficial peroneal nerve": "sensory",
    "medial plantar nerve": "mixed", # Motor to intrinsic foot muscles + sensory
    "lateral plantar nerve": "mixed",
    "ilio-inguinal nerve": "sensory",
    "iliohypogastric nerve": "mixed",
    "genitofemoral nerve": "mixed",
    "auriculotemporal nerve": "sensory",
    "mental nerve": "sensory",
    "buccal nerve": "sensory",
    "infra-orbital nerve": "sensory",
}

# Regex patterns for sensory indicators
SENSORY_PATTERNS = [
    r"cutaneous",
    r"sensory",
    r"sural",
    r"saphenous",
    r"posterior root",
    r"dorsal root",
    r"cochlear",
    r"vestibular",
    r"optic",
    r"olfactory",
    r"ophthalmic",
    r"dorsal digital",
    r"palmar digital",
    r"plantar digital",
    r"mental nerve",
    r"infra-orbital",
    r"auricular"
]

# Regex patterns for motor indicators
MOTOR_PATTERNS = [
    r"anterior root",
    r"ventral root",
    r"oculomotor",
    r"trochlear",
    r"abducen",
    r"accessory nerve",
    r"hypoglossal",
    r"nerve to [a-z]+ muscle",
    r"deep branch of radial",
    r"posterior interosseous",
    r"anterior interosseous",
    r"pectoral nerve",
    r"subscapular",
    r"thoracodorsal",
    r"long thoracic",
    r"dorsal scapular",
    r"gluteal nerve",
    r"muscular branch"
]

# Regex patterns for major mixed nerve trunks
MIXED_PATTERNS = [
    r"sciatic",
    r"median nerve",
    r"ulnar nerve",
    r"radial nerve",
    r"femoral nerve",
    r"tibial nerve",
    r"fibular nerve",
    r"peroneal nerve",
    r"obturator nerve",
    r"brachial plexus",
    r"lumbosacral plexus",
    r"intercostal",
    r"pudendal",
    r"trigeminal",
    r"vagus",
    r"facial nerve",
    r"glossopharyngeal",
    r"spinal nerve"
]

def classify_nerve_modality(name: str, id_str: str = "") -> str:
    """
    Returns 'motor', 'sensory', or 'mixed'.
    """
    clean_name = name.lower().replace(".l", "").replace(".r", "").strip()
    clean_id = id_str.lower().replace(".l", "").replace(".r", "").strip()

    # 1. Check direct override dictionary
    for k, v in CANONICAL_OVERRIDES.items():
        if k in clean_name or k in clean_id:
            return v

    # 2. Check for explicit sensory keywords
    for pat in SENSORY_PATTERNS:
        if re.search(pat, clean_name) or re.search(pat, clean_id):
            return "sensory"

    # 3. Check for explicit motor keywords
    for pat in MOTOR_PATTERNS:
        if re.search(pat, clean_name) or re.search(pat, clean_id):
            return "motor"

    # 4. Check for mixed main trunks
    for pat in MIXED_PATTERNS:
        if re.search(pat, clean_name) or re.search(pat, clean_id):
            return "mixed"

    # Default fallback for somatic peripheral nerves: mixed
    return "mixed"

def get_modality_metadata(modality: str):
    """
    Returns visual presentation attributes for a modality:
    - color: Hex string
    - default_direction: 'efferent' | 'afferent' | 'bidirectional'
    - badge_label: Short UI display string
    """
    if modality == "motor":
        return {
            "color": "#FFD700",       # Cyber Gold
            "direction": "efferent",
            "badge": "MOTOR"
        }
    elif modality == "sensory":
        return {
            "color": "#00FFFF",       # Electric Cyan
            "direction": "afferent",
            "badge": "SENSORY"
        }
    else: # mixed
        return {
            "color": "#39FF14",       # Matrix Neon Green
            "direction": "bidirectional",
            "badge": "MIXED"
        }

def get_neurochemistry(modality: str, category: str, name: str):
    """
    Returns verified academic neurochemical metadata:
    - primary_transmitter: Transmitter molecule name
    - target_receptor: Primary effector receptor subtype
    - effector_action: Physiological mechanism / response
    - synaptic_target: Anatomical synapse site
    - citation: Classical textbook / peer-reviewed literature reference
    """
    n_lower = name.lower()

    if category == "visceral_autonomic":
        if any(k in n_lower for k in ["vagus", "cardiac", "parasympathetic", "splanchnic"]):
            return {
                "primary_transmitter": "Acetylcholine (ACh)",
                "target_receptor": "Muscarinic M2 (cardiac) / M3 (visceral smooth muscle)",
                "effector_action": "Negative chronotropy (heart rate reduction), bronchial constriction, and gastrointestinal motility stimulation.",
                "synaptic_target": "Cardiac Sinoatrial Node & Enteric Ganglionic Plexus",
                "system_type": "parasympathetic",
                "citation": "Langley, J.N. (1921); Kandel et al., Principles of Neural Science, 5th Ed., Ch. 47"
            }
        else:
            return {
                "primary_transmitter": "Norepinephrine (NE) [postganglionic] / ACh [preganglionic]",
                "target_receptor": "Adrenergic β1 (myocardium) / α1 (visceral vasculature)",
                "effector_action": "Positive chronotropy/inotropy (cardiac acceleration), bronchodilation, and splanchnic vasoconstriction.",
                "synaptic_target": "Sinoatrial Node & Vascular Smooth Muscle Endothelium",
                "system_type": "sympathetic",
                "citation": "Cannon, W.B. (1915); Kandel et al., Principles of Neural Science, 5th Ed., Ch. 47"
            }

    if modality == "motor":
        return {
            "primary_transmitter": "Acetylcholine (ACh)",
            "target_receptor": "Nicotinic acetylcholine receptor (N_M subtype)",
            "effector_action": "Depolarization of motor endplate via Na+/Ca2+ influx, evoking muscle action potential and contraction.",
            "synaptic_target": "Neuromuscular Junction (Motor Endplate)",
            "system_type": "somatic_motor",
            "citation": "Kandel et al., Principles of Neural Science, 5th Ed., Ch. 12: Transmitter Release"
        }

    elif modality == "sensory":
        if "optic" in n_lower:
            return {
                "primary_transmitter": "L-Glutamate",
                "target_receptor": "AMPA, Kainate & mGluR6 photoreceptor synapses",
                "effector_action": "Phototransduction cascade transmission to lateral geniculate nucleus (LGN).",
                "synaptic_target": "Thalamic Lateral Geniculate Nucleus & Superior Colliculus",
                "system_type": "special_sensory",
                "citation": "Kandel et al., Principles of Neural Science, 5th Ed., Ch. 26"
            }
        elif any(k in n_lower for k in ["cochlear", "vestibular", "vestibulocochlear"]):
            return {
                "primary_transmitter": "L-Glutamate",
                "target_receptor": "AMPA & NMDA spiral ganglion synapses",
                "effector_action": "Tonotopic and vestibular equilibrium signal transduction to brainstem nuclei.",
                "synaptic_target": "Brainstem Cochlear & Vestibular Nuclei Complex",
                "system_type": "special_sensory",
                "citation": "Kandel et al., Principles of Neural Science, 5th Ed., Ch. 30-31"
            }
        else:
            return {
                "primary_transmitter": "L-Glutamate + Substance P / CGRP",
                "target_receptor": "AMPA, NMDA & Neurokinin-1 (NK_1) receptors",
                "effector_action": "Excitatory ascending afferent signaling of exteroceptive, proprioceptive, or nociceptive stimuli.",
                "synaptic_target": "Spinal Cord Dorsal Horn (Rexed Laminae I-V) & Thalamic VPL Nucleus",
                "system_type": "somatic_sensory",
                "citation": "Kandel et al., Principles of Neural Science, 5th Ed., Ch. 22-24"
            }

    else: # mixed
        return {
            "primary_transmitter": "Acetylcholine (somatomotor) & L-Glutamate (somatosensory)",
            "target_receptor": "Nicotinic N_M (motor) / AMPA & NMDA (sensory)",
            "effector_action": "Compound bidirectional sensorimotor signaling carrying voluntary motor efferents and somatic sensory afferents.",
            "synaptic_target": "Periphery: Neuromuscular Junction; Central: Dorsal Horn",
            "system_type": "somatic_mixed",
            "citation": "Standring, S. (2020), Gray's Anatomy, 42nd Ed., Section 7: Nervous System"
        }
