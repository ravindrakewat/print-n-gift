/**
 * Set (or create) admin accounts in the database named by MONGO_URI / MONGO_DB_NAME.
 *
 * Usage:
 *   node src/utils/syncAdmins.js <password> <email> [email...]
 *
 * The password must be at least 12 characters and is never printed.
 * For a single account, `npm run create:admin` does the same job.
 */
const mongoose = require('mongoose');
require('dotenv').config();
const { User } = require('../models');

async function run() {
  const [password, ...emails] = process.argv.slice(2);
  if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI in the environment.');
  if (!password || password.length < 12) throw new Error('Pass a password of at least 12 characters as the first argument.');
  if (emails.length === 0) throw new Error('Pass at least one admin email after the password.');

  await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'print_n_gift_db' });

  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    let user = await User.findOne({ email });
    if (!user) {
      user = new User({ firstName: 'Store', lastName: 'Admin', email, phone: '0000000000' });
    }
    user.password = password; // hashed by the User pre-save hook
    user.role = 'admin';
    user.isActive = true;
    user.isVerified = true;
    await user.save();
    console.log(`${email}: saved as admin`);
  }
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
