# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = [
#   "orukeet @ https://github.com/Oruk-AI/orukeet/releases/download/v0.1.1/orukeet-0.1.1-py3-none-any.whl",
#   "torch==2.8.0",
#   "torchaudio==2.8.0",
# ]
# ///
"""Run Orukeet's own command line (``orukeet install ...``) with locked packages.

Standalone on purpose, like ``orukeet_live_worker``: ``uv run --frozen --script`` runs it
with the versions and checksums in ``orukeet_install_worker.py.lock``. After a change to
the list above: ``uv lock --script src/kuulas/orukeet_install_worker.py``.
"""

import sys

if __name__ == "__main__":
    from orukeet.cli import main

    sys.exit(main())
