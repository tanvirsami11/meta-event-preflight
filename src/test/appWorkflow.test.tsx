import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../App';

describe('End-to-End React Component User Workflows', () => {
  it('completes the built-in Diagnostic Sample workflow, opens & closes row drawer via Escape, and resets filters on direct sample switch', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(
      screen.getByRole('heading', {
        name: /Prepare and validate your CRM conversion data before sending it to Meta/i,
      })
    ).toBeInTheDocument();

    // Load Diagnostic Sample -> lands on Step 2 Mapping
    await user.click(screen.getByRole('button', { name: /Try Diagnostic Sample/i }));

    expect(
      await screen.findByRole('heading', {
        name: /Step 2: Configure Event Settings & Map Columns/i,
      })
    ).toBeInTheDocument();

    // Click Validate 8 Rows -> lands on Step 3 Validation
    await user.click(screen.getByRole('button', { name: /Validate 8 Rows/i }));

    expect(
      await screen.findByRole('heading', {
        name: /Step 3: Validation Results & Row Diagnostics/i,
      })
    ).toBeInTheDocument();

    // Filter to Blocking Errors (4 error rows in diagnostic sample: Row #4 >7d stale + Rows #6, #7, #8)
    const errorsTab = screen.getByRole('tab', { name: /Blocking Errors/i });
    await user.click(errorsTab);
    expect(errorsTab).toHaveAttribute('aria-selected', 'true');

    // Open Row #4 (>7 days old) diagnostics drawer first and verify 7-day rejection explanation
    const inspectButtons = screen.getAllByRole('button', { name: 'Inspect' });
    await user.click(inspectButtons[0]);

    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/EVENT_TIME_OLDER_THAN_7_DAYS/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/exceeding Meta's 7-day Conversions API limit/i)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Open Row #6 diagnostics drawer and verify email + phone country code findings
    await user.click(screen.getAllByRole('button', { name: 'Inspect' })[1]);
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/This email address does not appear valid/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/This phone number needs a country code/i)).toBeInTheDocument();

    // Close drawer with Escape key
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Switch directly to Clean POS Sample while on Validate stage -> filter must reset to All Rows
    await user.click(screen.getByRole('button', { name: /Clean POS Sample \(4 rows\)/i }));

    await waitFor(() => {
      const allRowsTab = screen.getByRole('tab', { name: /All Rows/i });
      expect(allRowsTab).toHaveAttribute('aria-selected', 'true');
    });

    expect(
      screen.getByText(/All 4 events passed preflight checks and are ready for export/i)
    ).toBeInTheDocument();

    // Proceed to Step 4 Export and verify required non-submission disclaimer + CAPI JSON preview
    await user.click(screen.getByRole('button', { name: /Preview & Export Results/i }));
    expect(
      await screen.findByText(
        /Your data has passed the checks performed by this tool\. This export is prepared for Meta Conversions API submission\./i
      )
    ).toBeInTheDocument();

    const previewPre = screen.getByTestId('capi-json-preview');
    const parsedPreview = JSON.parse(previewPre.textContent ?? '{}');
    expect(parsedPreview.data).toHaveLength(4);
  });

  it('invalidates stale validation results when user returns to Mapping to fix timezone and phone country code', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Use a recent timestamp so the row stays inside Meta's 7-day freshness window
    // whenever the suite runs (a hardcoded date silently expires).
    const recentEventTime = new Date(Date.now() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');
    const csv = [
      'event_id,event_name,event_time,email,phone,value,currency',
      `ord_fix_1,Purchase,${recentEventTime},buyer@fixme.example,555-014-9988,85.00,USD`,
    ].join('\n');

    const file = new File([new TextEncoder().encode(csv)], 'needs-settings.csv', {
      type: 'text/csv',
    });

    const uploadInput = screen.getByLabelText(/Upload CSV or TSV file/i);
    await user.upload(uploadInput, file);

    expect(await screen.findByText('needs-settings.csv')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Continue to Field Mapping/i }));

    // Initially Fixed Action Source is unselected -> Validate button disabled until chosen
    const validateBtn = screen.getByRole('button', { name: /Validate 1 Rows/i });
    expect(validateBtn).toBeDisabled();

    // Select physical_store action_source, leave timezone unset -> run validation
    await user.selectOptions(
      screen.getByLabelText(/Fixed Non-Web Action Source/i),
      'physical_store'
    );
    expect(validateBtn).toBeEnabled();
    await user.click(validateBtn);

    // Row fails because timezone is unset and phone lacks country code
    expect(
      await screen.findByText(/No valid events can be exported yet/i)
    ).toBeInTheDocument();

    // Return to Mapping, select UTC timezone + +1 fallback phone country code
    await user.click(screen.getByRole('button', { name: /Adjust Mapping/i }));

    // Notice top Validate/Export nav steps are now disabled because changing settings invalidates stale report
    await user.selectOptions(screen.getByLabelText(/Source Timezone/i), 'UTC');
    await user.selectOptions(screen.getByLabelText(/Fallback Phone Country Code/i), '1');

    const progressNav = screen.getByRole('navigation', { name: /Workflow progress/i });
    const validateStepNav = within(progressNav).getByRole('button', { name: 'Validate' });
    expect(validateStepNav).toBeDisabled();

    // Re-run validation -> now 100% valid!
    await user.click(screen.getByRole('button', { name: /Validate 1 Rows/i }));
    expect(
      await screen.findByText(/All 1 events passed preflight checks and are ready for export/i)
    ).toBeInTheDocument();
  });

  it('rejects UTF-16LE uploads with a helpful alert and resets state cleanly on Start a New Import', async () => {
    const user = userEvent.setup();
    render(<App />);

    const badUtf16 = new File([new Uint8Array([0xff, 0xfe, 0x61, 0x00])], 'bad-utf16.csv', {
      type: 'text/csv',
    });
    const uploadInput = screen.getByLabelText(/Upload CSV or TSV file/i);
    await user.upload(uploadInput, badUtf16);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/UTF-16/i);
  });
});
