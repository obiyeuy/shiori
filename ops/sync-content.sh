#!/bin/sh
set -eu
umask 022
CONTENT_HOST_ROOT=${CONTENT_HOST_ROOT:-/opt/personal-site/content-root}
STATUS_PATH=${STATUS_PATH:?Set STATUS_PATH}
CONTENT_REMOTE=${CONTENT_REMOTE:?Set CONTENT_REMOTE to an rclone remote:path}
MAX_MD_DELETE=${MAX_MD_DELETE:-5}
MAX_FILE_DELETE=${MAX_FILE_DELETE:-30}
ALLOW_BULK_DELETE=${ALLOW_BULK_DELETE:-0}
APP_ROOT=${APP_ROOT:-/opt/personal-site}
case "$CONTENT_REMOTE" in [A-Za-z0-9_-]*:*) ;; *) printf '%s\n' 'A named rclone remote is required' >&2; exit 1 ;; esac
case "$CONTENT_HOST_ROOT" in /*) ;; *) printf '%s\n' 'CONTENT_HOST_ROOT must be absolute' >&2; exit 1 ;; esac
case "$CONTENT_HOST_ROOT" in /|/opt|/opt/personal-site|/home|/root|/Users) printf '%s\n' 'Unsafe content root' >&2; exit 1 ;; esac
case "$MAX_MD_DELETE" in ''|*[!0-9]*) printf '%s\n' 'Invalid MAX_MD_DELETE' >&2; exit 1 ;; esac
case "$MAX_FILE_DELETE" in ''|*[!0-9]*) printf '%s\n' 'Invalid MAX_FILE_DELETE' >&2; exit 1 ;; esac
mkdir -p "$CONTENT_HOST_ROOT" "$STATUS_PATH/content-sync"
CONTENT_HOST_ROOT=$(realpath "$CONTENT_HOST_ROOT")
export CONTENT_HOST_ROOT MAX_MD_DELETE ALLOW_BULK_DELETE
exec 9>"$CONTENT_HOST_ROOT/.sync.lock"
flock -n 9 || { printf '%s\n' 'A content sync is already running' >&2; exit 1; }
write_status() {
  STATUS_STATE=$1 STATUS_DETAIL=$2 python3 - "$STATUS_PATH/content-sync" <<'PY'
import json, os, sys, time, uuid
from datetime import datetime, timezone
now = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
record = dict(state=os.environ['STATUS_STATE'], eventAt=now, collectedAt=now, detail=os.environ['STATUS_DETAIL'])
path = os.path.join(sys.argv[1], f'{int(time.time()*1000)}-{uuid.uuid4()}.json')
with open(path, 'x', encoding='utf-8') as stream:
    json.dump(record, stream, ensure_ascii=False)
PY
}
failed() { write_status failure '内容同步未完成，活动槽保持可用；检查同步日志与目标槽'; }
trap 'exit 1' HUP INT TERM
trap 'sync_exit=$?; if [ "$sync_exit" -ne 0 ]; then failed; fi' 0
write_status running '正在检查并同步内容目录'
(
  set -eu
  # Inspect ownership, symlinks and mount boundaries before letting rclone touch either slot.
  python3 - <<'PY'
import os, pathlib
root = pathlib.Path(os.environ['CONTENT_HOST_ROOT'])
if root == pathlib.Path.home() or len(root.parts) < 4:
    raise SystemExit('Unsafe content root')
for name in ('slot-a', 'slot-b'):
    slot = root / name
    if slot.is_symlink() or (slot.exists() and (not slot.is_dir() or slot.stat().st_dev != root.stat().st_dev)):
        raise SystemExit('Slots must be ordinary directories on the content filesystem')
current = root / 'current'
if os.path.lexists(current) and (not current.is_symlink() or os.readlink(current) not in ('slot-a', 'slot-b')):
    raise SystemExit('Unexpected current pointer')
for name in ('current.tmp',):
    path = root / name
    if os.path.lexists(path) and not path.is_symlink():
        raise SystemExit('Temporary pointer is not a symlink')
PY
  ACTIVE_SLOT=''
  if [ -L "$CONTENT_HOST_ROOT/current" ]; then ACTIVE_SLOT=$(readlink "$CONTENT_HOST_ROOT/current"); fi
  case "$ACTIVE_SLOT" in slot-a) TARGET_SLOT=slot-b ;; slot-b|'') TARGET_SLOT=slot-a ;; *) exit 1 ;; esac
  export ACTIVE_SLOT TARGET_SLOT
  mkdir -p "$CONTENT_HOST_ROOT/$TARGET_SLOT"
  # 1. Authentication and connectivity must succeed before listing or syncing.
  rclone lsd "$CONTENT_REMOTE" >/dev/null
  # 2. Refuse a missing or empty Markdown source, including transient remote failures.
  REMOTE_MD=$(rclone lsf "$CONTENT_REMOTE" --recursive --files-only \
    --filter '- .DS_Store' --filter '- Thumbs.db' --filter '- *.tmp' --filter '- ._*' \
    --filter '+ *.md' --filter '- *')
  [ -n "$REMOTE_MD" ] || { printf '%s\n' 'Remote has zero Markdown files' >&2; exit 1; }
  export REMOTE_MD
  # 3. Compare paths, not just totals: additions must not mask deleted documents.
  python3 - <<'PY'
import os, pathlib
root = pathlib.Path(os.environ['CONTENT_HOST_ROOT'])
remote = set(os.environ['REMOTE_MD'].splitlines())
if any(pathlib.PurePosixPath(name).is_absolute() or '..' in pathlib.PurePosixPath(name).parts for name in remote):
    raise SystemExit('Unsafe remote paths')
active = os.environ['ACTIVE_SLOT']
existing = set()
if active:
    directory = root / active
    if not directory.is_dir():
        raise SystemExit('Active slot is missing')
    existing = {
        path.relative_to(directory).as_posix()
        for path in directory.rglob('*.md')
        if path.is_file() and not path.name.startswith('._')
    }
deleted = existing - remote
if os.environ['ALLOW_BULK_DELETE'] != '1' and (len(deleted) > int(os.environ['MAX_MD_DELETE']) or (existing and len(deleted) * 4 > len(existing))):
    raise SystemExit(f'Deletion guard: {len(deleted)} of {len(existing)} Markdown files would disappear')
# Refuse nested mounts/symlinks in the inactive slot before sync can remove anything.
slot = root / os.environ['TARGET_SLOT']
for parent, dirs, files in os.walk(slot, followlinks=False):
    for name in dirs + files:
        path = pathlib.Path(parent) / name
        if path.is_symlink() or path.stat().st_dev != root.stat().st_dev:
            raise SystemExit('Inactive slot contains a symlink or nested mount')
PY
  # 4. Keep all deletion in the verified inactive slot, after successful transfer.
  rclone sync "$CONTENT_REMOTE" "$CONTENT_HOST_ROOT/$TARGET_SLOT" --delete-after --max-delete "$MAX_FILE_DELETE" --transfers 2 --checkers 4 --tpslimit 3 \
    --filter '- .DS_Store' --filter '- Thumbs.db' --filter '- *.tmp' --filter '- ._*'
  # 5. Validate structure, Markdown, local image references and decodability before publishing.
  if [ -n "${CONTENT_VERIFY_IMAGE:-}" ]; then
    docker run --rm --network none --user 1000:1000 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
      -v "$CONTENT_HOST_ROOT/$TARGET_SLOT:/data/content:ro" "$CONTENT_VERIFY_IMAGE" \
      node node_modules/tsx/dist/cli.mjs scripts/verify-export.ts --root /data/content --structure-only --allow-draft-errors
  else
    (cd "$APP_ROOT" && node node_modules/tsx/dist/cli.mjs scripts/verify-export.ts --root "$CONTENT_HOST_ROOT/$TARGET_SLOT" --structure-only --allow-draft-errors)
  fi
  # Recheck the source document set after transfer; a changing/partial remote cannot be published.
  python3 - <<'PY'
import os, pathlib
slot = pathlib.Path(os.environ['CONTENT_HOST_ROOT']) / os.environ['TARGET_SLOT']
actual = {
    path.relative_to(slot).as_posix()
    for path in slot.rglob('*.md')
    if path.is_file() and not path.name.startswith('._')
}
if actual != set(os.environ['REMOTE_MD'].splitlines()):
    raise SystemExit('Transferred Markdown inventory does not match preflight')
PY
  cd "$CONTENT_HOST_ROOT"
  ln -sfn "$TARGET_SLOT" current.tmp
  mv -Tf current.tmp current
)
write_status success '内容同步与校验通过，已原子切换活动槽'
trap - 0 HUP INT TERM
