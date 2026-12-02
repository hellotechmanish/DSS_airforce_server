const mongoose = require("mongoose");
const User = require("../models/user");
const testUsers = require("../models/test_users.json");

const seedDefaultUser = async () => {
  try {
    const userCount = await User.countDocuments();

    if (userCount > 0) {
      console.log("[ Users already exist in DB — skipping default seed ]");
      return;
    }

    if (!Array.isArray(testUsers) || testUsers.length === 0) {
      console.warn("[ No default user found in models/test_users.json ]");
      return;
    }

    const rawUser = testUsers[0];

    // Normalize MongoDB Extended JSON ($oid / $date) if present
    const userDoc = {
      ...rawUser,
      _id: rawUser._id?.$oid
        ? new mongoose.Types.ObjectId(rawUser._id.$oid)
        : rawUser._id,
      createdAt: rawUser.createdAt?.$date
        ? new Date(rawUser.createdAt.$date)
        : new Date(),
      updatedAt: rawUser.updatedAt?.$date
        ? new Date(rawUser.updatedAt.$date)
        : new Date(),
    };

    // Use collection.insertOne so pre('save') does not re-hash the already-hashed password
    await User.collection.insertOne(userDoc);
    console.log(`[ Default admin user "${userDoc.uid}" seeded successfully ]`);
  } catch (err) {
    console.error("Failed to seed default user:", err.message);
  }
};

const connectDB = async () => {
  try {
    mongoose.set("strictQuery", true);

    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 5000,
    });

    console.log("[ MongoDB connected successfully ]");

    // Ensure at least 1 user exists so login works
    await seedDefaultUser();
  } catch (err) {
    console.error("Database connection failed:", err.message);
    process.exit(1); // stop app if DB fails
  }
};

module.exports = connectDB;
