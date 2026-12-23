#!/usr/bin/env python3
"""Runs tools/java/TvScanTest.java: which addresses the Android app tries when it looks for TVs, and how fast.

  python tools/qa_tv_search.py                 # release gate
  python tools/qa_tv_search.py <your address>  # also searches that home network (read-only)
"""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
if not shutil.which('javac') or not shutil.which('java'):
    raise SystemExit('A JDK is needed (javac and java)')
with tempfile.TemporaryDirectory() as out:
    subprocess.run(['javac', '-nowarn', '-encoding', 'UTF-8', '-d', out,
                    ROOT / 'android-app/src/com/islamic/tv/remote/TvScan.java', ROOT / 'tools/java/TvScanTest.java'], check=True)
    sys.exit(subprocess.run(['java', '-cp', out, 'com.islamic.tv.remote.TvScanTest', *sys.argv[1:]]).returncode)
