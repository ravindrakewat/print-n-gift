/**
 * Safety guard for the legacy test scripts in this folder. Several of them wipe collections
 * (e.g. Order.deleteMany({})). This guard makes mongoose refuse any database other than an
 * ephemeral in-memory server (127.0.0.1 on a random port), so a script can never touch a real
 * database, even if the in-memory server fails to start and the script falls back to MONGO_URI.
 */
const mongoose = require('mongoose');

const isEphemeral = (uri) => {
  const m = /^mongodb:\/\/127\.0\.0\.1:(\d+)\//.exec(String(uri || ''));
  return Boolean(m) && m[1] !== '27017';
};

const guard = (original) =>
  function guardedConnect(uri, ...rest) {
    if (!isEphemeral(uri)) {
      throw new Error('[testDbGuard] Refusing to run tests against a non-ephemeral database. Use the in-memory MongoDB server.');
    }
    return original.call(this, uri, ...rest);
  };

mongoose.connect = guard(mongoose.connect);
mongoose.createConnection = guard(mongoose.createConnection);

module.exports = { isEphemeral };
