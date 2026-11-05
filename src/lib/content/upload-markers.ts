const pendingInlineImage = /图片上传中_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

export function hasPendingInlineImages(body: string): boolean {
  return pendingInlineImage.test(body);
}
