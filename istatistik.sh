#!/bin/sh
# Sunucuda bir kez çalışır: istatistik panelini ve giriş hesabını kurar.
# Kullanım: sh istatistik.sh eposta@adresin.com
set -eu
[ $# -eq 1 ] || { echo "Kullanım: sh istatistik.sh eposta@adresin.com"; exit 1; }
site=$(sed -n 's/^SITE=//p' .env 2>/dev/null | tr -d '\r' | cut -d, -f1 | cut -d' ' -f1)

docker compose run --rm stats db create site -createdb -vhost="${site:-site.local}" -user.email="$1"
# 128 (oturum) kapalı: aynı IP'den giren farklı kişiler tek sayılmasın. Oyuncuları src/stats.ts ayırır.
docker compose run --rm stats db query -format=exec "update sites set settings = json_set(settings, '\$.collect', 62)"
docker compose up -d
docker compose restart web stats
