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
zip -q -X -r "$staging/dhoop-source.zip" amplify.yml customHttp.yml index.html package.json package-lock.json tsconfig.json vite.config.ts migrations data src scripts infra public tests README.md -x 'src/generated/*' 'infra/aws/build/*' '*/.DS_Store' '*/.env*' '*.pem' '*.key' '*.p12' '*.pfx' '*collector-key*'
(cd dist && zip -X -q -r "$staging/dhoop-static.zip" . -x '.DS_Store' '*/.env*' '*.pem' '*.key' '*.p12' '*.pfx')
zip -q -X "$staging/dhoop-static.zip" customHttp.yml
for f in "$staging"/*.zip; do
  unzip -tq "$f"
  mv "$f" release/
done
rmdir "$staging"
