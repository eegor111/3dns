"""
Download the SCKAN release zip at a pinned version, check its fingerprint, and keep only the two
text files the build needs.

Why:
    SCKAN (NIH SPARC's map of autonomic neuron populations) is released as git tags of
    SciCrunch/NIF-Ontology plus release assets. The 151 MB release zip holds plain Turtle files next to
    a large graph-database journal we don't need. Two files are enough: `npo-merged.ttl` (neuron
    populations, their routes, phenotypes and papers, plus most place names) and
    `sparc-community-terms.ttl` (names and UBERON links for SPARC's own InterLex place terms).
    Pinning the tag and SHA-256 fingerprints means the same version always gives the same bytes.

How:
    - Downloads the release zip once into the local cache (never committed), checks its SHA-256.
    - Extracts the two Turtle files next to it and checks their SHA-256 too.
    - Downloads the repository LICENSE at the same tag into bundles/sckan/sources/.
    - A cached file with the right fingerprint is kept; a mismatch stops the run. Moving to a newer
      release means changing TAG, ZIP_NAME and the fingerprints together, on purpose.

Sources:
    - github.com/SciCrunch/NIF-Ontology, release tag sckan-2026-11-11 (CC BY 4.0)

Outputs:
    - .temp/source_cache/sckan/<TAG>/npo-merged.ttl
    - .temp/source_cache/sckan/<TAG>/sparc-community-terms.ttl
    - bundles/sckan/sources/LICENSE-NIF-Ontology

Usage: python bundles/sckan/scripts/fetch.py
"""
import hashlib
import os
import sys
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))

TAG = "sckan-2026-11-11"
VERSION = "2026-11-11"
ZIP_NAME = "release-2026-11-11T213439Z-sckan.zip"
ZIP_URL = f"https://github.com/SciCrunch/NIF-Ontology/releases/download/{TAG}/{ZIP_NAME}"
ZIP_SHA = "20d0e94551c4646622a89fcd9f5bb1d9d85aae3f0d6870fcf6c673787dc71390"
LICENSE_URL = f"https://raw.githubusercontent.com/SciCrunch/NIF-Ontology/{TAG}/LICENSE"
LICENSE_SHA = "7e7170e3cebf88a9f60c7b8421418323c09304da1af4d5e90f4da1dc1c8a2661"

CACHE_DIR = os.path.join(ROOT_DIR, ".temp", "source_cache", "sckan", TAG)
ZIP_PATH = os.path.join(CACHE_DIR, ZIP_NAME)
NPO_PATH = os.path.join(CACHE_DIR, "npo-merged.ttl")
TERMS_PATH = os.path.join(CACHE_DIR, "sparc-community-terms.ttl")
LICENSE_OUT_PATH = os.path.join(BUNDLE_DIR, "sources", "LICENSE-NIF-Ontology")

EXTRACT = {
    # file name inside the zip's data/ folder: (local path, SHA-256)
    "npo-merged.ttl": (NPO_PATH, "ac00fa92012f6d7ddcf7c0160b57045b87edb932d40c620b1f3bb1b7aceadd57"),
    "sparc-community-terms.ttl": (TERMS_PATH, "e59233583866d668936a2fd8d4096498502187f153d5e8d03bf7ec8976da5e03"),
}

STEP = {
    "name": "sckan-fetch",
    "requires": [],
    "sources": {"sckan_release": f"https://github.com/SciCrunch/NIF-Ontology/releases/tag/{TAG}"},
    "outputs": {
        "npo-merged.ttl": NPO_PATH,
        "sparc-community-terms.ttl": TERMS_PATH,
        "LICENSE-NIF-Ontology": LICENSE_OUT_PATH,
    },
}


def sha256_file(path):
    """SHA-256 of a file on disk, read in chunks."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def is_good(path, expected):
    """True when the file exists and has the expected fingerprint."""
    return os.path.exists(path) and sha256_file(path) == expected


def download(url, target, expected):
    """Download url to target (streamed), then check its fingerprint."""
    os.makedirs(os.path.dirname(target), exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "3DNS-data-pipeline"})
    tmp = target + ".part"
    with urllib.request.urlopen(request, timeout=120) as resp, open(tmp, "wb") as f:
        for chunk in iter(lambda: resp.read(1024 * 1024), b""):
            f.write(chunk)
    if sha256_file(tmp) != expected:
        raise SystemExit(f"Fingerprint mismatch for {url}: upstream changed or download broken.")
    os.replace(tmp, target)


def main():
    """Fetch (or keep) every pinned file and say which."""
    if all(is_good(p, s) for p, s in EXTRACT.values()):
        print("kept       npo-merged.ttl, sparc-community-terms.ttl")
    else:
        if not is_good(ZIP_PATH, ZIP_SHA):
            print(f"downloading {ZIP_NAME} (~151 MB)")
            download(ZIP_URL, ZIP_PATH, ZIP_SHA)
        with zipfile.ZipFile(ZIP_PATH) as z:
            for name, (target, expected) in EXTRACT.items():
                member = next(m for m in z.namelist() if m.endswith("/data/" + name))
                with z.open(member) as src, open(target, "wb") as dst:
                    dst.write(src.read())
                if sha256_file(target) != expected:
                    raise SystemExit(f"Fingerprint mismatch for {name} inside {ZIP_NAME}.")
                print(f"extracted  {name}")
    if is_good(LICENSE_OUT_PATH, LICENSE_SHA):
        print("kept       LICENSE-NIF-Ontology")
    else:
        download(LICENSE_URL, LICENSE_OUT_PATH, LICENSE_SHA)
        print("downloaded LICENSE-NIF-Ontology")


if __name__ == "__main__":
    sys.exit(main())
