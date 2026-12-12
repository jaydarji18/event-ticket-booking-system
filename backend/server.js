import dotenv from 'dotenv';
import app from './app.js';

dotenv.config({ quiet: true });

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

export default app;
