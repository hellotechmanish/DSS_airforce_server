// const mongoose = require("mongoose");

// const DeviceMsgSchema = new mongoose.Schema({
//     deviceId: { type: mongoose.Types.ObjectId, required: true, ref: "Device" },
//     msg: {type: Object},
//     date: { type: String, required: true },
//     time: {type: String, required: true},
//     dateAndTime: {type: String},
//     lastSavedTime: { type: Number, default: 0 },
// },
// {
//   timestamps: true
// }
// );

// const DeviceMsg = mongoose.model("DeviceMsg", DeviceMsgSchema);

// module.exports = DeviceMsg;

require("dotenv").config();
const mongoose = require("mongoose");

const DeviceMsgSchema = new mongoose.Schema(
  {
    deviceId: { type: mongoose.Types.ObjectId, required: true, ref: "Device" },
    msg: { type: Object },
    date: { type: String, required: true },
    time: { type: String, required: true },
    dateAndTime: { type: String },
    lastSavedTime: { type: Number, default: 0 },
  },
  {
    timestamps: true,
  },
);

// .env se seconds lein, agar env me na ho to default 86400 (24 hours) rahega
const ttlSeconds = Number(process.env.DEVICE_MSG_TTL_SECONDS) || 86400;

DeviceMsgSchema.index({ createdAt: 1 }, { expireAfterSeconds: ttlSeconds });

const DeviceMsg = mongoose.model("DeviceMsg", DeviceMsgSchema);

module.exports = DeviceMsg;
