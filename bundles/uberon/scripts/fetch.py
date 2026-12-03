"""
Download the UBERON v2026-11-05 human anatomical subset (`human-view.obo`), cross-reference SSSOM
mapping table (`uberon.sssom.tsv`), and CC BY 3.0 licence notice into local storage with pinned
SHA-256 verification.

Why:
    UBERON's `human-view.obo` (~12.6 MB) and `uberon.sssom.tsv` (~3.9 MB) are cached outside the
    repository under `.temp/source_cache/` with pinned SHA-256 digests so builds are deterministic
    and never hit GitHub on repeat runs. The verbatim CC BY 3.0 licence travels in `sources/`.

How:
    - Downloads `human-view.obo` and `uberon.sssom.tsv` from the `obophenotype/uberon` `v2026-11-05`
      release into `.temp/source_cache/uberon/v2026-11-05/`.
    - Downloads `LICENSE` from tag `v2026-11-05` into `bundles/uberon/sources/LICENSE-UBERON`.
    - Skips network requests immediately when a local file matches its expected SHA-256; aborts on
      any checksum mismatch.

Sources:
    - https://github.com/obophenotype/uberon/releases/tag/v2026-11-05 (CC BY 3.0)

Outputs:
    - .temp/source_cache/uberon/v2026-11-05/human-view.obo
    - .temp/source_cache/uberon/v2026-11-05/uberon.sssom.tsv
    - bundles/uberon/sources/LICENSE-UBERON

Usage: python bundles/uberon/scripts/fetch.py
"""
import hashlib
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))

VERSION = "v2026-11-05"
CACHE_DIR = os.path.join(ROOT_DIR, ".temp", "source_cache", "uberon", VERSION)
OBO_PATH = os.path.join(CACHE_DIR, "human-view.obo")
SSSOM_PATH = os.path.join(CACHE_DIR, "uberon.sssom.tsv")
LICENSE_OUT_PATH = os.path.join(BUNDLE_DIR, "sources", "LICENSE-UBERON")

RELEASE_BASE = f"https://github.com/obophenotype/uberon/releases/download/{VERSION}/"
RAW_BASE = f"https://raw.githubusercontent.com/obophenotype/uberon/{VERSION}/"

FILES = {
    "human-view.obo": (
        RELEASE_BASE + "human-view.obo",
        OBO_PATH,
        "002450b72156f1bdaf16e12374c3693a55117124a72e7eda90a4e7b045d399fd",
    ),
    "uberon.sssom.tsv": (
        RELEASE_BASE + "uberon.sssom.tsv",
        SSSOM_PATH,
        "747b5ddf51b781053e202dc1209edc30c3ebbc068b1d2e9d422649b21b4c35b5",
    ),
    "LICENSE-UBERON": (
        RAW_BASE + "LICENSE",
        LICENSE_OUT_PATH,
        "e6bc9e9c474700b708f568bac9e5a8a9bcb2b1dad53442f5ba449fcb848b8e76",
    ),
}

STEP = {
    "name": "uberon-fetch",
    "requires": [],
    "sources": {
        "uberon_release": f"https://github.com/obophenotype/uberon/releases/tag/{VERSION}",
    },
    "outputs": {name: target for name, (_, target, _) in FILES.items()},
}


def sha256_file(path):
    """Compute the hex SHA-256 digest of a file on disk in streaming chunks."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def fetch_one(name, url, target, expected):
    """Keep the local file if its SHA-256 matches; otherwise download atomically and verify it."""
    if os.path.exists(target) and sha256_file(target) == expected:
        return "kept"

    os.makedirs(os.path.dirname(target), exist_ok=True)
    part_path = target + ".part"
    request = urllib.request.Request(url, headers={"User-Agent": "3DNS-data-pipeline"})
    h = hashlib.sha256()
    with urllib.request.urlopen(request, timeout=120) as resp, open(part_path, "wb") as f:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
            h.update(chunk)

    got = h.hexdigest()
    if got != expected:
        os.remove(part_path)
        raise SystemExit(
            f"Fingerprint mismatch for {name}: expected {expected}, got {got}. "
            "Upstream file changed or download broke."
        )
    os.replace(part_path, target)
    return "downloaded"


def main():
    """Verify (or download) all pinned UBERON source files."""
    for name, (url, target, expected) in FILES.items():
        status = fetch_one(name, url, target, expected)
        print(f"{status:10s} {name} ({VERSION})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
