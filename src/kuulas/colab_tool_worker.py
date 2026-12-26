# /// script
# requires-python = "==3.13.*"
# dependencies = [
#   "colab-transcribe @ git+https://github.com/ollisulopuisto/podcast@384bb8d8c150d64764d80ded19c8e366a33517da#subdirectory=colab-transcribe",
# ]
#
# [tool.uv]
# build-constraint-dependencies = ["hatchling==1.29.0"]
# ///
"""Run the public ``colab-transcribe`` with locked packages.

Standalone on purpose, like ``orukeet_live_worker``: ``uv run --frozen --script`` runs it
with the versions and checksums in ``colab_tool_worker.py.lock``. After a change to the
list above (and to ``colab_transcribe._REMOTE_SOURCE``):
``uv lock --script src/kuulas/colab_tool_worker.py``.
"""

import sys

if __name__ == "__main__":
    from colabtranscribe.__main__ import main

    sys.argv[0] = "colab-transcribe"
    sys.exit(main())
