# decimator-net for Companion

This unofficial Companion module lets buttons, feedbacks, and variables in
Bitfocus Companion work with Decimator MD-HX V2 and MD-LX converters.

## How it works

```text
MD-HX / MD-LX ──USB──> decimator-net service <──HTTP── Companion module
                              │
                              └── web panel
```

The [decimator-net service](https://github.com/jquyatt/decimator-net) is the
only part that connects to the converters over USB. The module communicates
with that service over HTTP; it does not access USB or speak to converter
hardware directly. Run one service on the computer connected to the devices.

## What the module provides

- Actions for the settings currently exposed by decimator-net, including MD-HX
  routing, scaling, aspect conversion, audio, meters, graticules, and text
  overlays, plus MD-LX output mode.
- Feedbacks for device availability and SDI/HDMI input lock.
- Variables for device status, settings, raw UMD text bytes, and service or
  device errors.
- An explicit action to apply a JSON configuration profile to the selected
  converter.

The module reports firmware versions but does not update firmware. It does not
provide the MD-HX's native Load Defaults command. See the service's
[control coverage](https://github.com/jquyatt/decimator-net/blob/main/docs/control-coverage.md)
for current gaps and verification notes.

## Configure a connection

1. Start decimator-net on the computer connected to the converters. Its default
   address is `http://127.0.0.1:8765`.
2. In Companion, add a **decimator-net** connection. Set its base URL and enter
   the converter's serial number, available from the web panel or
   `/api/status`.
3. Add a separate connection for each converter.

If Companion runs on a different computer, bind the service to a private
network or VPN address and configure the same API token in the service and the
Companion connection. The service requires a token for non-loopback access.
Plain HTTP does not encrypt the token, so keep that connection on a trusted
network or VPN.

Only the service should be polling the converters. Close Decimator's USB
Control Panel while using decimator-net.

## Build from source

Install dependencies with `npm install`, then run `npm run package` to build an
importable Companion module package. For local development, `npm run dev`
rebuilds the module when its TypeScript source changes.
