#!/bin/sh
set -eu

# Tentukan lokasi .env dari lokasi script, bukan dari folder terminal.
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
if [ ! -r "$repo_dir/.env" ]; then
    printf '%s\n' 'File .env proyek belum tersedia.' >&2
    exit 1
fi

set -a
. "$repo_dir/.env"
set +a
: "${SUMOPOD_WEBHOOK_SECRET:?Isi SUMOPOD_WEBHOOK_SECRET di .env proyek}"

cd "$repo_dir/backend"
mkdir -p bin
go build -o bin/alvaera-webhook-test ./cmd/api

# Mode ini menguji signature webhook tanpa membuat checkout atau kredit saldo.
export PAYMENT_MODE=disabled
export HTTP_ADDR="127.0.0.1:${1:-18080}"
exec ./bin/alvaera-webhook-test
