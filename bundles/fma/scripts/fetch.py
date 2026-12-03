"""
Download the Foundational Model of Anatomy (FMA v5.1.0) release archive into a local cache,
verify its SHA-256 fingerprint, and copy its CC BY 4.0 licence notice into the bundle.

Why:
    The raw FMA release archive (`fma.zip`, ~11 MB compressed / ~235 MB uncompressed OWL) is
    cached outside the repository under `.temp/source_cache/` with a pinned SHA-256 fingerprint so
    builds are reproducible without committing a 200 MB ontology file.

How:
    - Downloads `fma.zip` from the University of Washington Structural Informatics Group release
      directory (`release/5.1.0/fma.zip`).
    - Reuses the cached zip immediately with zero network requests when its SHA-256 matches.
    - Stops with an error on any SHA-256 mismatch rather than building from altered upstream bytes.
    - Extracts the verbatim `LICENSE` file from `fma.zip` into `bundles/fma/sources/LICENSE-FMA`.

Sources:
    - http://sig.biostr.washington.edu/share/downloads/fma/release/5.1.0/fma.zip
      (mirrors UW-SIG `uw-sig/FMA` tag `5.1.0`, commit `c6f70808ba2859b88cb0b8362c34fa9017c6f96a`, CC BY 4.0)

Outputs:
    - .temp/source_cache/fma/5.1.0/fma.zip
    - bundles/fma/sources/LICENSE-FMA

Usage: python bundles/fma/scripts/fetch.py
"""
import hashlib
import os
import sys
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))

VERSION = "5.1.0"
URL = "http://sig.biostr.washington.edu/share/downloads/fma/release/5.1.0/fma.zip"
EXPECTED_SHA256 = "80fd652c33850c7f52448e12793347544d32fa4f820facca3b39a67c7f99cf1a"

CACHE_DIR = os.path.join(ROOT_DIR, ".temp", "source_cache", "fma", VERSION)
ZIP_PATH = os.path.join(CACHE_DIR, "fma.zip")
LICENSE_OUT_PATH = os.path.join(BUNDLE_DIR, "sources", "LICENSE-FMA")

STEP = {
    "name": "fma-fetch",
    "requires": [],
    "sources": {
        "fma_release": URL,
    },
    "outputs": {
        "fma_zip": ZIP_PATH,
        "license": LICENSE_OUT_PATH,
    },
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


def fetch_zip():
    """Keep the cached FMA archive if its SHA-256 matches; otherwise download and verify it."""
    if os.path.exists(ZIP_PATH) and sha256_file(ZIP_PATH) == EXPECTED_SHA256:
        return "kept"

    os.makedirs(CACHE_DIR, exist_ok=True)
    part_path = ZIP_PATH + ".part"
    request = urllib.request.Request(URL, headers={"User-Agent": "3DNS-data-pipeline"})
    h = hashlib.sha256()
    with urllib.request.urlopen(request, timeout=120) as resp, open(part_path, "wb") as f:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
            h.update(chunk)

    got = h.hexdigest()
    if got != EXPECTED_SHA256:
        os.remove(part_path)
        raise SystemExit(
            f"Fingerprint mismatch for fma.zip: expected {EXPECTED_SHA256}, got {got}. "
            "Upstream file changed or download broke."
        )
    os.replace(part_path, ZIP_PATH)
    return "downloaded"


def extract_license():
    """Copy the verbatim LICENSE notice from the cached FMA zip into bundles/fma/sources/."""
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        license_bytes = zf.read("LICENSE")
    if os.path.exists(LICENSE_OUT_PATH):
        with open(LICENSE_OUT_PATH, "rb") as f:
            if f.read() == license_bytes:
                return "kept"
    os.makedirs(os.path.dirname(LICENSE_OUT_PATH), exist_ok=True)
    with open(LICENSE_OUT_PATH, "wb") as f:
        f.write(license_bytes)
    return "extracted"


def main():
    """Verify (or download) the pinned FMA release zip and extract its licence notice."""
    zip_status = fetch_zip()
    lic_status = extract_license()
    print(f"{zip_status:10s} fma.zip ({VERSION})")
    print(f"{lic_status:10s} LICENSE-FMA")
    return 0


if __name__ == "__main__":
    sys.exit(main())
