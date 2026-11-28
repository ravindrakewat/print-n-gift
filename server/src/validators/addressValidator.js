const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');

const PINCODE_REGEX = /^\d{6}$/; // Standard 6-digit Indian Pincode
const PHONE_REGEX = /^[6-9]\d{9}$/; // 10-digit Indian mobile number

const REQUIRED_TEXT = { fullName: 'Full name', addressLine1: 'Address Line 1', city: 'City', state: 'State' };
const OPTIONAL_TEXT = { addressLine2: 'Address Line 2', area: 'Area', landmark: 'Landmark', country: 'Country' };
const MAX_LENGTH = 200;

/** Strip spaces, dashes and a leading +91 / 0 so "+91 98765-43210" validates. */
const normalizePhone = (phone) => phone.replace(/[\s-]/g, '').replace(/^(\+91|0091|0)(?=\d{10}$)/, '');

/**
 * Validate an address body. In `partial` mode (updates) only the fields present are checked,
 * but each present field must still be valid. Normalised values are written back to req.body.
 */
const buildAddressValidator = ({ partial }) => (req, res, next) => {
  const body = req.body || {};
  const errors = [];

  for (const [field, label] of Object.entries(REQUIRED_TEXT)) {
    const value = body[field];
    if (value === undefined && partial) continue;
    if (typeof value !== 'string' || value.trim().length === 0) errors.push(`${label} is required`);
    else if (value.trim().length > MAX_LENGTH) errors.push(`${label} must be at most ${MAX_LENGTH} characters`);
  }

  for (const [field, label] of Object.entries(OPTIONAL_TEXT)) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string') errors.push(`${label} must be text`);
    else if (value.trim().length > MAX_LENGTH) errors.push(`${label} must be at most ${MAX_LENGTH} characters`);
  }

  if (body.phone !== undefined || !partial) {
    if (typeof body.phone !== 'string' || !PHONE_REGEX.test(normalizePhone(body.phone))) {
      errors.push('A valid 10-digit mobile number is required');
    } else {
      body.phone = normalizePhone(body.phone);
    }
  }

  if (body.pincode !== undefined || !partial) {
    if (typeof body.pincode !== 'string' && typeof body.pincode !== 'number') {
      errors.push('Valid 6-digit Indian pincode is required');
    } else if (!PINCODE_REGEX.test(String(body.pincode).trim())) {
      errors.push('Valid 6-digit Indian pincode is required');
    } else {
      body.pincode = String(body.pincode).trim();
    }
  }

  if (body.isDefault !== undefined && typeof body.isDefault !== 'boolean') {
    errors.push('isDefault must be true or false');
  }

  if (errors.length > 0) {
    return next(new ApiError(400, 'Address Validation Error', errors));
  }
  next();
};

const validateAddress = buildAddressValidator({ partial: false });
const validateAddressUpdate = buildAddressValidator({ partial: true });

const validateObjectId = (paramName = 'id') => (req, res, next) => {
  const id = req.params[paramName];
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    return next(new ApiError(400, `Invalid ID format for parameter: ${paramName}`));
  }
  next();
};

module.exports = {
  validateAddress,
  validateAddressUpdate,
  validateObjectId,
};
