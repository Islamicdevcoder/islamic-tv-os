"""Serve the launcher on localhost and manage its companion process."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import signal
import subprocess
import time
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]


def main():
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT / "app"))
    with ThreadingHTTPServer(("127.0.0.1", 8090), handler) as server:
        env = dict(os.environ, PORT="8085")
        with subprocess.Popen(["node", str(ROOT / "server" / "companion.js")], env=env) as child:
            try:
                for _ in range(50):
                    if child.poll() is not None:
                        raise SystemExit("The companion exited during startup. Check port 8085.")
                    try:
                        with urlopen("http://127.0.0.1:8085/api/health", timeout=0.5) as reply:
                            if json.load(reply).get("version") == "2.0.0":
                                break
                    except (URLError, TimeoutError, ValueError):
                        pass
                    time.sleep(0.1)
                else:
                    raise SystemExit("The companion did not become ready on port 8085.")
                print("Islamic TV preview at http://127.0.0.1:8090/", flush=True)
                server.timeout = 0.5
                while child.poll() is None:
                    server.handle_request()
                raise SystemExit("The companion stopped.")
            except KeyboardInterrupt:
                pass
            finally:
                if child.poll() is None:
                    child.terminate()
                    try:
                        child.wait(timeout=4)
                    except subprocess.TimeoutExpired:
                        child.kill()


if __name__ == "__main__":
    def stop_preview(signum, frame):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop_preview)
    main()

