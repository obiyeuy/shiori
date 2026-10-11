import {createHash} from 'node:crypto';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {getTestDatabaseUrl} from '../../scripts/integration-database.mjs';
export async function testDatabase():Promise<Pool>{
 const connectionString=getTestDatabaseUrl();
 const admin=new Pool({connectionString});
 const schema='test_'+randomUUID().replaceAll('-','');
 try{await admin.query(`CREATE SCHEMA ${schema}`);}finally{await admin.end();}
 const pool=new Pool({connectionString,options:`-c search_path=${schema}`});
 try{await pool.query(await readFile('drizzle/0000_initial.sql','utf8'));await pool.query(await readFile('drizzle/0001_content_pipeline.sql','utf8'));await pool.query(await readFile('drizzle/0002_public_search.sql','utf8'));await pool.query(await readFile('drizzle/0003_workspace.sql','utf8'));await pool.query('CREATE TABLE schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');for(const name of ['0000_initial','0001_content_pipeline','0002_public_search','0003_workspace'])await pool.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)',[name,createHash('sha256').update(await readFile('drizzle/'+name+'.sql')).digest('hex')]);return pool;}catch(e){await pool.end();throw e;}
 // Retain schemas for inspection; no test cleanup deletes user files or directories.
}
