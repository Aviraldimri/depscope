require('dotenv').config();
const dns = require('node:dns');
const app = require('./app');
const connectDB = require('./config/db');

// Atlas "mongodb+srv://" URLs need a DNS SRV lookup. Some ISP DNS servers refuse those
// lookups from Node on Windows (error: querySrv ECONNREFUSED), so use public DNS servers.
// Override with DNS_SERVERS=1.2.3.4,5.6.7.8 in .env if needed.
const dnsServers = (process.env.DNS_SERVERS || '8.8.8.8,1.1.1.1').split(',').map((s) => s.trim());
dns.setServers(dnsServers);

const PORT = process.env.PORT || 5000;

connectDB(process.env.MONGO_URI)
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
