import type { Pool } from 'pg';

export type PublicService = {
  public_name: string;
  public_description: string;
  public_url: string;
};

export async function getPublicServices(pool: Pool): Promise<PublicService[]> {
  const { rows } = await pool.query<PublicService>(
    `SELECT public_name,public_description,public_url FROM service_links WHERE is_public=true AND lower(btrim(public_name))='termix' AND public_url IS NOT NULL ORDER BY sort_order,id LIMIT 1`
  );
  return rows;
}
