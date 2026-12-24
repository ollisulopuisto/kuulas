#!/usr/bin/env bash
# Install apt packages on a CI runner, with a time limit and two more tries. A mirror that
# stops answering held a job for 15 minutes on 2026-12-24 (and could for six hours: the
# runner's own limit), with no test run and nothing in the log to say why.
set -euo pipefail
limit="${CI_APT_LIMIT:-240}"
for try in 1 2 3; do
  # An install cut off by the limit may leave packages half set up.
  if [ "$try" -gt 1 ]; then sudo dpkg --configure -a || true; fi
  if sudo timeout -k 10 "$limit" apt-get update \
    && sudo timeout -k 10 "$limit" apt-get install -y "$@"; then
    exit 0
  fi
  echo "::warning::apt-get failed or took over ${limit} s (try ${try} of 3)"
done
exit 1
