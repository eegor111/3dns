"""
Download the FIPAT terminology sources (TA2 v2.07 and TNA five chapters) into a local cache
and verify each file against its recorded SHA-256 fingerprint.

Why:
    The FIPAT publications (Terminologia Anatomica 2nd ed. and Terminologia Neuroanatomica) are
    published under CC BY-ND 4.0. Caching the exact raw files outside the repository with pinned
    SHA-256 fingerprints makes every build reproducible without redistributing raw upstream bundles
    or hitting FIPAT/IFAA servers on repeat runs.

How:
    - TA2 (v2.07) comes from the TA2Viewer bundle at ta2viewer.openanatomy.org (Open Anatomy
      Project / IFAA), which embeds the official terms and notes JSON.
    - TNA comes from IFAA's live partonomy tables at ifaa.unifr.ch (CNS, PNS, Sensory organs in
      both plain-text and HTML; Cerebrospinal arteries and veins in HTML).
    - Any cached file whose SHA-256 matches is kept immediately with zero network requests.
    - A fingerprint mismatch stops the run rather than silently building from changed upstream data.

Sources:
    - TA2 v2.07: https://ta2viewer.openanatomy.org/static/js/main.0f36751c.chunk.js
    - TNA (live P1F/P2F tables, retrieved 2026-11-18):
      https://ifaa.unifr.ch/Public/TNAEntryPage/auto/part/LAEN/

Outputs: .temp/source_cache/fipat/2026-11-18/ (9 pinned raw files)

Usage: python bundles/fipat/scripts/fetch.py
"""
import hashlib
import os
import sys
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(HERE, "..", "..", ".."))

VERSION = "2026-11-18"
CACHE_DIR = os.path.join(ROOT_DIR, ".temp", "source_cache", "fipat", VERSION)

TA2_URL = "https://ta2viewer.openanatomy.org/static/js/main.0f36751c.chunk.js"
TNA_BASE = "https://ifaa.unifr.ch/Public/TNAEntryPage/auto/part/LAEN/"

FILES = {
    # local file name: (source URL, expected SHA-256)
    "ta2viewer_main.js": (
        TA2_URL,
        "978835a2f698efc11653a2d20f10c934ca73bf938abba69913e7785e488b52c7",
    ),
    "TAH5068 P1F EN.txt": (
        TNA_BASE + urllib.parse.quote("TAH5068 P1F EN.txt"),
        "2feb036e2034d07327a6a20d00ab418d071872cc1699cce44a52f9e081cf2fc3",
    ),
    "TAH5068 P1F EN.htm": (
        TNA_BASE + urllib.parse.quote("TAH5068 P1F EN.htm"),
        "bb734cdc43af8156d56e8136df26f4b318a3b06baa8d1b8c3d69778869d6bef1",
    ),
    "TAH6322 P1F EN.txt": (
        TNA_BASE + urllib.parse.quote("TAH6322 P1F EN.txt"),
        "3a1541e3c8d6e2e2dc92fbcbacb94ab06a1954965b582fa8b9e964982eb94d49",
    ),
    "TAH6322 P1F EN.htm": (
        TNA_BASE + urllib.parse.quote("TAH6322 P1F EN.htm"),
        "f357ffd923766ca643bce245cb1e7210afd3db3b26aeac800d5733fd5a3e2f5f",
    ),
    "TAH31761 P1F EN.txt": (
        TNA_BASE + urllib.parse.quote("TAH31761 P1F EN.txt"),
        "6a909f503bcb4dd019c5bdc58b784e44c6563e2f9d512ddd8baaa492e174471c",
    ),
    "TAH31761 P1F EN.htm": (
        TNA_BASE + urllib.parse.quote("TAH31761 P1F EN.htm"),
        "385ab259859cf23b38d7a911c97cc655e5113202e5d8566928e0c3dd1328e67a",
    ),
    "TAH10381 P2F EN.htm": (
        TNA_BASE + urllib.parse.quote("TAH10381 P2F EN.htm"),
        "6775c562676c308b2c17630334f812bc8630c8b077c1d3decd4a9afa7290a6f1",
    ),
    "TAH10382 P2F EN.htm": (
        TNA_BASE + urllib.parse.quote("TAH10382 P2F EN.htm"),
        "ffee8cf51f0616a6d0233d52de0e521f3930af0cc7467a3ddefa38106a422724",
    ),
}

STEP = {
    "name": "fipat-fetch",
    "requires": [],
    "sources": {
        "ta2_v207": TA2_URL,
        "tna_ifaa": TNA_BASE,
    },
    "outputs": {name: os.path.join(CACHE_DIR, name) for name in FILES},
}


def sha256(data):
    """SHA-256 fingerprint of raw bytes, as hex."""
    return hashlib.sha256(data).hexdigest()


def fetch_one(name, url, expected):
    """Keep the cached file if its SHA-256 matches; otherwise download and verify it."""
    target = os.path.join(CACHE_DIR, name)
    if os.path.exists(target):
        with open(target, "rb") as f:
            if sha256(f.read()) == expected:
                return "kept"
    request = urllib.request.Request(url, headers={"User-Agent": "3DNS-data-pipeline"})
    with urllib.request.urlopen(request, timeout=60) as resp:
        data = resp.read()
    got = sha256(data)
    if got != expected:
        raise SystemExit(
            f"Fingerprint mismatch for {name}: expected {expected}, got {got}. "
            "Upstream file changed or download broke."
        )
    os.makedirs(CACHE_DIR, exist_ok=True)
    with open(target, "wb") as f:
        f.write(data)
    return "downloaded"


def main():
    """Verify (or download) all 9 pinned FIPAT source files."""
    for name, (url, expected) in FILES.items():
        status = fetch_one(name, url, expected)
        print(f"{status:10s} {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
