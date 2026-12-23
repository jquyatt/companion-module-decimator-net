# Companion 0.2.0-beta.2

Independent prerelease of the unofficial decimator-net Companion module.
The separate gateway compatibility target is decimator-net **0.2.0b78**.
Companion and gateway versions are independent. The module archive is not a
gateway installer and does not require a combined download. Use the existing
Companion repository release archive `companion-decimator-net-0.2.0-beta.2.tgz`
separately from the gateway release. No published release is implied by this
staged candidate.

## What is included

- Existing, model-gated MD-HX V2 and MD-LX actions and feedback via the gateway.
- Expanded offline UCP fixture actions, variables, and model-specific feedback
  across the gateway's 30 catalog prefixes.
- Distinct LIVE hardware beta actions and feedback for mapped hardware-test
  controls that gateway b78 advertises, requiring explicit module opt-in.
  Writes use a freshly observed, serial- and register-version-bound baseline;
  mismatches or errors block retry until inspection and explicit re-arm.
- Local beta report generation defaults to gateway candidate `0.2.0b78`;
  fill the actual wheel SHA-256 and report version, and validate JSON locally.

## Install and test

Companion 5.1.x: import the module archive from Modules and create a new
connection pinned to `0.2.0-beta.2`. Install the b78 gateway separately,
start an offline loopback fixture as shown in the [README](README.md), then
set the module's URL and fixture serial before enabling the connection.
Keep a production connection untouched.

The module communicates only over HTTP with the gateway; it never owns USB.
Expanded fixture actions remain isolated. Mapped live beta actions are available
only on explicitly armed, qualifying gateway/device connections and are not
physically verified by synthetic tests. Existing legacy live
actions can change hardware; use them only on authorized off-air equipment.
Do not use firmware, factory reset, identity/EEPROM writes, flash programming
or bank restoration for beta verification. Use the gateway's support matrix
and per-model test sweep for evidence boundaries.
