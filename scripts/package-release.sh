#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm test
npm run build
mkdir -p release
# Only include the files needed by the Amplify build. Exclude generated data,
# repository metadata, dependencies, development notes, and local credentials.
staging=$(mktemp -d)
export COPYFILE_DISABLE=1
zip -q -X -r "$staging/dhoop-source.zip" amplify.yml index.html package.json package-lock.json tsconfig.json vite.config.ts data src scripts public tests README.md -x 'src/generated/*' '*/.DS_Store'
(cd dist && zip -X -q -r "$staging/dhoop-static.zip" . -x '.DS_Store')
for f in "$staging"/*.zip; do
  unzip -tq "$f"
  mv "$f" release/
done
rmdir "$staging"
