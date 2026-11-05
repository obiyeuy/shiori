import { it, expect, vi } from 'vitest';
import { uploadInlineImage } from '../../src/lib/editor/inline-image-upload';
it('uploads image bytes and returns a private display reference without granting original access', async () => {
  const file = new File(['image'], 'a[b].png', { type: 'image/png' });
  const request = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify({ key: 'abc', state: 'ready', mime: 'image/png' }))
  );
  expect(await uploadInlineImage(file, request)).toBe('![a b .png](media:abc)');
  expect(request.mock.calls[0][0]).toBe('/workspace/uploads');
});
it('rejects non-images before sending and exposes processing failure', async () => {
  const request = vi.fn();
  await expect(uploadInlineImage(new File(['x'], 'x.pdf', { type: 'application/pdf' }), request)).rejects.toThrow(
    '图片'
  );
  expect(request).not.toHaveBeenCalled();
  await expect(
    uploadInlineImage(
      new File(['x'], 'x.png', { type: 'image/png' }),
      async () => new Response(JSON.stringify({ state: 'failed', error: '处理失败' }))
    )
  ).rejects.toThrow('处理失败');
});
