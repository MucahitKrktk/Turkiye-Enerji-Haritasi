#!/bin/sh
# Yeni ay yayımlanınca:  ./guncelle.sh
# Yeni şüpheli ya da boş ay varsa yayınlamadan önce dursun:  ./guncelle.sh --sor
# Gereken Python paketlerini .venv içine kurar.
set -e
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/python -c "import openpyxl, omfiles" 2>/dev/null || .venv/bin/pip -q --disable-pip-version-check install -r veri/requirements.txt
.venv/bin/python veri/guncelle.py "$@"
