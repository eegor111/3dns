"""
Polite, cached HTTP client for Wikidata / Wikipedia (Wikimedia API etiquette):
- descriptive User-Agent, requests in series (never parallel), a short pause between calls
- maxlag on action API calls; honours Retry-After on 429/503
- every response cached under .temp/source_cache, so re-runs make no network calls
"""
import os
import json
import time
import hashlib
import urllib.parse
import urllib.request
import urllib.error

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE_DIR = os.path.join(ROOT_DIR, ".temp", "source_cache")
USER_AGENT = "3DNS-data-pipeline/0.1 (https://github.com/eegor111/3dns; open-source anatomy atlas)"
PAUSE_S = 0.3
MAX_RETRIES = 5

WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"
WIKIDATA_API = "https://www.wikidata.org/w/api.php"
ENWIKI_API = "https://en.wikipedia.org/w/api.php"

_last_call = 0.0


def _cache_path(url, body):
    digest = hashlib.sha256((url + "\n" + (body or "")).encode("utf-8")).hexdigest()[:24]
    return os.path.join(CACHE_DIR, digest + ".json")


def fetch_json(url, params, post=False, use_cache=True):
    global _last_call
    encoded = urllib.parse.urlencode(params)
    full_url = url if post else f"{url}?{encoded}"
    cache_file = _cache_path(full_url, encoded if post else None)
    if use_cache and os.path.exists(cache_file):
        with open(cache_file, encoding="utf-8") as f:
            return json.load(f)

    headers = {"User-Agent": USER_AGENT, "Accept": "application/json, application/sparql-results+json"}
    data = encoded.encode("utf-8") if post else None
    if post:
        headers["Content-Type"] = "application/x-www-form-urlencoded"

    for attempt in range(MAX_RETRIES):
        wait = PAUSE_S - (time.time() - _last_call)
        if wait > 0:
            time.sleep(wait)
        _last_call = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(full_url, data=data, headers=headers), timeout=90) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < MAX_RETRIES - 1:
                retry_hdr = e.headers.get("Retry-After")
                delay = int(retry_hdr) if retry_hdr and retry_hdr.isdigit() else 5 * (attempt + 1)
                time.sleep(delay)
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if attempt < MAX_RETRIES - 1:
                time.sleep(5 * (attempt + 1))
                continue
            raise
        # Action API reports server lag as an error object instead of an HTTP status.
        if isinstance(payload, dict) and payload.get("error", {}).get("code") == "maxlag":
            time.sleep(5 * (attempt + 1))
            continue
        os.makedirs(CACHE_DIR, exist_ok=True)
        with open(cache_file, "w", encoding="utf-8") as f:
            json.dump(payload, f)
        return payload
    raise RuntimeError(f"Gave up after {MAX_RETRIES} attempts: {url}")


def sparql(query):
    return fetch_json(WIKIDATA_SPARQL, {"query": query, "format": "json"}, post=True)["results"]["bindings"]


def action_api(api_url, **params):
    params = {"format": "json", "formatversion": "2", "maxlag": "5", **params}
    return fetch_json(api_url, params, post=True)


def chunks(items, size):
    for i in range(0, len(items), size):
        yield items[i:i + size]
