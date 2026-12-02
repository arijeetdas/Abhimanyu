"""A polite HTTP client for official exchange files (FRAUD_DETECTION_METHODOLOGY.md section 11.1).

One request at a time with a delay, an honest user agent, retries with backoff, and a cache for
files that never change (filings). No cookies, no header tricks, no bypassing blocks.
"""

import gzip
import time
import urllib.error
import urllib.request
from pathlib import Path


class FetchError(Exception):
    pass


class Fetcher:
    def __init__(self, user_agent: str, delay_seconds: float, cache_dir: Path | None = None):
        self.user_agent = user_agent
        self.delay = max(0.0, delay_seconds)
        self.cache_dir = cache_dir
        self._last = 0.0
        self.requests = 0

    def get(self, url: str, *, cache_key: str | None = None, retries: int = 3) -> bytes | None:
        """Body bytes, or None when the file does not exist (404, e.g. a market holiday)."""
        cached = self._cache_path(cache_key)
        if cached and cached.exists():
            return gzip.decompress(cached.read_bytes())
        for attempt in range(retries):
            self._wait()
            req = urllib.request.Request(
                url, headers={"User-Agent": self.user_agent, "Accept": "*/*"}
            )
            try:
                with urllib.request.urlopen(req, timeout=60) as res:
                    body = res.read()
                break
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return None
                if e.code in (401, 403):
                    raise FetchError(f"{url} refused the request ({e.code}); not retrying") from e
                err: Exception = e
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                err = e
            time.sleep(2 ** (attempt + 1))
        else:
            raise FetchError(f"{url} failed after {retries} attempts: {err}")
        if cached:
            cached.parent.mkdir(parents=True, exist_ok=True)
            cached.write_bytes(gzip.compress(body))
        return body

    def _wait(self) -> None:
        pause = self._last + self.delay - time.monotonic()
        if pause > 0:
            time.sleep(pause)
        self._last = time.monotonic()
        self.requests += 1

    def _cache_path(self, key: str | None) -> Path | None:
        return self.cache_dir / f"{key}.gz" if key and self.cache_dir else None
