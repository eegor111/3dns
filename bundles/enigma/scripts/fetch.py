"""
Download the ENIGMA bundle's source files (brain region names and the averaged connection matrices)
from the ENIGMA Toolbox repository, at a pinned version, and check each one's fingerprint.

Why:
    The same version always gives the same bytes, and the SHA-256 fingerprints prove it, so anyone
    can rebuild the brain graph exactly. The files go to a local cache, not into the repository:
    the matrices are derived from Human Connectome Project data, whose terms say derived data may
    only be passed on under the same terms. Keeping them out of the repo avoids redistributing them.

How:
    - Files come from raw.githubusercontent.com/MICA-MNI/ENIGMA/<COMMIT>/... (never "master").
    - A cached file with the right fingerprint is kept; otherwise it is downloaded and checked.
    - A fingerprint mismatch stops the run (the upstream file changed, or the download broke).
      Moving to a newer version means changing COMMIT and the fingerprints together, on purpose.

Sources:
    - github.com/MICA-MNI/ENIGMA, commit b08974b55243060cbc1fad12c87048037446e8f7 (2026-01-15),
      folder enigmatoolbox/datasets/matrices/hcp_connectivity/

Outputs: .temp/source_cache/enigma/<COMMIT>/ (the four CSV files and the toolbox's LICENSE)

Usage: python bundles/enigma/scripts/fetch.py
"""
import hashlib
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(HERE, "..", "..", ".."))

COMMIT = "b08974b55243060cbc1fad12c87048037446e8f7"
BASE = f"https://raw.githubusercontent.com/MICA-MNI/ENIGMA/{COMMIT}/"
CACHE_DIR = os.path.join(ROOT_DIR, ".temp", "source_cache", "enigma", COMMIT)
MATRICES = "enigmatoolbox/datasets/matrices/hcp_connectivity/"
FILES = {
    # path in the repository: (local file name, SHA-256 of the file at COMMIT)
    MATRICES + "strucLabels_ctx.csv":
        ("strucLabels_ctx.csv", "47a5301cb4f956782fa99c6c0b110fc4717c4bb626a65a4d04890ed72a745a35"),
    MATRICES + "strucLabels_sctx.csv":
        ("strucLabels_sctx.csv", "913290bc0e00e133c4c2b4f38a55e055636fcd1fd9d54a8ef07406b0efaa1bde"),
    MATRICES + "strucMatrix_with_sctx.csv":
        ("strucMatrix_with_sctx.csv", "ee3825eed9d83786fbfa4804c13c78ef4b94267ad48b517e2a732f2c05300634"),
    MATRICES + "funcMatrix_with_sctx.csv":
        ("funcMatrix_with_sctx.csv", "623b719ee4de65e2eed119e31ed400b4d21187978c5655a2d02ce21a72c75058"),
    "LICENSE":
        ("LICENSE-ENIGMA-Toolbox", "aecec6f9b8e75153c441e8332d349407df4082aaf367775df49553cb07f424fe"),
}

STEP = {
    "name": "enigma-fetch",
    "requires": [],
    "sources": {"enigma_toolbox": f"https://github.com/MICA-MNI/ENIGMA/tree/{COMMIT}"},
    "outputs": {name: os.path.join(CACHE_DIR, name) for name, _ in FILES.values()},
}


def sha256(data):
    """SHA-256 fingerprint of some bytes, as hex."""
    return hashlib.sha256(data).hexdigest()


def fetch(repo_path, name, expected):
    """One file: keep the cached copy if its fingerprint matches, else download and check it."""
    target = os.path.join(CACHE_DIR, name)
    if os.path.exists(target):
        with open(target, "rb") as f:
            if sha256(f.read()) == expected:
                return "kept"
    request = urllib.request.Request(BASE + repo_path, headers={"User-Agent": "3DNS-data-pipeline"})
    with urllib.request.urlopen(request, timeout=60) as resp:
        data = resp.read()
    if sha256(data) != expected:
        raise SystemExit(f"Fingerprint mismatch for {repo_path}: upstream changed or download broken.")
    os.makedirs(CACHE_DIR, exist_ok=True)
    with open(target, "wb") as f:
        f.write(data)
    return "downloaded"


def main():
    """Fetch (or keep) every pinned file and say which."""
    for repo_path, (name, expected) in FILES.items():
        print(f"{fetch(repo_path, name, expected):10s} {name}")


if __name__ == "__main__":
    sys.exit(main())
