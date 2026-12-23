# decimator-net connection (hardware beta)

This is the unofficial decimator-net module, not a Decimator Design product.
This independently distributed module version 0.2.0-beta.2 is paired with
the separately installed decimator-net gateway 0.2.0b78. The UCP-derived register
mapping and new Companion controls are an **offline fixture and opt-in mapped
hardware beta**, not hardware verification or full UCP parity.

## Start with the offline fixture (no USB required)

Install the matching gateway separately (for this release, 0.2.0b78) in a
fresh Python virtual environment. No combined ZIP is required.
In an empty working directory, create a synthetic 512-byte register image.
The following command refuses to overwrite an existing image:

```sh
python -c "from pathlib import Path; p=Path('ucp-mqd-demo.bin'); f=p.open('xb'); raw=bytearray(b'GW'+bytes(510)); raw[0x7c]=0xa6; f.write(raw); f.close()"
python -m decimator_net.ucp_fixture --image MQD001=ucp-mqd-demo.bin --port 8766
```

Start Companion on the same computer. Import the bundled module in Modules,
then add a new decimator-net connection pinned to 0.2.0-beta.2. Set its URL to `http://127.0.0.1:8766` (use the actual printed port)
and serial to `MQD001`. Do not replace your existing production connection.
Enable the connection only after you have set the intended fixture URL and serial.
No passphrase is needed for the loopback-only fixture.

The fixture advertises available controls, actions and matching feedbacks.
Generated `ucp_<field>` variables report the current fixture state; use
**UCP fixture control matches value** to compare it with a chosen value.
Only advertised editable controls can be changed. Unknown or unsafe values
remain read-only or unavailable. The fixture changes only memory and never
opens USB; the input file remains unchanged. Stop the fixture server when
finished. Do not assume the fixture represents actual hardware behavior.

Refer to the gateway beta's fixture and coverage documentation for other
model prefixes, local layout payloads and optional EEPROM identity feedback.
These files are private by default: do not share raw captures or EEPROM data.

## Physical hardware testing is a separate activity

The separate beta gateway has a read-only fleet scan for candidate models;
normal live mode does not enable the expanded live controls. Only use the
gateway's explicit hardware-test mode with authorized off-air equipment.
Close stock UCP before starting the gateway; one application may own USB.
Select the intended serial in a new Companion connection. Enable **Enable
experimental mapped live USB writes** (off by default) only after checking
the device and its baseline. The gateway must also enable live testing for
that serial. Companion's LIVE hardware beta actions have a distinct namespace
from UCP fixture actions, preventing previously configured demo buttons from
operating physical USB. Only currently advertised live-testable editable
fields with a register version are exposed. Matching feedback and
`ucp_live_<field>` variables represent actual gateway readback, not independent
video or signal evidence.

Before a write, the module refreshes status and sends the observed baseline
and register version with the requested value. The gateway rechecks the
baseline before applying. Record the original value. Choose the original
value again in the LIVE action to restore; verify independently and via
readback. The `ucp_live_write_*` variables show the most recent request,
baseline, readback status and errors. Stop if a request fails or is
inconclusive. No automatic retry is sent. Inspect the gateway results and
physical settings before explicitly disabling/re-enabling the module's
live-beta option to clear the local hold. Do not assume the original value
was restored on a failed request.

Do not program flash, update firmware, restore a whole layout bank, make
identity/EEPROM or persistence changes, or use unknown controls. Never operate
on on-air/production equipment. Record independent evidence and restoration
in the hardware-beta test report. Physically unverified mappings are not
certified for production.

## Existing gateway behavior (legacy)

The project's existing live MD-HX and MD-LX services retain their supported
actions. Those actions can change physical settings; they are distinct from
the offline fixture beta. Keep the default `http://127.0.0.1:8765` loopback
binding and use a separate connection per converter. Do not point the beta
fixture connection at a live gateway. Old gateway versions may advertise
different model-specific actions; they are not part of this beta's live
validation scope. Do not use those actions as proof of hardware parity.

For deliberate legacy use, a remote service requires a network access
passphrase. Plain HTTP does not encrypt its credential or API traffic.
Use a private VPN or TLS proxy; never expose the service to the internet.
Existing configuration profile actions are physical writes on live
services, can leave earlier changes applied after a partial failure, and
are outside the fixture sweep. Neither native Load Defaults nor firmware
updates are supported by the module.

## Hardware beta reports (local)

Use **Prepare hardware beta report JSON (local)** for a single result.
Enter the candidate wheel SHA-256 and three-letter model prefix. Firmware
can be supplied directly or read from the selected device. The action
creates JSON in `beta_report_json`; it never submits a report. Only mark
hardware **pass** with independent physical/readback evidence and exact
restoration. Fixture results alone are not hardware passes.

Validate using `decimator-net --beta-report report.json`. Redact serial
numbers, credentials, identifying screenshots and raw dumps. Follow the
gateway release's REPORTING.md and SWEEP.md for the review workflow.
