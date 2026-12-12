#!/bin/sh
set -eu

CONTENT_REPO=${CONTENT_REPO:-/Users/yyb/Projects/personal-site-content}
CONTENT_BRANCH=${CONTENT_BRANCH:-main}
COMMIT_MSG=${1:-"content: $(date '+%Y-%m-%d %H:%M')"}

if [ ! -d "$CONTENT_REPO/.git" ]; then
  printf '未找到内容仓库：%s\n' "$CONTENT_REPO" >&2
  exit 1
fi

cd "$CONTENT_REPO"
BRANCH=$(git symbolic-ref --short HEAD 2>/dev/null || true)
if [ "$BRANCH" != "$CONTENT_BRANCH" ]; then
  printf '当前分支为 %s，请先切回 %s 分支再发布\n' "${BRANCH:-DETACHED}" "$CONTENT_BRANCH" >&2
  exit 1
fi

git add -A
if ! git diff --cached --quiet; then
  git commit -m "$COMMIT_MSG"
else
  printf '本地无新改动，将推送已有提交（如有）...\n'
fi

git push origin "$CONTENT_BRANCH"
