import type { Pool } from 'pg';

export type PublicService = {
  id: string;
  public_name: string;
  public_description: string;
  public_url: string;
  public_category: string;
  status: string;
  status_updated_at: Date;
};

export async function getPublicServices(pool: Pool): Promise<PublicService[]> {
  const { rows } = await pool.query<PublicService>(
    `SELECT id,public_name,public_description,public_url,public_category,status,status_updated_at FROM service_links WHERE is_public=true AND public_name IS NOT NULL AND public_url IS NOT NULL ORDER BY sort_order,public_name,id`
  );
  return rows;
}
