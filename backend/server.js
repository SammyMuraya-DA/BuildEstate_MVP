import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const MAX_RETRIES = 3;
const RETRY_DELAY = 5000;

const connectdb = async (retryCount = 0) => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI environment variable is not defined');
    }

    const conn = await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      retryWrites: true,
      w: 'majority'
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    console.log(`📊 Database: ${conn.connection.name}`);
    
    mongoose.connection.on('error', (err) => {
      console.error('❌ MongoDB connection error:', err.message);
    });

    mongoose.connection.on('disconnected', () => {
      console.log('⚠️  MongoDB disconnected');
    });

    mongoose.connection.on('reconnected', () => {
      console.log('🔄 MongoDB reconnected');
    });

    return conn;
  } catch (error) {
    console.error(`❌ MongoDB Connection Error (Attempt ${retryCount + 1}/${MAX_RETRIES}):`, error.message);
    
    if (error.message.includes('whitelist')) {
      console.log('💡 Your IP needs to be whitelisted in MongoDB Atlas');
      console.log('📋 Go to: MongoDB Atlas → Network Access → Add IP Address');
    }
    
    if (retryCount < MAX_RETRIES - 1) {
      console.log(`🔄 Retrying in ${RETRY_DELAY/1000} seconds...`);
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
      return connectdb(retryCount + 1);
    } else {
      const errorMsg = `❌ Max retries reached. Could not connect to MongoDB.`;
      console.error(errorMsg);
      console.log('⚠️  Starting server in degraded mode');
      throw new Error(errorMsg);
    }
  }
};

const gracefulShutdown = async () => {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log('✅ MongoDB connection closed gracefully');
    }
  } catch (err) {
    console.error('❌ Error closing MongoDB connection:', err.message);
  }
};

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);

mongoose.set('strictQuery', true);

export default connectdb;