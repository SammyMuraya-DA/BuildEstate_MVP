import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const connectdb = async () => {
  try {
    // Try different possible environment variable names
    const mongoUri = process.env.MONGO_URI || 
                    process.env.MONGODB_URI || 
                    process.env.MONGO_URL || 
                    process.env.MONGODB_URL;
    
    if (!mongoUri) {
      console.error('❌ No MongoDB connection string found!');
      console.log('💡 Please set one of these in your .env file:');
      console.log('   MONGO_URI, MONGODB_URI, MONGO_URL, or MONGODB_URL');
      console.log('');
      console.log('Format should be:');
      console.log('mongodb+srv://username:password@cluster.mongodb.net/dbname');
      process.exit(1);
    }

    console.log('🔗 Attempting to connect to MongoDB...');
    
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 30000, // Increased to 30 seconds
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
      family: 4 // Force IPv4
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    
    // Test the connection
    const db = mongoose.connection.db;
    const collections = await db.listCollections().toArray();
    console.log(`📊 Database has ${collections.length} collections`);
    
    return conn;
  } catch (error) {
    console.error(`❌ MongoDB Connection Failed: ${error.message}`);
    console.log('');
    console.log('🔍 TROUBLESHOOTING GUIDE:');
    console.log('==========================');
    
    if (error.message.includes('Authentication failed')) {
      console.log('1. ❌ WRONG CREDENTIALS');
      console.log('   • Check your MongoDB Atlas username and password');
      console.log('   • Make sure special characters in password are URL encoded');
      console.log('   • Example: replace "@" with "%40", replace " " with "%20"');
    }
    
    if (error.message.includes('ENOTFOUND') || error.message.includes('ETIMEDOUT')) {
      console.log('2. 🌐 NETWORK ISSUE');
      console.log('   • Check your internet connection');
      console.log('   • Try: ping cluster.mongodb.net');
      console.log('   • Your IP might not be whitelisted in MongoDB Atlas');
    }
    
    if (error.message.includes('500')) {
      console.log('3. 🛠️ MONGODB ATLAS SERVER ERROR');
      console.log('   • Check MongoDB Atlas status: status.mongodb.com');
      console.log('   • Verify your cluster is running');
      console.log('   • Make sure you have database access permissions');
    }
    
    console.log('');
    console.log('📝 QUICK FIXES:');
    console.log('   • Whitelist IP in MongoDB Atlas: 0.0.0.0/0 (temporarily)');
    console.log('   • Reset database user password in MongoDB Atlas');
    console.log('   • Create new connection string from MongoDB Atlas');
    console.log('');
    console.log('🔄 Retrying connection in 10 seconds...');
    
    // Wait 10 seconds then retry
    setTimeout(() => connectdb(), 10000);
    return null;
  }
};

export default connectdb;
