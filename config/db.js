const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");
const User = require("../models/user");

const seedUsersIfEmpty = async () => {
  const userCount = await User.countDocuments();
  if (userCount > 0) return;

  const usersPath = path.join(__dirname, "../models/test_users.json");
  const users = JSON.parse(fs.readFileSync(usersPath, "utf8")).map((user) => ({
    ...user,
    _id: user._id?.$oid ? new mongoose.Types.ObjectId(user._id.$oid) : user._id,
    createdAt: user.createdAt?.$date
      ? new Date(user.createdAt.$date)
      : user.createdAt,
    updatedAt: user.updatedAt?.$date
      ? new Date(user.updatedAt.$date)
      : user.updatedAt,
  }));

  if (users.length > 0) {
    await User.collection.insertMany(users);
    console.log(`[->] Seeded ${users.length} user(s) from test_users.json`);
  }
};

const connectDB = async () => {
  try {
    // Falls back to a local string if MONGO_URI is missing in .env
    const conn = await mongoose.connect(
      process.env.MONGO_URI || "mongodb://localhost:27017/dss_airforce",
    );
    console.log(`[->] MongoDB Connected: ${conn.connection.host}`);
    await seedUsersIfEmpty();
  } catch (error) {
    console.error(`[X] Database connection failed: ${error.message}`);
    process.exit(1); // Exit process with failure
  }
};

module.exports = connectDB;
