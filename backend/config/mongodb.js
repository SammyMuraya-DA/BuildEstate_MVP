import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import compression from 'compression';
import mongoose from 'mongoose';
import connectdb from './config/mongodb.js';
import { trackAPIStats } from './middleware/statsMiddleware.js';
import propertyrouter from './routes/ProductRouter.js';
import userrouter from './routes/UserRoute.js';
import formrouter from './routes/formrouter.js';
import newsrouter from './routes/newsRoute.js';
import appointmentRouter from './routes/appointmentRoute.js';
import adminRouter from './routes/adminRoute.js';
import propertyRoutes from './routes/propertyRoutes.js';
import getStatusPage from './serverweb.js';
import { callMoonbeamContract } from './services/moonbeamService.js';
import os from 'os';

dotenv.config();

const app = express();

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
} else {
  app.set('trust proxy', 'loopback');
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 500 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
  skip: (req, res) => {
    if (req.path === '/status' || req.path === '/' || req.path === '/health') return true;
    return process.env.NODE_ENV === 'development' && res.statusCode < 400;
  },
  keyGenerator: (req) => {
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded && process.env.NODE_ENV === 'production') {
      return forwarded.split(',')[0].trim();
    }
    return req.ip;
  }
});

app.use(limiter);
app.use(helmet({
  contentSecurityPolicy: process.env.NODE_ENV === 'production' ? {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:", "http:"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
    },
  } : false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: process.env.NODE_ENV === 'production' ? 'same-site' : 'cross-origin' }
}));

app.use(compression());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(trackAPIStats);

const allowedOrigins = [
  'http://localhost:4000',
  'http://localhost:5174',
  'http://localhost:5173',
  'https://buildestate.vercel.app',
  'https://real-estate-website-admin.onrender.com',
  'https://real-estate-website-backend-zfu7.onrender.com',
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) === -1) {
      const msg = `The CORS policy for this site does not allow access from the specified Origin: ${origin}`;
      return callback(new Error(msg), false);
    }
    return callback(null, true);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH', 'HEAD'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
}));

app.options('*', cors());
app.use('/api/products', propertyrouter);
app.use('/api/users', userrouter);
app.use('/api/forms', formrouter);
app.use('/api/news', newsrouter);
app.use('/api/appointments', appointmentRouter);
app.use('/api/admin', adminRouter);
app.use('/api', propertyRoutes);

app.get('/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState;
  const healthCheck = {
    status: dbStatus === 1 ? 'OK' : 'DEGRADED',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    database: dbStatus === 1 ? 'connected' : 'disconnected',
    environment: process.env.NODE_ENV || 'development'
  };
  const statusCode = healthCheck.database === 'connected' ? 200 : 503;
  res.status(statusCode).json(healthCheck);
});

app.get('/status', (req, res) => {
  const dbStatus = mongoose.connection.readyState;
  res.status(200).json({ 
    status: dbStatus === 1 ? 'OK' : 'DEGRADED',
    time: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    database: dbStatus === 1 ? 'connected' : 'disconnected'
  });
});

app.get('/', (req, res) => {
  try {
    res.setHeader('Content-Type', 'text/html');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(getStatusPage());
  } catch (error) {
    console.error('Error serving home page:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.use((err, req, res, next) => {
  console.error('Error:', err);
  const statusCode = err.status || 500;
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal server error',
    statusCode,
    timestamp: new Date().toISOString()
  });
});

app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
    statusCode: 404,
    timestamp: new Date().toISOString()
  });
});

const startServer = async () => {
  try {
    console.log('Starting server initialization...');
    
    let dbConnected = false;
    try {
      await connectdb();
      console.log('Database connection established');
      dbConnected = true;
      
      if (process.env.ENABLE_MOONBEAM_SERVICE === 'true') {
        console.log('Initializing Moonbeam service...');
        callMoonbeamContract().catch(err => {
          console.warn('Moonbeam service initialization failed:', err.message);
        });
      }
    } catch (dbError) {
      console.error('Database connection failed:', dbError.message);
      console.log('Starting server in degraded mode without database...');
      app.locals.degradedMode = true;
    }
    
    const port = process.env.PORT || 4000;
    
    let networkIp = 'localhost';
    try {
      const interfaces = os.networkInterfaces();
      for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
          if (iface.family === 'IPv4' && !iface.internal) {
            networkIp = iface.address;
            break;
          }
        }
        if (networkIp !== 'localhost') break;
      }
    } catch (error) {
      // Ignore
    }
    
    const server = app.listen(port, '0.0.0.0', () => {
      console.log(`Server running on port ${port}`);
      console.log(`Local: http://localhost:${port}`);
      console.log(`Network: http://${networkIp}:${port}`);
      console.log(`Database: ${dbConnected ? 'Connected' : 'Degraded Mode'}`);
    });
    
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`Port ${port} is already in use`);
      } else if (error.code === 'EACCES') {
        console.error(`Permission denied for port ${port}`);
      }
      process.exit(1);
    });
    
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export default app;