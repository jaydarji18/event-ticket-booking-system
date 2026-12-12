import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT) || 5432,
});

pool.connect((err, client, release) => {
    if (err) {
        console.error('Error acquiring PostgreSQL client:', err.stack);
    } else {
        console.log('Connected to PostgreSQL database successfully');
        release();
    }
});

export default pool;