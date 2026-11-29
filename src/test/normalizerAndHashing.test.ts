import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { normalizeAndPrepareUserField, sha256Hex } from '../engine/normalizer';
import { maskValueForField } from '../engine/redaction';

function nodeSha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

describe('Identifier Normalization, SHA-256 Hashing & Redaction Engine', () => {
  it('matches known SHA-256 test vectors via Web Crypto API', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(await sha256Hex('john.smith@meridian.example')).toBe(
      nodeSha256('john.smith@meridian.example')
    );
  });

  it('normalizes and hashes email addresses and rejects malformed emails', async () => {
    const valid = await normalizeAndPrepareUserField('em', '  Elena.Rostova@Meridian.Example  ');
    expect(valid.valid).toBe(true);
    expect(valid.wasHashed).toBe(true);
    expect(valid.normalized).toBe('elena.rostova@meridian.example');
    expect(valid.outputValue).toBe(nodeSha256('elena.rostova@meridian.example'));

    const invalid = await normalizeAndPrepareUserField('em', 'not-an-email@@bad');
    expect(invalid.valid).toBe(false);
    expect(invalid.errorCode).toBe('INVALID_EMAIL');
  });

  it('normalizes phone numbers per Meta rules, enforces country codes, and strips leading zeros', async () => {
    const intl = await normalizeAndPrepareUserField('ph', '+1 (555) 014-2201');
    expect(intl.valid).toBe(true);
    expect(intl.normalized).toBe('15550142201');
    expect(intl.outputValue).toBe(nodeSha256('15550142201'));

    const doubleZero = await normalizeAndPrepareUserField('ph', '0049 (0)30 5550188');
    expect(doubleZero.valid).toBe(true);
    expect(doubleZero.normalized).toBe('490305550188');

    // Local 10-digit number without country code fails unless fallback code is configured
    const missingCc = await normalizeAndPrepareUserField('ph', '555-019-4412');
    expect(missingCc.valid).toBe(false);
    expect(missingCc.errorCode).toBe('PHONE_MISSING_COUNTRY_CODE');

    const withFallbackCc = await normalizeAndPrepareUserField('ph', '555-019-4412', {
      defaultPhoneCountryCode: '1',
    });
    expect(withFallbackCc.valid).toBe(true);
    expect(withFallbackCc.normalized).toBe('15550194412');
    expect(withFallbackCc.outputValue).toBe(nodeSha256('15550194412'));

    const withLetters = await normalizeAndPrepareUserField('ph', '+1 555-014-2201 ext 9');
    expect(withLetters.valid).toBe(false);
    expect(withLetters.errorCode).toBe('INVALID_PHONE_CHARACTERS');
  });

  it('normalizes names, gender, DOB, city, state, postal code (preserving leading zeros & US ZIP+4), and ISO country', async () => {
    const fn = await normalizeAndPrepareUserField('fn', '  Zoë-Marie ');
    expect(fn.normalized).toBe('zoëmarie');
    expect(fn.outputValue).toBe(nodeSha256('zoëmarie'));

    const ln = await normalizeAndPrepareUserField('ln', "O'Connor");
    expect(ln.normalized).toBe('oconnor');

    const ge = await normalizeAndPrepareUserField('ge', 'Female');
    expect(ge.normalized).toBe('f');
    expect(ge.outputValue).toBe(nodeSha256('f'));

    const badGe = await normalizeAndPrepareUserField('ge', 'unknown_value');
    expect(badGe.isEmpty).toBe(false);
    expect(badGe.valid).toBe(false);

    const db = await normalizeAndPrepareUserField('db', '1988-07-24');
    expect(db.normalized).toBe('19880724');
    expect(db.outputValue).toBe(nodeSha256('19880724'));

    const badDb = await normalizeAndPrepareUserField('db', '1988-02-30');
    expect(badDb.valid).toBe(false);

    const ct = await normalizeAndPrepareUserField('ct', 'New York, NY');
    expect(ct.normalized).toBe('newyorkny');

    const st = await normalizeAndPrepareUserField('st', 'California');
    expect(st.normalized).toBe('ca');

    // Leading zero US ZIP + US ZIP+4 + UK postcode
    const zpLeadingZero = await normalizeAndPrepareUserField('zp', '02138');
    expect(zpLeadingZero.normalized).toBe('02138');
    expect(zpLeadingZero.outputValue).toBe(nodeSha256('02138'));

    const zpPlus4 = await normalizeAndPrepareUserField('zp', '94043-1351');
    expect(zpPlus4.normalized).toBe('94043');

    const zpUk = await normalizeAndPrepareUserField('zp', 'W1J 7DZ');
    expect(zpUk.normalized).toBe('w1j7dz');

    const country = await normalizeAndPrepareUserField('country', 'United Kingdom');
    expect(country.normalized).toBe('gb');
    expect(country.outputValue).toBe(nodeSha256('gb'));

    const badCountry = await normalizeAndPrepareUserField('country', 'Atlantis');
    expect(badCountry.valid).toBe(false);
  });

  it('prevents double-hashing of already-hashed 64-char hex values and enforces alreadyHashed flag', async () => {
    const existingDigest = nodeSha256('alice@company.example').toUpperCase();
    const res = await normalizeAndPrepareUserField('em', existingDigest);
    expect(res.valid).toBe(true);
    expect(res.wasAlreadyHashed).toBe(true);
    expect(res.wasHashed).toBe(false);
    expect(res.outputValue).toBe(existingDigest.toLowerCase());

    const invalidMarkedHashed = await normalizeAndPrepareUserField('em', 'raw@company.example', {
      columnMarkedAlreadyHashed: true,
    });
    expect(invalidMarkedHashed.valid).toBe(false);
    expect(invalidMarkedHashed.errorCode).toBe('INVALID_PREHASHED_SHA256');
  });

  it('never hashes Meta non-hashable identifiers and preserves case-sensitive fbc click IDs', async () => {
    const fbcRaw = 'fb.1.1732800000.IwAR2AbCdEfGhIjKlMnOpQrStUvWxYz';
    const fbcRes = await normalizeAndPrepareUserField('fbc', fbcRaw);
    expect(fbcRes.valid).toBe(true);
    expect(fbcRes.wasHashed).toBe(false);
    expect(fbcRes.outputValue).toBe(fbcRaw);

    const leadRes = await normalizeAndPrepareUserField('lead_id', '912345678901234');
    expect(leadRes.valid).toBe(true);
    expect(leadRes.wasHashed).toBe(false);
    expect(leadRes.outputValue).toBe('912345678901234');

    const ipRes = await normalizeAndPrepareUserField('client_ip_address', '192.0.2.44');
    expect(ipRes.valid).toBe(true);
    expect(ipRes.wasHashed).toBe(false);
    expect(ipRes.outputValue).toBe('192.0.2.44');

    // Hashing a non-hashable field is flagged as an error
    const accidentallyHashedLead = await normalizeAndPrepareUserField(
      'lead_id',
      nodeSha256('912345678901234')
    );
    expect(accidentallyHashedLead.valid).toBe(false);
    expect(accidentallyHashedLead.errorCode).toBe('NON_HASHABLE_FIELD_HASHED');
  });

  it('masks sensitive PII in diagnostic previews', () => {
    expect(maskValueForField('elena.rostova@meridian.example', 'em')).not.toContain('elena.rostova');
    expect(maskValueForField('+1 555-014-2201', 'ph')).not.toContain('555');
    expect(maskValueForField('CUST-00101', 'external_id')).not.toContain('0010');
  });
});
