"""
Download the Yeo bundle's four source files from the ENIGMA Toolbox repository, at a pinned commit,
and check each against its recorded SHA-256. Writes bundles/yeo/sources/.

Why:
    Replicable inputs: the same commit gives the same bytes, and the checksums prove it. The files
    are small and their licences allow redistribution (ENIGMA Toolbox: BSD 3-Clause; Schaefer 2018
    parcellation: MIT), so the pinned copies are kept in the bundle too.

How:
    - Files come from raw.githubusercontent.com/MICA-MNI/ENIGMA/<COMMIT>/... (never "master").
    - A file already present with the right checksum is not downloaded again.
    - A checksum mismatch stops the run: the upstream file changed, or the download is broken.
      To move to a newer commit, change COMMIT and the checksums together, on purpose.

Sources:
    - github.com/MICA-MNI/ENIGMA, commit b08974b55243060cbc1fad12c87048037446e8f7 (2026-01-15)

Outputs: bundles/yeo/sources/{aparc_fsa5.csv, schaefer_400_fsa5.csv, strucLabels_ctx.csv,
         strucLabels_ctx_schaefer_400.csv, LICENSE-ENIGMA-Toolbox}

Usage: python bundles/yeo/scripts/fetch.py
"""
import hashlib
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE = os.path.abspath(os.path.join(HERE, ".."))

COMMIT = "b08974b55243060cbc1fad12c87048037446e8f7"
BASE = f"https://raw.githubusercontent.com/MICA-MNI/ENIGMA/{COMMIT}/"
DATA = "enigmatoolbox/datasets/"
FILES = {
    # path in the repository: (local file name, SHA-256 of the file at COMMIT)
    DATA + "parcellations/aparc_fsa5.csv":
        ("aparc_fsa5.csv", "be8984177d648bf79935a898352d7069a41222e6eea6736f094236bf2cb9c365"),
    DATA + "parcellations/schaefer_400_fsa5.csv":
        ("schaefer_400_fsa5.csv", "2b6f272fac9a5a35c79f1f7ae9b3dfe5f759bab2742eeb97017fc23fe712da33"),
    DATA + "matrices/hcp_connectivity/strucLabels_ctx.csv":
        ("strucLabels_ctx.csv", "47a5301cb4f956782fa99c6c0b110fc4717c4bb626a65a4d04890ed72a745a35"),
    DATA + "matrices/hcp_connectivity/strucLabels_ctx_schaefer_400.csv":
        ("strucLabels_ctx_schaefer_400.csv", "e110788738d34831958abf33ded83d06c2c46de18d5419d85f3bc0e9a3475c07"),
    # BSD 3-Clause: the notice must travel with redistributed files
    "LICENSE":
        ("LICENSE-ENIGMA-Toolbox", "aecec6f9b8e75153c441e8332d349407df4082aaf367775df49553cb07f424fe"),
}

STEP = {
    "name": "yeo-fetch",
    "requires": [],
    "sources": {"enigma_toolbox": f"https://github.com/MICA-MNI/ENIGMA/tree/{COMMIT}"},
    "outputs": {name: os.path.join(BUNDLE, "sources", name) for name, _ in FILES.values()},
}


def sha256(data):
    """SHA-256 of bytes, as hex."""
    return hashlib.sha256(data).hexdigest()


def fetch(repo_path, name, expected):
    """One file: reuse the local copy if its checksum matches, else download and check."""
    target = os.path.join(BUNDLE, "sources", name)
    if os.path.exists(target):
        with open(target, "rb") as f:
            if sha256(f.read()) == expected:
                return "kept"
    request = urllib.request.Request(BASE + repo_path, headers={"User-Agent": "3DNS-data-pipeline"})
    with urllib.request.urlopen(request, timeout=60) as resp:
        data = resp.read()
    if sha256(data) != expected:
        raise SystemExit(f"Checksum mismatch for {repo_path}: upstream changed or download broken.")
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "wb") as f:
        f.write(data)
    return "downloaded"


def main():
    """Fetch (or keep) every pinned file and say which."""
    for repo_path, (name, expected) in FILES.items():
        print(f"{fetch(repo_path, name, expected):10s} {name}")


if __name__ == "__main__":
    sys.exit(main())
