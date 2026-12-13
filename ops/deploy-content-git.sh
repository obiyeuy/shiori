#!/bin/sh
set -eu
umask 022

CONTENT_HOST_ROOT=${CONTENT_HOST_ROOT:-/opt/personal-site/content-root}
STATUS_PATH=${STATUS_PATH:-/opt/personal-site/status}
APP_ROOT=${APP_ROOT:-/opt/personal-site}
CONTENT_GIT_BRANCH=${CONTENT_GIT_BRANCH:-main}
REPO_DIR=${CONTENT_GIT_DIR:-$(pwd)}

# Read SITE_IMAGE from /opt/personal-site/.env when CONTENT_VERIFY_IMAGE is not provided.
if [ -z "${CONTENT_VERIFY_IMAGE:-}" ] && [ -r "$APP_ROOT/.env" ]; then
  CONTENT_VERIFY_IMAGE=$(awk -F= '/^SITE_IMAGE=/{sub(/^SITE_IMAGE=/, ""); gsub(/^["'\'']|["'\'']$/, ""); print; exit}' "$APP_ROOT/.env")
fi

case "$CONTENT_HOST_ROOT" in /*) ;; *) printf '%s\n' 'CONTENT_HOST_ROOT must be absolute' >&2; exit 1 ;; esac
case "$CONTENT_HOST_ROOT" in /|/opt|/opt/personal-site|/home|/root|/Users) printf '%s\n' 'Unsafe content root' >&2; exit 1 ;; esac

TARGET_REF="refs/heads/$CONTENT_GIT_BRANCH"
NEWREV=''
while read -r _oldrev newrev refname; do
  if [ "$refname" = "$TARGET_REF" ]; then
    NEWREV=$newrev
  fi
done

if [ -z "$NEWREV" ]; then
  printf '[content-deploy] 跳过部署：本次推送未更新 %s\n' "$TARGET_REF"
  exit 0
fi

case "$NEWREV" in
  0000000000000000000000000000000000000000)
    printf '[content-deploy] 拒绝部署：不允许删除主分支 %s\n' "$TARGET_REF" >&2
    exit 1
    ;;
esac

mkdir -p "$CONTENT_HOST_ROOT" "$STATUS_PATH/content-sync"
CONTENT_HOST_ROOT=$(realpath "$CONTENT_HOST_ROOT")
REPO_DIR=$(realpath "$REPO_DIR")
export CONTENT_HOST_ROOT

exec 9>"$CONTENT_HOST_ROOT/.sync.lock"
flock -n 9 || { printf '[content-deploy] 已有同步/部署任务正在运行，请稍后重试\n' >&2; exit 1; }

SHORT_REV=$(git --git-dir="$REPO_DIR" rev-parse --short "$NEWREV")
SUBJECT=$(git --git-dir="$REPO_DIR" log -1 --pretty=%s "$NEWREV" | tr '\r\n' ' ' | cut -c1-120)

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

failed() {
  write_status failure "Git 部署失败（${SHORT_REV}），活动槽保持可用；请查看终端输出修复后重新推送"
}
trap 'exit 1' HUP INT TERM
trap 'deploy_exit=$?; if [ "$deploy_exit" -ne 0 ]; then failed; fi' 0

write_status running "正在部署 Git 提交 ${SHORT_REV}：${SUBJECT}"
printf '[content-deploy] 开始部署提交 %s (%s)\n' "$SHORT_REV" "$SUBJECT"

(
  set -eu

  # 1. Basic tree sanity checks: at least one Markdown file and zero symlinks.
  if ! git --git-dir="$REPO_DIR" ls-tree -r --name-only "$NEWREV" | grep -q '\.md$'; then
    printf '[content-deploy] 拒绝部署：提交 %s 中没有任何 Markdown 文件\n' "$SHORT_REV" >&2
    exit 1
  fi
  if git --git-dir="$REPO_DIR" ls-tree -r "$NEWREV" | grep -q '^120000 '; then
    printf '[content-deploy] 拒绝部署：提交 %s 包含不允许的符号链接\n' "$SHORT_REV" >&2
    exit 1
  fi

  # 2. Verify slot layout and mount boundaries before writing to inactive slot.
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
  if [ -L "$CONTENT_HOST_ROOT/current" ]; then
    ACTIVE_SLOT=$(readlink "$CONTENT_HOST_ROOT/current")
  fi
  case "$ACTIVE_SLOT" in
    slot-a) TARGET_SLOT=slot-b ;;
    slot-b|'') TARGET_SLOT=slot-a ;;
    *) exit 1 ;;
  esac

  TARGET_DIR="$CONTENT_HOST_ROOT/$TARGET_SLOT"
  INDEX_FILE="$CONTENT_HOST_ROOT/.index-$TARGET_SLOT"
  mkdir -p "$TARGET_DIR"

  # 3. Materialize exact commit tree into inactive slot using per-slot Git index.
  GIT_INDEX_FILE="$INDEX_FILE" git --git-dir="$REPO_DIR" --work-tree="$TARGET_DIR" read-tree --reset -u "$NEWREV"

  # 4. Validate structure, frontmatter, Markdown, local images and decodability as container UID 1000.
  if [ -n "${CONTENT_VERIFY_IMAGE:-}" ]; then
    VERIFY_OUT=$(docker run --rm --network none --user 1000:1000 --read-only --tmpfs /tmp \
      --cap-drop ALL --security-opt no-new-privileges:true \
      -v "$TARGET_DIR:/data/content:ro" "$CONTENT_VERIFY_IMAGE" \
      node node_modules/tsx/dist/cli.mjs scripts/verify-export.ts --root /data/content --structure-only --allow-draft-errors)
    printf '%s\n' "$VERIFY_OUT"
  else
    printf '[content-deploy] 缺少 CONTENT_VERIFY_IMAGE（且 %s/.env 中无 SITE_IMAGE）\n' "$APP_ROOT" >&2
    exit 1
  fi

  # 5. Atomically flip current pointer to validated target slot.
  cd "$CONTENT_HOST_ROOT"
  ln -sfn "$TARGET_SLOT" current.tmp
  mv -Tf current.tmp current
  printf '[content-deploy] 校验通过，已原子切换活动槽 -> %s（%s）\n' "$TARGET_SLOT" "$SHORT_REV"
)

write_status success "Git 部署成功（${SHORT_REV}）：${SUBJECT}"
trap - 0 HUP INT TERM
