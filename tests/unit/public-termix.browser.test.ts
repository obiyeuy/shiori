import { describe, expect, it } from 'vitest';
import ServicesPage from '../../src/routes/(public)/services/+page.svelte';
import { render, text } from '../helpers/render';
import { setPage } from '../helpers/app-page.svelte';

const termix = {
  id: 'f0e32774-665c-4acd-8c03-cda106aee519',
  public_name: 'Termix',
  public_description: '服务入口、运行状态和备份统一在 Termix 管理。',
  public_url: 'http://100.127.175.51:8080/',
  public_category: '运维',
  status: 'unchecked',
  status_updated_at: new Date('2026-11-25T00:00:00Z')
};

describe('Termix service gateway', () => {
  it('offers only Termix instead of duplicating the old service directory', () => {
    setPage('/services', { siteUrl: 'http://localhost:5181/' });
    const data = {
      termix,
      services: [
        termix,
        {
          ...termix,
          id: 'legacy',
          public_name: '旧音乐入口',
          public_url: 'https://music.example.test/'
        }
      ]
    };
    const view = render(ServicesPage, { data });
    const links = view.querySelectorAll<HTMLAnchorElement>('a.service-card');
    expect(links).toHaveLength(1);
    expect(links[0].href).toBe('http://100.127.175.51:8080/');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].relList.contains('noopener')).toBe(true);
    expect(links[0].relList.contains('noreferrer')).toBe(true);
    expect(text(view)).toContain('Tailscale');
    expect(text(view)).not.toContain('旧音乐入口');
    expect(view.querySelector('input[type="search"]')).toBeNull();
    expect(view.querySelector('[aria-label="服务分类"]')).toBeNull();
    expect(view.querySelector('.ui-status')).toBeNull();
  });

  it('explains a missing Termix entry without linking to an old service', () => {
    setPage('/services', { siteUrl: 'http://localhost:5181/' });
    const data = { termix: null, services: [] };
    const view = render(ServicesPage, { data });
    expect(text(view)).toContain('Termix 入口尚未配置');
    expect(view.querySelector('a.service-card')).toBeNull();
    expect(view.querySelector('a[href="/"]')).not.toBeNull();
  });
});
