import { createRequire } from 'node:module';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import schema from '../src/server/schema.json';
import { postgresConfig } from '../src/server/postgres-config';

// Explicit migration into an EMPTY PostgreSQL schema. Source SQLite is read-only.
async function main(){
  if(!process.env.DATABASE_URL?.startsWith('postgres'))throw new Error('Set DATABASE_URL to the target PostgreSQL database.');
  const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite');
  const source=new DatabaseSync(path.resolve(process.env.SQLITE_PATH||'crm.db'),{readOnly:true});
  const pool=new Pool({...postgresConfig(),max:1,connectionTimeoutMillis:15000,keepAlive:true});const client=await pool.connect();
  let connectionError:Error|undefined;
  client.on('error',error=>{connectionError=error;});
  try{
    await client.query('BEGIN');
    const existing=await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename = ANY($1::text[])",[Object.keys(schema)]);
    if(existing.rowCount)throw new Error('Target already contains CRM tables. Migration stopped without changing data. Use an empty database or schema.');
    const sql=readFileSync(path.resolve('src/server/postgres.sql'),'utf8');
    const at=sql.indexOf('ALTER TABLE');
    await client.query(at<0?sql:sql.slice(0,at));
    for(const [table,columns]of Object.entries(schema)){
      if(connectionError)throw connectionError;
      let rows:Record<string,unknown>[];try{rows=source.prepare(`SELECT * FROM "${table}"`).all();}catch{console.log(`Skipping missing legacy table: ${table}`);continue;}
      if(rows.length){
        const keys=Object.keys(rows[0]).filter(k=>k in columns);
        const batchSize=Math.max(1,Math.min(500,Math.floor(60000/keys.length)));
        for(let offset=0;offset<rows.length;offset+=batchSize){
          const batch=rows.slice(offset,offset+batchSize);
          const values=batch.flatMap(row=>keys.map(k=>{const col=(columns as Record<string,{type:string}>)[k];return row[k]==null?null:col.type==='BOOLEAN'?Boolean(row[k]):row[k];}));
          const tuples=batch.map((_,rowIndex)=>`(${keys.map((_,columnIndex)=>`$${rowIndex*keys.length+columnIndex+1}`).join(',')})`);
          await client.query(`INSERT INTO "${table}" (${keys.map(k=>`"${k}"`).join(',')}) VALUES ${tuples.join(',')}`,values);
        }
      }
      const count=Number((await client.query(`SELECT COUNT(*) AS count FROM "${table}"`)).rows[0].count);
      if(count!==rows.length)throw new Error(`Row count mismatch for ${table}`);
      console.log(`${table}: verified ${count} records`);
    }
    if(at>=0)await client.query(sql.slice(at));
    await client.query('COMMIT');console.log('Migration verified and committed. Source database unchanged. Uploaded files require a separate storage transfer.');
  }catch(e){try{await client.query('ROLLBACK');}catch{}throw e;}finally{source.close();client.release();await pool.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
