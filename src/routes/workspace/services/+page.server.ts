import { fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { WorkspaceService } from '$lib/server/workspace/service';
import type { PageServerLoad, Actions } from './$types';
type ServiceRow = {
  id: string;
  name: string;
  url: string;
  status: string;
  status_updated_at: Date;
  host: string;
  deployment: string;
  compose_path: string;
  is_public: boolean;
  public_name: string | null;
  public_description: string;
  public_url: string | null;
  public_category: string;
  sort_order: number;
};
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  return {
    services: (
      await getDb().query<ServiceRow>(
        'SELECT id,name,url,status,status_updated_at,host,deployment,compose_path,is_public,public_name,public_description,public_url,public_category,sort_order FROM service_links ORDER BY name'
      )
    ).rows
  };
};
export const actions: Actions = {
  default: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData(),
      formInput = {
        id: String(f.get('id') ?? '') || undefined,
        name: String(f.get('name') ?? ''),
        url: String(f.get('url') ?? ''),
        status: String(f.get('status') ?? 'unchecked'),
        host: String(f.get('host') ?? ''),
        deployment: String(f.get('deployment') ?? ''),
        compose_path: String(f.get('compose_path') ?? ''),
        is_public: f.get('is_public') === 'on',
        public_name: String(f.get('public_name') ?? ''),
        public_description: String(f.get('public_description') ?? ''),
        public_url: String(f.get('public_url') ?? ''),
        public_category: String(f.get('public_category') ?? '其他'),
        sort_order: String(f.get('sort_order') ?? '0')
      };
    const input = {
      id: formInput.id,
      name: formInput.name,
      url: formInput.url,
      status: formInput.status,
      host: formInput.host,
      deployment: formInput.deployment,
      composePath: formInput.compose_path,
      isPublic: formInput.is_public,
      publicName: formInput.public_name,
      publicDescription: formInput.public_description,
      publicUrl: formInput.public_url,
      publicCategory: formInput.public_category,
      sortOrder: formInput.sort_order
    };
    try {
      await new WorkspaceService(getDb()).saveService(owner, input);
      return { success: '服务入口已保存，状态为人工标记' };
    } catch (error) {
      return fail(400, {
        error:
          error instanceof Error && error.message.includes('公开服务')
            ? error.message
            : '保存失败，请检查名称及地址；服务地址必须使用 HTTP(S)，且不要在地址中填写账号密码',
        input: formInput
      });
    }
  }
};
