#!/bin/sh
set -eu

CONTENT_REPO=${CONTENT_REPO:-"$HOME/Projects/personal-site-content"}
CONTENT_BRANCH=${CONTENT_BRANCH:-main}
COMMIT_MSG=${1:-"content: $(date '+%Y-%m-%d %H:%M')"}

case "$CONTENT_REPO" in /*) ;; *) printf 'CONTENT_REPO 必须是绝对路径\n' >&2; exit 1 ;; esac
case "$CONTENT_BRANCH" in ''|-*) printf 'CONTENT_BRANCH 无效\n' >&2; exit 1 ;; esac
git check-ref-format "refs/heads/$CONTENT_BRANCH" >/dev/null

if [ ! -d "$CONTENT_REPO/.git" ] && [ ! -f "$CONTENT_REPO/.git" ]; then
  printf '未找到内容仓库：%s\n' "$CONTENT_REPO" >&2
  exit 1
fi

SCRIPT_ROOT=$(CDPATH= cd -P "$(dirname "$0")/.." && pwd -P)
cd "$CONTENT_REPO"
CONTENT_REPO=$(pwd -P)
REPO_ROOT=$(git rev-parse --show-toplevel)
if [ "$CONTENT_REPO" != "$REPO_ROOT" ] || [ "$CONTENT_REPO" -ef "$SCRIPT_ROOT" ] ||
   [ "$CONTENT_REPO" = / ] || [ "$CONTENT_REPO" -ef "$HOME" ]; then
  printf '请指定独立内容仓库的根目录\n' >&2
  exit 1
fi
BRANCH=$(git symbolic-ref --short HEAD 2>/dev/null || true)
if [ "$BRANCH" != "$CONTENT_BRANCH" ]; then
  printf '当前分支为 %s，请先切回 %s 分支再发布\n' "${BRANCH:-DETACHED}" "$CONTENT_BRANCH" >&2
  exit 1
fi

for state in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
  if [ -e "$(git rev-parse --git-path "$state")" ]; then
    printf '内容仓库有未完成的 Git 操作，请先核对处理\n' >&2
    exit 1
  fi
done
if [ -n "$(git ls-files -u)" ]; then
  printf '内容仓库有未解决冲突，请先核对处理\n' >&2
  exit 1
fi

# Fetch before staging so an unavailable remote leaves local changes untouched.
git fetch origin "refs/heads/$CONTENT_BRANCH:refs/remotes/origin/$CONTENT_BRANCH"
git add -A
if ! git diff --cached --quiet; then
  git commit -m "$COMMIT_MSG"
else
  printf '本地无新改动，将同步远端并推送已有提交（如有）...\n'
fi

# Concurrent imports may add remote commits. Merge without rewriting local history;
# conflicts remain in place for review and prevent the push through set -e.
git -c merge.autoStash=false merge --no-edit "refs/remotes/origin/$CONTENT_BRANCH"
git push origin "HEAD:refs/heads/$CONTENT_BRANCH"
