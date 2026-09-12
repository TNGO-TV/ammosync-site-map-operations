#!/bin/sh
# Owner-operated authentication only. Never starts a collector.
set -eu
umask 077
market_lab_sdk_config=/srv/ammosync/runtime/migration-20260908/market-lab-gcloud
market_lab_gcloud=/srv/ammosync/runtime/migration-20260908/toolchain/google-cloud-sdk/bin/gcloud
if [ "$(id -un)" != ammosync ]; then
  echo 'Run this command as ammosync in the existing VPS terminal.' >&2
  exit 1
fi
if [ ! -d "$market_lab_sdk_config" ] || [ -L "$market_lab_sdk_config" ] || [ "$(stat -c %a "$market_lab_sdk_config")" != 700 ]; then
  echo 'The pre-created private SDK configuration directory is required.' >&2
  exit 1
fi
if [ -e "$market_lab_sdk_config/application_default_credentials.json" ]; then
  echo 'ADC already exists; refusing to overwrite it. Ask the migration task to verify that identity.' >&2
  exit 1
fi
export CLOUDSDK_CONFIG="$market_lab_sdk_config"
export CLOUDSDK_CORE_DISABLE_USAGE_REPORTING=true
export CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK=true
exec "$market_lab_gcloud" auth application-default login \
  --impersonate-service-account=ammosync-market-lab-reader@project-5c062aed-a412-45a8-b8c.iam.gserviceaccount.com \
  --no-launch-browser
