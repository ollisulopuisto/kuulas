# /// script
# requires-python = "==3.13.*"
# dependencies = ["briefcase==0.4.6", "pip==26.3.1"]
# ///
"""Briefcase and pip with locked versions and checksums, for build_dmg.sh.

    uv run --frozen --script scripts/build_tools.py briefcase create macOS app
    uv run --frozen --script scripts/build_tools.py pip download ...

What runs here can sign with the Developer ID certificate, so nothing in it may be
"whatever PyPI has today". Briefcase itself checks its app template, the Python support
package and the launcher against checksums it ships with. After a change to the list
above: ``uv lock --script scripts/build_tools.py``.
"""

import runpy
import sys

TOOLS = ("briefcase", "pip")

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in TOOLS:
        raise SystemExit(f"usage: build_tools.py {'|'.join(TOOLS)} ...")
    tool = sys.argv.pop(1)
    sys.argv[0] = tool
    runpy.run_module(tool, run_name="__main__", alter_sys=True)
