# Sourced by the dmg workflow before build_dmg.sh (WP90): turns the Sparkle private key
# from the repository secret into SPARKLE_PUBLIC_KEY, which stage_bundle.py writes into
# Info.plist, and drops the private key so nothing the build runs can see it.
if [ -n "${SPARKLE_ED_PRIVATE_KEY:-}" ]; then
  SPARKLE_PUBLIC_KEY="$(printf '%s' "$SPARKLE_ED_PRIVATE_KEY" \
    | python3 "$(dirname "${BASH_SOURCE[0]}")/sparkle_public_key.py")"
  export SPARKLE_PUBLIC_KEY
  echo "Sparkle: updates on, public key $SPARKLE_PUBLIC_KEY"
else
  echo "::warning::No SPARKLE_ED_PRIVATE_KEY secret: this build cannot update itself."
fi
unset SPARKLE_ED_PRIVATE_KEY
