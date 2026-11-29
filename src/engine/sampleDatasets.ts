import Papa from 'papaparse';
import { parseDelimitedText } from './csvParser';
import type { ParsedDataset } from './types';

function formatRecentDateIso(nowMs: number, daysAgo: number, timeStr: string): string {
  const d = new Date(nowMs - daysAgo * 86_400_000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${timeStr}`;
}

export type SamplePresetKey = 'mixed_diagnostic' | 'clean_pos_batch';

/**
 * Generates a realistic synthetic CRM/POS offline conversion CSV with zero real PII
 * (.example domains and 555-01xx synthetic numbers only).
 *
 * Demonstrates:
 * - Valid Purchase & Lead events across multiple non-web action sources
 * - Unicode names ("Zoë Müller", "José García") & leading-zero US postal codes ("02138", "07030")
 * - Quoted commas in CRM notes/product names
 * - Missing required fields, invalid email, phone missing country code, invalid date,
 *   ambiguous regional date (03/04/2026), duplicate event_id, invalid currency, invalid purchase value,
 *   stale >7-day timestamp warning, and unmapped optional CRM notes column.
 */
export function buildSampleCsvText(
  preset: SamplePresetKey = 'mixed_diagnostic',
  nowMs = Date.now()
): string {
  const d1 = formatRecentDateIso(nowMs, 1, '14:22:10');
  const d2 = formatRecentDateIso(nowMs, 2, '09:45:00');
  const d3 = formatRecentDateIso(nowMs, 2, '16:10:30');
  const d4 = formatRecentDateIso(nowMs, 3, '11:05:00');
  const dStale = formatRecentDateIso(nowMs, 12, '10:15:00');

  const fields = [
    'event_id',
    'event_name',
    'action_source',
    'event_time',
    'email',
    'phone',
    'first_name',
    'last_name',
    'zip_code',
    'country',
    'external_id',
    'lead_id',
    'value',
    'currency',
    'order_id',
    'content_name',
    'crm_sales_rep_note',
  ];

  if (preset === 'clean_pos_batch') {
    const cleanData = [
      [
        'evt_pos_9001',
        'Purchase',
        'physical_store',
        d1,
        'alicia.vance@northwind.example',
        '+1 (555) 010-2041',
        'Alicia',
        'Vance',
        '02138',
        'US',
        'CRM-00481',
        '',
        '245.00',
        'USD',
        'ORD-9001',
        'Annual Showroom Package, Tier A',
        'Walk-in flagship checkout, Boston',
      ],
      [
        'evt_call_9002',
        'Purchase',
        'phone_call',
        d2,
        'zoe.mueller@alpine-retail.example',
        '+49 30 5550142',
        'Zoë',
        'Müller',
        '10115',
        'DE',
        'CRM-00482',
        '',
        '189.50',
        'EUR',
        'ORD-9002',
        'Inbound Consult Bundle',
        'Phone order closed by DACH desk',
      ],
      [
        'evt_crm_9003',
        'Lead',
        'system_generated',
        d3,
        'marcus.chen@harbor.example',
        '+1-555-012-8830',
        'Marcus',
        'Chen',
        '07030',
        'US',
        'CRM-00483',
        '884920113456789',
        '',
        '',
        '',
        'Enterprise Demo Qualified',
        'CRM lifecycle stage moved to SQL',
      ],
      [
        'evt_msg_9004',
        'Purchase',
        'business_messaging',
        d4,
        'claire.dubois@atelier.example',
        '+44 20 7946 0192',
        'Claire',
        'Dubois',
        'W1J 7DZ',
        'GB',
        'CRM-00484',
        '',
        '95.00',
        'GBP',
        'ORD-9004',
        'WhatsApp Concierge Order',
        'Paid invoice link in thread',
      ],
    ];

    return Papa.unparse({ fields, data: cleanData }, { quotes: true, newline: '\r\n' });
  }

  const mixedData = [
    // Row 1: Valid Purchase (physical_store, leading zero ZIP 02138, quoted comma in product & note)
    [
      'evt_crm_1001',
      'Purchase',
      'physical_store',
      d1,
      'Elena.Rostova@meridian.example',
      '+1 (555) 014-2201',
      'Elena',
      'Rostova',
      '02138',
      'US',
      'CUST-00101',
      '',
      '320.00',
      'USD',
      'INV-1001',
      'Pro Studio Kit, Gen 2',
      'Cambridge store register #2, paid card',
    ],
    // Row 2: Valid Purchase with Unicode name & European phone/currency
    [
      'evt_crm_1002',
      'Purchase',
      'phone_call',
      d2,
      'zoe.mueller@nordic.example',
      '+49 30 5550188',
      'Zoë',
      'Müller',
      '10115',
      'DE',
      'CUST-00102',
      '',
      '149.95',
      'EUR',
      'INV-1002',
      'Consulting Retainer',
      'Inbound sales call',
    ],
    // Row 3: Valid Lead with non-hashable Meta lead_id + leading zero NJ ZIP
    [
      'evt_crm_1003',
      'Lead',
      'system_generated',
      d3,
      'jose.garcia@solaris.example',
      '+1 555-017-9934',
      'José',
      'García',
      '07030',
      'US',
      'CUST-00103',
      '912345678901234',
      '',
      '',
      '',
      'Qualified B2B Lead',
      'Qualified in CRM pipeline',
    ],
    // Row 4: Valid with Warning (>7 days old event_time — triggers Meta 7-day CAPI batch warning)
    [
      'evt_crm_1004',
      'Purchase',
      'email',
      dStale,
      'hannah.abbott@clover.example',
      '+44 20 7946 0155',
      'Hannah',
      'Abbott',
      'SW1A 1AA',
      'GB',
      'CUST-00104',
      '',
      '78.00',
      'GBP',
      'INV-1004',
      'Email Renewal Plan',
      'Back-office invoice reconciled late',
    ],
    // Row 5: Duplicate event_id (matches Row 1 evt_crm_1001 -> excluded by duplicate policy)
    [
      'evt_crm_1001',
      'Purchase',
      'physical_store',
      d1,
      'Elena.Rostova@meridian.example',
      '+1 (555) 014-2201',
      'Elena',
      'Rostova',
      '02138',
      'US',
      'CUST-00101',
      '',
      '320.00',
      'USD',
      'INV-1001',
      'Pro Studio Kit, Gen 2',
      'Accidental duplicate POS export line',
    ],
    // Row 6: Error — Phone missing country code & invalid email syntax
    [
      'evt_crm_1006',
      'Purchase',
      'chat',
      d2,
      'devon.park@@broken-domain',
      '555-019-4412',
      'Devon',
      'Park',
      '94107',
      'US',
      '',
      '',
      '64.00',
      'USD',
      'INV-1006',
      'Starter Add-on',
      'Live chat order with broken contact info',
    ],
    // Row 7: Error — Ambiguous slash date (03/04/2026 could be March 4 or April 3)
    [
      'evt_crm_1007',
      'Lead',
      'business_messaging',
      '03/04/2026 11:30:00',
      'priya.nair@vanguard.example',
      '+1 555-013-7721',
      'Priya',
      'Nair',
      '10001',
      'US',
      'CUST-00107',
      '',
      '',
      '',
      '',
      'WhatsApp Inquiry',
      'Exported from regional spreadsheet without ISO date',
    ],
    // Row 8: Error — Invalid purchase value, invalid currency code, and missing event date
    [
      'evt_crm_1008',
      'Purchase',
      'physical_store',
      '',
      'liam.oconnor@emerald.example',
      '+353 1 555 0164',
      'Liam',
      "O'Connor",
      'D02 X285',
      'IE',
      'CUST-00108',
      '',
      'TBD',
      'EURO',
      'INV-1008',
      'Custom Hardware Quote',
      'Incomplete POS draft export',
    ],
  ];

  return Papa.unparse({ fields, data: mixedData }, { quotes: true, newline: '\r\n' });
}

export function loadSampleDataset(
  preset: SamplePresetKey = 'mixed_diagnostic',
  nowMs = Date.now()
): ParsedDataset {
  const csvText = buildSampleCsvText(preset, nowMs);
  const byteLen = new TextEncoder().encode(csvText).byteLength;
  const fileName =
    preset === 'clean_pos_batch'
      ? 'sample-clean-offline-pos-events.csv'
      : 'sample-crm-offline-conversions.csv';

  return parseDelimitedText(csvText, {
    fileName,
    fileSizeBytes: byteLen,
    hasUtf8Bom: false,
    isSampleDataset: true,
    datasetId: `sample_${preset}_${nowMs}`,
  });
}
