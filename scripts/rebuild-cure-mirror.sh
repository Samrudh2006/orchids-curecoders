#!/usr/bin/env bash
# Rebuild the GitHub Pages mirror of CureCoders from main.
#
#   scripts/rebuild-cure-mirror.sh [--dry-run] [last-good-mirror-commit]
#
# The mirror is a static copy that GitHub Pages serves at
# https://samrudh2006.github.io/orchids-curecoders/. It is not plain main: it
# is built with a base path, it drops the canonical-host guard (which would
# bounce every visitor to the live site) and it carries the "this is a static
# copy" banner. This script produces that build and publishes it, and it
# refuses rather than pushing something wrong.
#
# last-good-mirror-commit is the gh-pages commit the new build replaces; it is
# used for the commit message and for the push lease. It defaults to whatever
# gh-pages points at now.
#
# Refuses when:
#   - the live host does not answer as CureCoders (dead host)
#   - any built page still carries the canonical-host guard
#   - the mirror banner is missing from the bundle
#   - the banner does not link to the live site (wrong banner target)
#   - the staged tree is not byte-identical to what the build produced
#
# Needs git credentials that can push to gh-pages (GIT_ASKPASS or a credential
# helper); the script itself never handles a token.
set -euo pipefail

HOST="https://curecoders-ai.vercel.app"
BASE_PATH="/orchids-curecoders/"
MIRROR_URL="https://samrudh2006.github.io/orchids-curecoders/"
BANNER_TEXT="This is a static copy of CureCoders"

die() { echo "rebuild-cure-mirror: $*" >&2; exit 1; }

DRY_RUN=0
if [ "${1:-}" = "--dry-run" ]; then DRY_RUN=1; shift; fi

cd "$(dirname "$0")/.."
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not inside a git work tree"

echo "== live host must answer as CureCoders"
page="$(curl -fsS --max-time 20 "$HOST/" || true)"
[ -n "$page" ] || die "dead host: $HOST did not answer"
printf '%s' "$page" | grep -q "CureCoders" || die "wrong host: $HOST did not answer as CureCoders"

echo "== gh-pages ref"
git fetch -q origin +refs/heads/gh-pages:refs/remotes/origin/gh-pages
LAST_GOOD="${1:-$(git rev-parse origin/gh-pages)}"
git cat-file -e "${LAST_GOOD}^{commit}" 2>/dev/null || die "not a commit: $LAST_GOOD"
echo "   replacing $LAST_GOOD"

echo "== build with VITE_MIRROR=1 and base $BASE_PATH"
rm -rf dist
VITE_MIRROR=1 VITE_BASE="${BASE_PATH%/}" npx vite build --base="$BASE_PATH" >/tmp/cure-mirror-build.log 2>&1 || {
  tail -20 /tmp/cure-mirror-build.log >&2; die "vite build failed"; }
VITE_MIRROR=1 VITE_BASE="${BASE_PATH%/}" node scripts/prerender-meta.mjs || die "prerender-meta failed"

# Every absolute asset path must carry the base, and no placeholder may survive.
leftover="$(grep -rl '__BASE__' dist --include='*.html' || true)"
[ -z "$leftover" ] || die "unreplaced __BASE__ placeholder in: $leftover"
wrong_base="$(grep -rl 'src="/images/\|href="/images/\|srcset="/images/' dist --include='*.html' || true)"
[ -z "$wrong_base" ] || die "asset paths without the base path in: $wrong_base"

echo "== checks on the build"
guarded="$(grep -rl 'canonical-host-guard' dist --include='*.html' || true)"
[ -z "$guarded" ] || die "canonical-host guard still present in: $guarded"

bundle_with_banner="$(grep -rl "$BANNER_TEXT" dist/assets/*.js 2>/dev/null || true)"
[ -n "$bundle_with_banner" ] || die "mirror banner missing from the bundle"

for f in $bundle_with_banner; do
  grep -q "$HOST" "$f" || die "banner does not link to $HOST (in $f)"
done

missing_canonical=""
for route in $(node -e 'for (const r of require("./seo/routes.json").routes) console.log(r.path)'); do
  f="dist/index.html"
  [ "$route" = "/" ] || f="dist${route}/index.html"
  if [ ! -f "$f" ]; then missing_canonical="$missing_canonical $f(missing)"; continue; fi
  grep -q "rel=\"canonical\" href=\"$HOST" "$f" || missing_canonical="$missing_canonical $f"
done
[ -z "$missing_canonical" ] || die "route pages without a canonical link to the live host:$missing_canonical"

index_js="dist/$(grep -o 'assets/index-[^"]*\.js' dist/index.html | head -1)"
[ -n "$index_js" ] || die "no index bundle in dist/assets"

echo "== stage on top of gh-pages"
TMP="$(mktemp -d)"
cleanup() { git worktree remove --force "$TMP" >/dev/null 2>&1 || rm -rf "$TMP"; }
trap cleanup EXIT
git worktree add --detach -q "$TMP" "$LAST_GOOD"
find "$TMP" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a dist/. "$TMP/"

# A push to gh-pages is a push to the repo, and Vercel builds every branch it
# is not told to ignore: the last mirror push spent a production build slot and
# failed. Vercel reads vercel.json from the branch being deployed, so the file
# that has to carry the ignore rule is this one.
cat > "$TMP/vercel.json" <<'JSON'
{
  "git": {
    "deploymentEnabled": {
      "gh-pages": false
    }
  }
}
JSON

echo "== staged tree must match the build exactly, apart from that file"
diff -r --exclude=.git --exclude=vercel.json dist "$TMP" >/dev/null || die "staged tree differs from dist; not pushing"

echo "== changed against origin/gh-pages"
git -C "$TMP" add -A
git -C "$TMP" diff --cached --stat "origin/gh-pages" | tail -20
if [ "$DRY_RUN" = "1" ]; then
  echo "== dry run: not committing or pushing"
  echo "   bundle $index_js sha256 $(sha256sum "$index_js" | cut -d' ' -f1)"
  exit 0
fi

git -C "$TMP" -c user.name=Samrudh2006 -c user.email=samrudhdwivedula12@gmail.com \
  commit -q -m "Mirror build of $LAST_GOOD"
git -C "$TMP" push --force-with-lease="gh-pages:$LAST_GOOD" origin HEAD:gh-pages
echo "== pushed; bundle $index_js sha256 $(sha256sum "$index_js" | cut -d' ' -f1)"
echo "   read it back at $MIRROR_URL (GitHub Pages takes a minute to serve it)"
